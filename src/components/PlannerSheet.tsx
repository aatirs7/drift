import { Repeat } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import type { PlanBlock, PlanRequest, PlanScope, ProposalBlock } from '@/data/planBlocks';
import { PLAN_FIXTURES, isPlanFixture } from '@/data/planFixture';
import type { NewItemInput } from '@/data/store';
import type { Trip, TripItem } from '@/data/types';
import { iconForType } from '@/lib/icons';
import { isPlanStreamConfigured, replayPlan, streamPlan } from '@/lib/planStream';
import type { PlanEvent } from '@/lib/planStream';
import { dayOfTrip, itemSubtitle } from '@/lib/trips';
import { colors } from '@/theme/colors';
import { SCREEN_PAD } from '@/theme/layout';
import { t } from '@/theme/type';
import { ListRow } from './ListRow';
import { PillButton } from './PillButton';
import { SectionLabel } from './SectionLabel';
import { Sheet } from './Sheet';

type Props = {
  visible: boolean;
  trip: Trip;
  /** One day, or the whole trip. Null while the sheet is closed. */
  scope: PlanScope | null;
  onClose: () => void;
  /** The checked proposals, already in the shape an item is written in. */
  onAccept: (items: NewItemInput[]) => void;
};

/**
 * The planner.
 *
 * The model composes from a fixed vocabulary of blocks and this renders each
 * one with a component that already exists: SectionLabel for a day, ListRow
 * for a proposal, PillButton for the chips and the commit. Nothing here is a
 * new visual language, which is the whole design of the feature: a proposal
 * looks like the row it is about to become.
 *
 * Nothing is written until the pill is pressed. Closing mid stream aborts the
 * read and drops every block, so a half finished plan leaves no trace.
 */
export function PlannerSheet({ visible, trip, scope, onClose, onAccept }: Props) {
  const [blocks, setBlocks] = useState<PlanBlock[]>([]);
  const [phase, setPhase] = useState<'streaming' | 'waiting' | 'done' | 'outdated'>('streaming');
  /**
   * Which proposals the user has TAKEN OUT.
   *
   * Stored as exceptions rather than selections, so everything the planner
   * proposes starts accepted and unchecking is the deliberate gesture. This
   * is a review, not an assembly job, and it also means a proposal that
   * arrives after the user has already been unchecking is accepted by
   * default like every other one rather than silently starting excluded.
   */
  const [rejected, setRejected] = useState<Record<string, boolean>>({});
  /** Which alternative each proposal is currently showing. 0 is the original. */
  const [swapped, setSwapped] = useState<Record<string, number>>({});
  const [answers, setAnswers] = useState<Record<string, string[]>>({});

  const stream = useRef<AbortController | null>(null);
  const scroller = useRef<ScrollView | null>(null);
  // Read inside the resume path, which must send everything already streamed
  // without making itself depend on it and restart the run.
  const history = useRef<PlanBlock[]>([]);
  history.current = blocks;

  /**
   * Opens the stream and renders what comes back.
   *
   * `resumed` is the second leg of a question: the same stateless POST, with
   * the blocks so far and the chips the user picked, so the server can carry
   * on rather than start again. Blocks append either way.
   */
  const run = useCallback(
    (request: PlanRequest, resumed: boolean) => {
      stream.current?.abort();
      const controller = new AbortController();
      stream.current = controller;
      setPhase('streaming');

      const emit = (event: PlanEvent) => {
        if (controller.signal.aborted) return;

        switch (event.t) {
          case 'block':
            setBlocks((current) => [...current, event.block]);
            // A question is the end of this response, not a pause inside it.
            if (event.block.t === 'question') setPhase('waiting');
            break;
          case 'outdated':
            setPhase('outdated');
            break;
          case 'failed':
            // Failures are note blocks, never alerts. They join the stream in
            // the place they happened, which is the only honest position for
            // them: everything above stays, nothing below arrives.
            setBlocks((current) => [
              ...current,
              { t: 'note', id: `failed-${current.length}`, text: event.text },
            ]);
            setPhase('done');
            break;
          case 'done':
            setPhase((current) => (current === 'waiting' ? current : 'done'));
            break;
        }
      };

      if (isPlanStreamConfigured()) {
        void streamPlan(request, emit, { signal: controller.signal });
        return;
      }

      // No endpoint configured. In development that is the fixture's job, and
      // it is how the failure states are looked at. In a shipped build it is
      // a failure like any other: a canned plan presented as a real one would
      // be the worst outcome available here.
      if (!__DEV__) {
        emit({ t: 'failed', text: "Can't plan right now. Try again later." });
        return;
      }

      const named = process.env.EXPO_PUBLIC_PLAN_FIXTURE ?? '';
      const fixture = isPlanFixture(named)
        ? PLAN_FIXTURES[named]
        : PLAN_FIXTURES[request.scope.kind === 'trip' ? 'trip' : 'day'];

      void replayPlan(resumed ? fixture.resumed : fixture.first, emit, {
        signal: controller.signal,
      });
    },
    []
  );

  // Opening starts a run. Closing aborts whatever is in flight, which is what
  // makes "nothing is written" true rather than merely intended.
  useEffect(() => {
    if (!visible || !scope) {
      stream.current?.abort();
      return;
    }

    setBlocks([]);
    setRejected({});
    setSwapped({});
    setAnswers({});
    run({ tripId: trip.id, scope }, false);

    return () => stream.current?.abort();
  }, [visible, scope, trip.id, run]);

  function answer(id: string, chips: string[]) {
    if (!scope) return;
    const next = { ...answers, [id]: chips };
    setAnswers(next);
    run({ tripId: trip.id, scope, history: history.current, answers: next }, true);
  }

  const proposals = blocks.filter((block): block is ProposalBlock => block.t === 'proposal');
  const count = proposals.filter((block) => !rejected[block.id]).length;

  function commit() {
    onAccept(
      proposals
        .filter((block) => !rejected[block.id])
        .map((block) => {
          const item = asItem(block, swapped[block.id] ?? 0);
          return {
            date: item.date,
            time: item.time,
            type: item.type,
            title: item.title,
            subtitle: item.subtitle,
            meta: item.meta ?? null,
            placeId: item.placeId ?? null,
            // Provenance only. Nothing renders a suggested row differently.
            source: 'suggested',
          };
        })
    );
    onClose();
  }

  return (
    <Sheet
      visible={visible}
      label="Plan"
      onClose={onClose}
      footer={
        phase === 'outdated' ? (
          <PillButton label="Close" onPress={onClose} variant="outline" />
        ) : (
          <PillButton
            label={`Add ${count} ${count === 1 ? 'item' : 'items'}`}
            onPress={commit}
            disabled={count === 0}
          />
        )
      }
    >
      <Text style={[t('rowMeta'), styles.status]}>{status(trip, blocks, phase)}</Text>

      <ScrollView
        ref={scroller}
        style={styles.stream}
        contentContainerStyle={styles.streamContent}
        showsVerticalScrollIndicator={false}
        // Blocks arrive from the bottom, so the newest one has to be the one
        // on screen. Without this the stream writes itself out of view.
        onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: true })}
      >
        {phase === 'outdated' ? (
          <Text style={[t('rowSubtitle'), styles.note]}>
            This plan needs a newer version of Drift. Update the app and try again.
          </Text>
        ) : (
          blocks.map((block) => {
            switch (block.t) {
              case 'note':
                return (
                  <Text key={block.id} style={[t('rowMeta'), styles.note]} numberOfLines={2}>
                    {block.text}
                  </Text>
                );

              case 'summary':
                return (
                  <Text key={block.id} style={[t('rowMeta'), styles.note]} numberOfLines={2}>
                    {block.text}
                  </Text>
                );

              case 'dayHeader':
                return <SectionLabel key={block.id} label={block.title} />;

              case 'question':
                return (
                  <View key={block.id} style={styles.question}>
                    <Text style={t('rowTitle')}>{block.text}</Text>
                    <View style={styles.chips}>
                      {block.chips.map((chip) => {
                        const picked = (answers[block.id] ?? []).includes(chip);
                        return (
                          <PillButton
                            key={chip}
                            label={chip}
                            compact
                            variant={picked ? 'solid' : 'outline'}
                            onPress={() =>
                              answer(
                                block.id,
                                block.multi ? toggleChip(answers[block.id] ?? [], chip) : [chip]
                              )
                            }
                          />
                        );
                      })}
                    </View>
                  </View>
                );

              case 'proposal': {
                const index = swapped[block.id] ?? 0;
                const item = asItem(block, index);
                const swaps = 1 + (block.alternatives?.length ?? 0);
                return (
                  <ListRow
                    key={block.id}
                    icon={iconForType(block.itemType)}
                    title={item.title}
                    subtitle={itemSubtitle(item)}
                    meta={block.time ?? undefined}
                    proposed
                    checked={!rejected[block.id]}
                    onPress={() =>
                      setRejected((current) => ({
                        ...current,
                        [block.id]: !current[block.id],
                      }))
                    }
                    action={
                      swaps > 1
                        ? {
                            icon: Repeat,
                            label: `Show another option instead of ${item.title}`,
                            onPress: () =>
                              setSwapped((current) => ({
                                ...current,
                                [block.id]: ((current[block.id] ?? 0) + 1) % swaps,
                              })),
                          }
                        : undefined
                    }
                  />
                );
              }
            }
          })
        )}
      </ScrollView>
    </Sheet>
  );
}

/** Adds or removes one chip, for a question that takes more than one answer. */
function toggleChip(current: string[], chip: string): string[] {
  return current.includes(chip) ? current.filter((c) => c !== chip) : [...current, chip];
}

/**
 * A proposal as the item it would become, showing the chosen alternative.
 *
 * One conversion, used for both the subtitle and the write, so what the row
 * says is exactly what gets saved. The ids are placeholders: this shape exists
 * to be read by itemSubtitle and then turned into a NewItemInput, and neither
 * looks at them.
 */
function asItem(block: ProposalBlock, index: number): TripItem {
  const alternative = index > 0 ? block.alternatives?.[index - 1] : undefined;

  return {
    id: block.id,
    tripId: '',
    date: block.date,
    // An untimed proposal sorts to the end of its day, like any untimed item.
    time: block.time ?? '',
    type: block.itemType,
    title: alternative?.title ?? block.title,
    subtitle: block.subtitle,
    sortOrder: 0,
    meta: block.meta,
    placeId: alternative?.placeId ?? block.placeId,
    source: 'suggested',
  };
}

/**
 * The one moving thing in the sheet.
 *
 * There are no spinners here by design, so this line carries the whole sense
 * of progress. It is derived from what has arrived rather than sent, because
 * the block vocabulary is a contract with the API branch and a status block
 * is not in it.
 */
function status(trip: Trip, blocks: PlanBlock[], phase: string): string {
  if (phase === 'outdated') return 'Out of date';
  if (phase === 'waiting') return 'Waiting on you';
  if (phase !== 'streaming') {
    const total = blocks.filter((block) => block.t === 'proposal').length;
    return total === 0 ? 'Nothing to add' : 'Tap what you want to keep';
  }

  const days = blocks.filter((block) => block.t === 'dayHeader');
  const day = days[days.length - 1];
  if (!day) return 'Reading the trip...';

  // A proposal after the current day header means places are being checked
  // for it. Before that, the day itself is still being put together.
  const started = blocks.lastIndexOf(day);
  const checking = blocks.slice(started).some((block) => block.t === 'proposal');
  if (checking) return 'Checking places...';
  return `Planning day ${dayOfTrip(trip, day.date)}...`;
}

const styles = StyleSheet.create({
  status: {
    textAlign: 'center',
    marginTop: -6,
    marginBottom: 10,
  },
  stream: {
    flexShrink: 1,
  },
  streamContent: {
    paddingBottom: 8,
  },
  note: {
    paddingHorizontal: SCREEN_PAD,
    paddingVertical: 8,
  },
  question: {
    paddingHorizontal: SCREEN_PAD,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.hairline,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
});

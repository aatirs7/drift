import { LinearGradient } from 'expo-linear-gradient';
import { Check, ChevronLeft, MapPin, Mic, X } from 'lucide-react-native';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { TextInput } from 'react-native';
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type {
  ArrangedItemBlock,
  PlaceDetail,
  PlanPick,
  PlanSessionSummary,
  SuggestionCardBlock,
  TravelMode,
} from '@/data/planBlocks';
import { PLAN_FIXTURES, fixtureDetail, isPlanFixture } from '@/data/planFixture';
import { TASTE_CHIPS, composeTaste } from '@/data/tasteChips';
import type { NewItemInput } from '@/data/store';
import type { DateString, Trip, TripItem } from '@/data/types';
import {
  completePlanSession,
  savePlanPicks,
  fetchPlaceDetail,
  isApiConfigured,
  placePhotoSource,
  updateTripTaste,
} from '@/lib/api';
import { formatLongDate, weekdayLong } from '@/lib/dates';
import { useDictation } from '@/lib/dictation';
import { iconForType } from '@/lib/icons';
import { openInMaps } from '@/lib/maps';
import type { PlanEvent } from '@/lib/planStream';
import {
  isPlanStreamConfigured,
  readArrangeBlock,
  readSuggestBlock,
  replayPlan,
  streamArrange,
  streamSuggest,
} from '@/lib/planStream';
import { DOT } from '@/lib/trips';
import { colors } from '@/theme/colors';
import { PHOTO_SCRIM, easedGradientColors, easedGradientLocations } from '@/theme/gradient';
import {
  CHECK_CIRCLE,
  CHIP_HEIGHT,
  DASHED_RADIUS,
  HEADER_HEIGHT,
  ICON_SIZE,
  ICON_STROKE,
  PILL_HEIGHT,
  SCREEN_PAD,
} from '@/theme/layout';
import { t } from '@/theme/type';
import { ListRow } from './ListRow';
import { PillButton } from './PillButton';
import { PlacePhoto } from './PlacePhoto';
import { ThinkingOrb } from './ThinkingOrb';
import { SectionLabel } from './SectionLabel';
import { FieldInput } from './SheetField';

/**
 * The planner, v3.
 *
 * One full screen Modal with a stage machine rather than four screens, for the
 * same reason NewTripFlow is one: the whole thing is a single act, and the
 * picks have to survive moving between its parts. Stages are intent, results,
 * detail and arrange, and every one of them can be left without losing
 * anything, because the session on the server is the state and this is only
 * its view.
 *
 * Nothing here writes to the itinerary. The one write in the feature is the
 * pill at the end of arrange, and until it is pressed the trip has no idea any
 * of this is happening. Closing the flow at any stage keeps the session
 * active, which is what the resume card on the trip page is drawn from.
 *
 * Every failure is a dim note line. There are no alerts in this file and there
 * must not be: a plan that could not be made is information, not an incident.
 */

type Stage = 'intent' | 'results' | 'detail' | 'arrange';

type Props = {
  visible: boolean;
  trip: Trip;
  /** The day being planned. Destination local and naive, like every date. */
  date: DateString;
  /** What the day already holds. Fixed anchors the arrangement works around. */
  existing: TripItem[];
  /**
   * A session to resume, when the day already has one.
   *
   * Picks and the ask are restored from it at first paint, and the deck is
   * refilled by a suggest call carrying the session id, which the server
   * answers from stored blocks rather than the model.
   */
  session?: PlanSessionSummary | null;
  /**
   * Whether the taste has just been written, one screen ago.
   *
   * Creation asks what kind of trip this is and then offers "Start planning",
   * so arriving here to be asked the same question on a black screen is the
   * app forgetting a sentence the traveller typed ten seconds earlier. In that
   * one case the ask runs immediately.
   *
   * Every other way in seeds the ask and waits, because opening a later day
   * should not silently spend a planning session on words written for a
   * different day.
   */
  autorun?: boolean;
  onClose: () => void;
  /** The arranged suggestions, in the shape an item is written in. */
  onAdd: (items: NewItemInput[]) => void;
  /** "Make this the trip's taste" reached the server. Refresh the trip. */
  onTasteSaved?: (taste: string) => void;
};

/** Fills the input and stays editable. Not a filter, a first sentence. */
/** What the connector line says. The wire's modes, in the user's words. */
const TRAVEL_WORDS: Record<TravelMode, string> = {
  walk: 'walk',
  transit: 'train',
  drive: 'car',
};

const FAILED = "Can't plan right now. Try again later.";

export function PlanFlow({
  visible,
  trip,
  date,
  existing,
  session,
  autorun = false,
  onClose,
  onAdd,
  onTasteSaved,
}: Props) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();

  const taste = (trip.taste ?? '').trim();

  const [stage, setStage] = useState<Stage>('intent');
  const [sessionId, setSessionId] = useState<string | null>(null);
  /** The effective ask, which is the day override when there is one. */
  const [ask, setAsk] = useState('');
  /** The intent stage's draft, and the results stage's edit draft. */
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(false);
  /** Which chips are on. The composed sentence is the draft while any are. */
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  /** The pick set the rows on screen were arranged from. See onArrange. */
  const arranged = useRef<string | null>(null);
  const dictation = useDictation(draft, setDraft);

  function toggleChip(label: string) {
    const next = new Set(chosen);
    if (next.has(label)) next.delete(label);
    else next.add(label);
    setChosen(next);
    setDraft(composeTaste(next));
  }

  /** Typing takes over from the chips rather than fighting them. */
  function typeDraft(text: string) {
    setDraft(text);
    if (chosen.size > 0) setChosen(new Set());
  }

  const [cards, setCards] = useState<SuggestionCardBlock[]>([]);
  const [picks, setPicks] = useState<PlanPick[]>([]);
  const [rows, setRows] = useState<ArrangedItemBlock[]>([]);
  const [open, setOpen] = useState<SuggestionCardBlock | null>(null);

  const [busy, setBusy] = useState(false);
  /** The one line every failure arrives as. Never an alert. */
  const [note, setNote] = useState<string | null>(null);
  const [outdated, setOutdated] = useState(false);

  const stream = useRef<AbortController | null>(null);
  const input = useRef<TextInput | null>(null);
  const picked = useMemo(() => new Set(picks.map((pick) => pick.placeId)), [picks]);

  const subtitle = `${trip.city} ${DOT} ${formatLongDate(date)}`;

  /**
   * Deals a hand, or refills one from a stored session.
   *
   * `dayAsk` absent means "use the trip's taste", which is what the server
   * expects and what keeps the taste in one place rather than being echoed
   * back from the client on every call.
   */
  const suggest = useCallback(
    (dayAsk: string | null, resumeId: string | null) => {
      stream.current?.abort();
      const controller = new AbortController();
      stream.current = controller;

      setCards([]);
      setNote(null);
      setBusy(true);

      const emit = (event: PlanEvent) => {
        if (controller.signal.aborted) return;

        switch (event.t) {
          case 'block':
            if (event.block.t === 'session') {
              setSessionId(event.block.sessionId);
              setAsk(event.block.ask);
            }
            if (event.block.t === 'suggestionCard') {
              const card = event.block;
              setCards((current) => [...current, card]);
            }
            if (event.block.t === 'note') setNote(event.block.text);
            break;
          case 'outdated':
            setOutdated(true);
            setBusy(false);
            break;
          case 'failed':
            setNote(event.text);
            setBusy(false);
            break;
          case 'done':
            setBusy(false);
            break;
        }
      };

      const request = {
        tripId: trip.id,
        date,
        ...(dayAsk ? { ask: dayAsk } : {}),
        ...(resumeId ? { sessionId: resumeId } : {}),
      };

      if (isPlanStreamConfigured()) {
        void streamSuggest(request, emit, { signal: controller.signal });
        return;
      }

      // No endpoint configured. In development that is the fixture's job, and
      // it is how the failure states are looked at. In a shipped build it is a
      // failure like any other: a canned deck presented as real suggestions
      // would be the worst outcome available here.
      if (!__DEV__) {
        emit({ t: 'failed', text: FAILED });
        return;
      }

      const named = process.env.EXPO_PUBLIC_PLAN_FIXTURE ?? '';
      const fixture = isPlanFixture(named) ? PLAN_FIXTURES[named] : PLAN_FIXTURES.suggest;
      void replayPlan(fixture, readSuggestBlock, emit, { signal: controller.signal });
    },
    [trip.id, date]
  );

  /** Sequences the picks. `locked` re-times the order on screen after a drag. */
  const arrange = useCallback(
    (placeIds: string[], locked: boolean) => {
      stream.current?.abort();
      const controller = new AbortController();
      stream.current = controller;

      setNote(null);
      setBusy(true);

      // The list on screen is left alone until the first new row arrives.
      // A re-time after a drag would otherwise blank the day for the length
      // of a round trip, and the order the user just chose is the one thing
      // they are watching.
      let replaced = false;

      const emit = (event: PlanEvent) => {
        if (controller.signal.aborted) return;

        switch (event.t) {
          case 'block':
            if (event.block.t === 'arrangedItem') {
              const row = event.block;
              if (!replaced) {
                replaced = true;
                setRows([row]);
              } else {
                setRows((current) => [...current, row]);
              }
            }
            if (event.block.t === 'note') setNote(event.block.text);
            break;
          case 'outdated':
            setOutdated(true);
            setBusy(false);
            break;
          case 'failed':
            setNote(event.text);
            setBusy(false);
            break;
          case 'done':
            setBusy(false);
            break;
        }
      };

      if (!sessionId) {
        emit({ t: 'failed', text: FAILED });
        return;
      }

      const request = {
        tripId: trip.id,
        date,
        sessionId,
        placeIds,
        ...(locked ? { lockedOrder: true } : {}),
      };

      if (isPlanStreamConfigured()) {
        void streamArrange(request, emit, { signal: controller.signal });
        return;
      }

      if (!__DEV__) {
        emit({ t: 'failed', text: FAILED });
        return;
      }

      void replayPlan(PLAN_FIXTURES.arrange, readArrangeBlock, emit, {
        signal: controller.signal,
      });
    },
    [trip.id, date, sessionId]
  );

  // Opening decides which stage the flow starts on. A trip with a taste never
  // sees the intent screen: the taste is the ask, and the day's override is an
  // edit of it rather than a question asked again every morning.
  useEffect(() => {
    // Whatever this effect decides, leaving stops the read. It never ends the
    // session: an aborted stream is a view being torn down, and the picks are
    // on the server.
    const stop = () => stream.current?.abort();
    if (!visible) {
      stop();
      return stop;
    }

    setDraft('');
    setChosen(new Set());
    arranged.current = null;
    setEditing(false);
    setOpen(null);
    setRows([]);
    setNote(null);
    setOutdated(false);
    setBusy(false);

    if (session) {
      setSessionId(session.id);
      setAsk(session.ask);
      setPicks(session.picks);
      setStage('results');
      suggest(null, session.id);
      return stop;
    }

    setSessionId(null);
    setPicks([]);

    /*
      A trip with a taste seeds the ask rather than firing it.

      The addendum has this skip the intent screen, and skipping it was the
      right half: nobody wants to retype what kind of trip this is every
      morning. Running it unasked was the wrong half. Opening a second day
      silently spent a planning session on the words written for the first
      one, before the traveller had said anything about today, and the only
      way to plan a different sort of day was to let the wrong one finish and
      then ask again.

      So the ask arrives written, on the screen whose whole job is editing it,
      and the traveller presses the button. One tap, and it is theirs.
    */
    setAsk(taste ?? '');
    setDraft(taste ?? '');
    setCards([]);

    // Straight from creation, with the words still on the previous screen.
    if (autorun && taste) {
      setStage('results');
      suggest(null, null);
      return stop;
    }

    setStage('intent');

    return stop;
  }, [visible, session, taste, autorun, suggest]);

  /*
    Keep the server's copy of the picks in step with this screen's.

    Debounced, fire and forget, and silent when it fails. The copy that matters
    is the one on screen, and losing the remote copy costs a resume rather than
    the user's work. Sending on every tap instead of on close is what makes the
    acceptance case honest: the app can be killed at any moment, and a pick
    that only existed in memory would not survive it.
  */
  useEffect(() => {
    if (!sessionId || !isApiConfigured()) return;
    const ids = picks.map((pick) => pick.placeId);
    const timer = setTimeout(() => {
      void savePlanPicks(sessionId, ids).catch(() => undefined);
    }, 400);
    return () => clearTimeout(timer);
  }, [sessionId, picks]);

  function toggle(card: SuggestionCardBlock) {
    setPicks((current) =>
      current.some((pick) => pick.placeId === card.placeId)
        ? current.filter((pick) => pick.placeId !== card.placeId)
        : [...current, { placeId: card.placeId, name: card.name, photoRef: card.photoRef }]
    );
  }

  function back() {
    if (stage === 'detail') {
      setOpen(null);
      setStage('results');
      return;
    }
    if (stage === 'arrange') {
      // Picks survive. Leaving arrange is a correction, not a restart.
      setStage('results');
      return;
    }
    onClose();
  }

  function startSuggest() {
    const text = draft.trim();
    if (!text) return;
    setAsk(text);
    setStage('results');
    suggest(text, sessionId);
  }

  function resuggest() {
    const text = draft.trim();
    if (!text) return;
    setEditing(false);
    setAsk(text);
    // This day only. The trip's taste is untouched unless the link below the
    // field is what was pressed.
    suggest(text, sessionId);
  }

  function saveTaste() {
    const text = draft.trim() || ask;
    if (!text) return;
    onTasteSaved?.(text);
    if (!isApiConfigured()) return;
    void updateTripTaste(trip.id, text).catch(() => {
      setNote('Could not save that as the trip taste.');
    });
  }

  function commit() {
    const written = rows
      .filter((row) => row.placeId !== null)
      .map<NewItemInput>((row) => ({
        date,
        time: row.time,
        type: row.itemType,
        title: row.name,
        subtitle: row.subtitle,
        meta: row.address ? { address: row.address } : null,
        placeId: row.placeId,
        // Provenance only. Nothing renders a suggested row differently.
        source: 'suggested',
      }));

    onAdd(written);
    // The items are the record from here, so the session has nothing left to
    // hold. A failure to say so is not worth telling the user about: the
    // itinerary is already correct and the server expires the row anyway.
    if (sessionId && isApiConfigured()) void completePlanSession(sessionId).catch(() => undefined);
    onClose();
  }

  const anchor = existing.find((item) => item.time) ?? existing[0];

  return (
    <Modal
      visible={visible}
      animationType="slide"
      statusBarTranslucent
      presentationStyle="overFullScreen"
      transparent
      onRequestClose={back}
    >
      <View style={styles.screen}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.fill}
        >
          <View style={[styles.header, { paddingTop: insets.top }]}>
            <Pressable
              onPress={back}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel={stage === 'intent' ? 'Close' : 'Back'}
              style={({ pressed }) => [styles.back, pressed && styles.pressed]}
            >
              {stage === 'intent' ? (
                <X size={22} strokeWidth={ICON_STROKE} color={colors.textPrimary} />
              ) : (
                <ChevronLeft size={22} strokeWidth={ICON_STROKE} color={colors.textPrimary} />
              )}
            </Pressable>

            {/*
              The ask sits in the bar, not under it.

              It used to have a row of its own beneath a row holding only a
              back chevron, so the first third of the screen was three stacked
              bands before a single place appeared. One row reads as a search
              bar with a way back, which is what it is.
            */}
            {stage === 'results' && !editing ? (
              <Pressable
                onPress={() => {
                  setDraft(ask);
                  setEditing(true);
                }}
                accessibilityRole="button"
                accessibilityLabel="Edit what you asked for"
                style={({ pressed }) => [styles.pinned, pressed && styles.pressed]}
              >
                <Text style={[t('rowSubtitle'), styles.pinnedText]} numberOfLines={1}>
                  {ask || 'Anything at all'}
                </Text>
                <Mic size={15} strokeWidth={ICON_STROKE} color={colors.textTertiary} />
              </Pressable>
            ) : null}

            {stage === 'arrange' ? (
              <Pressable
                onPress={() => arrange(picks.map((pick) => pick.placeId), false)}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel="Shuffle times"
                style={({ pressed }) => (pressed ? styles.pressed : undefined)}
              >
                <Text style={t('rowMeta')}>Shuffle times</Text>
              </Pressable>
            ) : null}
          </View>

          {outdated ? (
            <View style={styles.body}>
              <Text style={[t('rowSubtitle'), styles.note]}>
                Planning needs a newer version of Drift. Update the app and try again.
              </Text>
            </View>
          ) : stage === 'intent' ? (
            <Intent
              subtitle={subtitle}
              draft={draft}
              onDraft={typeDraft}
              inputRef={input}
              anchor={anchor}
              picked={chosen}
              onChip={toggleChip}
              dictation={dictation}
              onSuggest={startSuggest}
              bottom={insets.bottom}
            />
          ) : stage === 'results' ? (
            <Results
              date={date}
              ask={ask}
              cards={cards}
              picked={picked}
              busy={busy}
              note={note}
              editing={editing}
              draft={draft}
              onDraft={setDraft}
              onResuggest={resuggest}
              onSaveTaste={saveTaste}
              onToggle={toggle}
              onOpen={(card) => {
                setOpen(card);
                setStage('detail');
              }}
              onArrange={() => {
                setStage('arrange');
                /*
                  Only think about it again if there is something new to think
                  about.

                  Going back to change your mind and then forward again without
                  changing it used to re-sequence the identical day, which
                  costs a model call and, worse, can come back arranged
                  differently. A day that reshuffles itself because you looked
                  at the cards again is a day you stop trusting. The signature
                  is the picks in order, so adding, removing or reordering one
                  asks again and nothing else does.
                */
                const ids = picks.map((pick) => pick.placeId);
                if (rows.length > 0 && arranged.current === ids.join('|')) return;
                arranged.current = ids.join('|');
                arrange(ids, false);
              }}
              pickCount={picks.length}
              bottom={insets.bottom}
            />
          ) : stage === 'arrange' ? (
            <Arrange
              subtitle={subtitle}
              rows={rows}
              busy={busy}
              note={note}
              onReorder={(next) => {
                setRows(next);
                arrange(
                  next.filter((row) => row.placeId).map((row) => row.placeId as string),
                  true
                );
              }}
              onCommit={commit}
              bottom={insets.bottom}
            />
          ) : open ? (
            <Detail
              card={open}
              height={height}
              added={picked.has(open.placeId)}
              onToggle={() => toggle(open)}
              bottom={insets.bottom}
            />
          ) : null}
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

/* -------------------------------------------------------------- intent -- */

/**
 * What the user feels like, in their own words.
 *
 * Only reached when the trip has no taste. Once it has one, this screen is
 * skipped for every day of the trip and the pinned ask on the results feed is
 * where it gets edited instead.
 */
function Intent({
  subtitle,
  draft,
  onDraft,
  inputRef,
  anchor,
  picked,
  onChip,
  dictation,
  onSuggest,
  bottom,
}: {
  subtitle: string;
  draft: string;
  onDraft: (text: string) => void;
  inputRef: React.RefObject<TextInput | null>;
  anchor: TripItem | undefined;
  picked: Set<string>;
  onChip: (label: string) => void;
  dictation: ReturnType<typeof useDictation>;
  onSuggest: () => void;
  bottom: number;
}) {
  return (
    <View style={styles.body}>
      <Text style={[t('microLabel'), styles.label]}>Plan your day</Text>
      <Text style={[t('rowSubtitle'), styles.subtitle]}>{subtitle}</Text>

      <View style={styles.intentBox}>
        <FieldInput
          value={draft}
          onChangeText={onDraft}
          placeholder="What do you feel like? Slow morning, great coffee, one big temple..."
          inputRef={inputRef}
          multiline
          autoFocus
        />
        {/*
          Dictation, without a speech library. iOS puts a microphone on its own
          keyboard, so focusing the field is the whole feature: the system does
          the transcription, offline where the device supports it, and nothing
          is recorded or sent anywhere by this app.
        */}
        <Pressable
          onPress={dictation.toggle}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={dictation.listening ? 'Stop dictating' : 'Dictate'}
          accessibilityState={{ selected: dictation.listening }}
          style={({ pressed }) => [styles.mic, pressed && styles.pressed]}
        >
          <Mic
            size={ICON_SIZE}
            strokeWidth={ICON_STROKE}
            color={dictation.listening ? colors.accent : colors.textTertiary}
          />
        </Pressable>
      </View>

      <View style={styles.chips}>
        {TASTE_CHIPS.map((chip) => (
          <PillButton
            key={chip.label}
            label={chip.label}
            compact
            // Filled when it is on, because a selected outline pill and an
            // unselected one have to look like two different things.
            variant={picked.has(chip.label) ? 'solid' : 'outline'}
            onPress={() => onChip(chip.label)}
          />
        ))}
      </View>

      <View style={styles.spacer} />

      <View style={[styles.footer, { paddingBottom: bottom + 16 }]}>
        {anchor ? (
          <Text style={[t('rowMeta'), styles.planningAround]} numberOfLines={1}>
            {`Planning around: ${[anchor.time, anchor.title].filter(Boolean).join(' ')}`}
          </Text>
        ) : null}
        <PillButton label="Suggest" onPress={onSuggest} disabled={draft.trim().length === 0} />
      </View>
    </View>
  );
}

/* ------------------------------------------------------------- results -- */

function Results({
  date,
  cards,
  picked,
  busy,
  note,
  editing,
  draft,
  onDraft,
  onResuggest,
  onSaveTaste,
  onToggle,
  onOpen,
  onArrange,
  pickCount,
  bottom,
}: {
  date: DateString;
  ask: string;
  cards: SuggestionCardBlock[];
  picked: Set<string>;
  busy: boolean;
  note: string | null;
  editing: boolean;
  draft: string;
  onDraft: (text: string) => void;
  onResuggest: () => void;
  onSaveTaste: () => void;
  onToggle: (card: SuggestionCardBlock) => void;
  onOpen: (card: SuggestionCardBlock) => void;
  onArrange: () => void;
  pickCount: number;
  bottom: number;
}) {
  // The pill floats over the scroll, so the scroll has to end above it. Every
  // reference render of this screen has a card sliding under the pill, and it
  // is the one thing the spec calls out about this feed.
  const clearance = bottom + 16 + PILL_HEIGHT + 20;
  const phase = useThinkingPhase(busy && cards.length === 0);

  return (
    <View style={styles.fill}>
      {editing ? (
        <View style={styles.editBox}>
          <FieldInput
            value={draft}
            onChangeText={onDraft}
            placeholder="What do you feel like?"
            multiline
            autoFocus
          />
          <Pressable
            onPress={onSaveTaste}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Make this the trip's taste"
            style={({ pressed }) => (pressed ? styles.pressed : undefined)}
          >
            <Text style={[t('rowMeta'), styles.tasteLink]}>Make this the trip&apos;s taste</Text>
          </Pressable>
          <View style={styles.editPill}>
            <PillButton
              label="Suggest again"
              onPress={onResuggest}
              disabled={draft.trim().length === 0}
            />
          </View>
        </View>
      ) : null}

      <ScrollView
        style={styles.fill}
        contentContainerStyle={{ paddingBottom: clearance }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/*
          No count until there is something to count. "0 places" while the
          search is still running states a result that has not happened yet,
          and it is the first thing the eye lands on.
        */}
        <SectionLabel
          flush
          center
          label={
            cards.length === 0
              ? `Suggested for ${weekdayLong(date)}`
              : `Suggested for ${weekdayLong(date)} ${DOT} ${cards.length} ${
                  cards.length === 1 ? 'place' : 'places'
                }`
          }
        />

        {cards.length === 0 && busy ? (
          <>
            <View style={styles.thinking}>
              <ThinkingOrb size={46} />
              <Text style={[t('rowMeta'), styles.thinkingLabel]}>{phase}</Text>
            </View>
            {/*
              Two card shaped blocks under the line. A status line alone on a
              black screen reads as something that has stopped, and this wait
              is fifteen seconds long. Showing the shape of what is coming is
              the difference between waiting and wondering.
            */}
            <Skeleton />
            <Skeleton />
          </>
        ) : null}

        {/*
          The model's aside sits under the micro-label and above the deck, at
          rowMeta weight and capped at two lines, so it can never come between
          two cards or grow into a paragraph.
        */}
        {note ? (
          <Text style={[t('rowMeta'), styles.note, styles.centred]} numberOfLines={2}>
            {note}
          </Text>
        ) : null}

        <Deck cards={cards} picked={picked} onToggle={onToggle} onOpen={onOpen} />
      </ScrollView>

      <View style={[styles.floating, { paddingBottom: bottom + 16 }]}>
        <PillButton
          label={`Arrange ${pickCount} ${pickCount === 1 ? 'pick' : 'picks'}`}
          onPress={onArrange}
          disabled={pickCount === 0}
        />
      </View>
    </View>
  );
}

/**
 * The deck, memoized for the same reason NewTripFlow's backdrop is.
 *
 * Editing the pinned ask puts a controlled TextInput in front of this, and
 * every card carries an eleven stop gradient. Re-rendering all of them on each
 * keystroke is exactly the work that falls out of step with the native text
 * field and makes typing glitch. Nothing here depends on the draft, so nothing
 * here needs to re-run while it is being typed.
 */
const Deck = memo(function Deck({
  cards,
  picked,
  onToggle,
  onOpen,
}: {
  cards: SuggestionCardBlock[];
  picked: Set<string>;
  onToggle: (card: SuggestionCardBlock) => void;
  onOpen: (card: SuggestionCardBlock) => void;
}) {
  return (
    <>
      {cards.map((card) => (
        <Card
          key={card.id}
          card={card}
          checked={picked.has(card.placeId)}
          onToggle={() => onToggle(card)}
          onOpen={() => onOpen(card)}
        />
      ))}
    </>
  );
});

/**
 * What the planner is doing, in the order it really does it.
 *
 * The server searches, then checks opening hours, then writes. The client
 * cannot observe which of those it is in, because nothing is streamed until
 * the first verified card exists, so these advance on elapsed time instead.
 *
 * That is a description of the work rather than a measurement of it, and it is
 * worth being clear about the difference. It is honest because the order is
 * real and the whole sequence is always run; it would stop being honest the
 * moment it claimed something had finished. None of these do: they name the
 * stage the work is in, and the orb beside them is what says it is still
 * going.
 */
const THINKING_PHASES = [
  { after: 0, label: 'Reading your ask' },
  { after: 2500, label: 'Looking for places' },
  { after: 8000, label: 'Checking opening hours' },
  { after: 14000, label: 'Writing it up' },
] as const;

function useThinkingPhase(busy: boolean): string {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (!busy) {
      setElapsed(0);
      return;
    }
    const started = Date.now();
    const timer = setInterval(() => setElapsed(Date.now() - started), 500);
    return () => clearInterval(timer);
  }, [busy]);

  let label: string = THINKING_PHASES[0].label;
  for (const phase of THINKING_PHASES) {
    if (elapsed >= phase.after) label = phase.label;
  }
  return label;
}

/**
 * Tall enough that two and a half fit on a screen.
 *
 * The half is the point: a third card peeking under the fold is the only
 * thing telling anyone the deck continues, and a feed of finite cards with no
 * visible edge reads as a feed that has ended.
 */
const CARD_HEIGHT = 310;
const CARD_RADIUS = 16;
/** Where the writing begins, and so how much of the card resolves to black. */
const CARD_FADE = '58%';

/**
 * A card that has not arrived yet.
 *
 * Breathes rather than sweeps: a travelling shimmer needs a gradient the width
 * of the screen animated across it, and the effect at that cost is a stripe
 * moving over a placeholder nobody is reading. Opacity says the same thing and
 * runs on the native driver, which matters here because the JavaScript thread
 * is parsing a stream while these are on screen.
 */
function Skeleton() {
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 800,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 800,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const opacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] });

  return <Animated.View style={[styles.skeleton, { opacity }]} />;
}

/**
 * One place, photo led.
 *
 * The photo fills the card and the writing sits inside an eased fade at its
 * bottom, so the name is legible whatever the photograph turns out to be. The
 * fade is the app's own eleven stop curve: a two stop fade leaves a seam, and
 * a seam across a card is more obvious than one across a hero, not less.
 *
 * With no photo the fade sits over the placeholder field and the card still
 * reads correctly, which is the state every card is in until a provider lands.
 */
function Card({
  card,
  checked,
  onToggle,
  onOpen,
}: {
  card: SuggestionCardBlock;
  checked: boolean;
  onToggle: () => void;
  onOpen: () => void;
}) {
  // The area is always said. The opening time is said only when the provider
  // gave one, rather than leaving a separator with nothing after it.
  const meta = card.opensAt ? `${card.area} ${DOT} Opens ${card.opensAt}` : card.area;

  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={card.name}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.cardFrame}>
        <PlacePhoto photoRef={card.photoRef} style={StyleSheet.absoluteFill} radius={CARD_RADIUS}>
          {/*
            The photograph resolves to black by the bottom edge of the card.

            The same eleven stop curve the hero photos use, for the same
            reason: a two stop fade leaves a visible seam, and a seam across a
            card is more obvious than one across a hero rather than less. The
            writing sits entirely inside the resolved part, so a name is read
            against black and never against whatever the photograph happened
            to contain.
          */}
          <LinearGradient
            colors={easedGradientColors}
            locations={easedGradientLocations}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={styles.cardFade}
          />
        </PlacePhoto>

        <View style={styles.cardText}>
          <Text style={t('cardTitle')} numberOfLines={1}>
            {card.name}
          </Text>
          <Text
            style={[t('cardBody'), styles.cardLine]}
            numberOfLines={2}
            ellipsizeMode="tail"
          >
            {card.description}
          </Text>
          <Text style={[t('rowMeta'), styles.cardMeta]} numberOfLines={1}>
            {meta}
          </Text>
        </View>

        {/*
          A control rather than a state indicator, unlike ListRow's, so it
          carries its own press and stops the card opening underneath it. It
          sits in the resolved black at the bottom right, in the same place on
          every card whatever the writing above it runs to.
        */}
        <Pressable
          onPress={onToggle}
          hitSlop={14}
          accessibilityRole="button"
          accessibilityLabel={checked ? `Remove ${card.name}` : `Add ${card.name}`}
          accessibilityState={{ selected: checked }}
          style={({ pressed }) => [styles.cardCheck, pressed && styles.pressed]}
        >
          <View style={[styles.check, checked && styles.checkOn]}>
            {checked ? <Check size={13} strokeWidth={2.5} color={colors.bg} /> : null}
          </View>
        </Pressable>
      </View>
    </Pressable>
  );
}

/* -------------------------------------------------------------- detail -- */

/**
 * One place, in full.
 *
 * Everything below the writing is fetched live on open and never stored. That
 * is a licence term rather than a caching choice, so there is deliberately
 * nowhere here for a cache to be added: the sheet asks every time it opens,
 * and a slow answer is a shimmer rather than a spinner.
 */
function Detail({
  card,
  height,
  added,
  onToggle,
  bottom,
}: {
  card: SuggestionCardBlock;
  height: number;
  added: boolean;
  onToggle: () => void;
  bottom: number;
}) {
  const [place, setPlace] = useState<PlaceDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setPlace(null);
    setNote(null);
    setLoading(true);

    async function run() {
      if (!isApiConfigured()) {
        // The fixture path, so the rows can be looked at with no endpoint
        // behind them. In a shipped build there is always an endpoint.
        if (__DEV__) {
          if (!cancelled) {
            setPlace(fixtureDetail(card.placeId, card.name));
            setLoading(false);
          }
          return;
        }
        if (!cancelled) {
          setNote('Could not load the details for this place.');
          setLoading(false);
        }
        return;
      }

      try {
        const { place: fetched } = await fetchPlaceDetail(card.placeId);
        if (!cancelled) setPlace(fetched);
      } catch {
        // The sheet stays usable and Add still works, because the pick does
        // not depend on any of this. One dim line, no alert.
        if (!cancelled) setNote('Could not load the details for this place.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void run();
    return () => {
      cancelled = true;
    };
  }, [card.placeId, card.name]);

  // The provider's category arrives lowercase because it is a key. Here it is
  // the first word the eye lands on under the name, so it is written.
  const category = place?.category
    ? place.category.charAt(0).toUpperCase() + place.category.slice(1)
    : null;
  const tag = [category, place?.area ?? card.area].filter(Boolean).join(` ${DOT} `);
  /*
    Up to three photographs, as one strip.

    One large and two stacked beside it rather than three equal panes: a place
    has a photograph that is obviously the photograph of it, and giving all
    three the same weight makes the reader do the ranking. Falls back to one
    full width photo when that is all there is, and to nothing at all when
    there are none, because a third of the screen is right for a photograph
    and absurd for an empty field.

    Shorter than the old single photo, so that everything under it fits on one
    screen. This sheet is a decision, and a decision that needs scrolling to
    see the price is a worse decision.
  */
  const shownPhotos = place?.photoRefs?.length
    ? place.photoRefs
    : [place?.photoRef ?? card.photoRef].filter((ref): ref is string => Boolean(ref));
  const stripHeight = shownPhotos.length > 0 ? Math.round(height * 0.26) : 0;

  return (
    <View style={styles.fill}>
      <ScrollView
        style={styles.fill}
        contentContainerStyle={{ paddingBottom: bottom + 16 + PILL_HEIGHT + 20 }}
        showsVerticalScrollIndicator={false}
      >
        {shownPhotos.length > 0 ? (
          <View style={[styles.strip, { height: stripHeight }]}>
            <PlacePhoto photoRef={shownPhotos[0]} style={styles.stripMain} radius={0}>
              <LinearGradient
                colors={easedGradientColors}
                locations={easedGradientLocations}
                start={{ x: 0.5, y: 0 }}
                end={{ x: 0.5, y: 1 }}
                style={styles.detailFade}
              />
              <View style={styles.stripCaption}>
                <Text style={t('cardTitle')} numberOfLines={2}>
                  {card.name}
                </Text>
                {tag ? (
                  <Text style={[t('rowMeta'), styles.detailTag]} numberOfLines={1}>
                    {tag}
                  </Text>
                ) : null}
              </View>
            </PlacePhoto>

            {shownPhotos.length > 1 ? (
              <View style={styles.stripSide}>
                {shownPhotos.slice(1, 3).map((ref) => (
                  <PlacePhoto key={ref} photoRef={ref} style={styles.stripSmall} radius={0}>
                    {/* Darkened a little, so the large one stays the subject. */}
                    <View style={styles.stripDim} />
                  </PlacePhoto>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}

        {shownPhotos.length === 0 ? (
          <View style={styles.detailHead}>
            <Text style={t('heroTitle')}>{card.name}</Text>
            {tag ? (
              <Text style={[t('rowMeta'), styles.detailTag]} numberOfLines={1}>
                {tag}
              </Text>
            ) : null}
          </View>
        ) : null}

        <View style={styles.detailBody}>
          {/*
            The name is under the strip rather than on it when there is no
            photograph to sit on, which is the only case where the fade has
            nothing behind it.
          */}
          <Text style={[t('cardBody'), styles.detailLine]} numberOfLines={3}>
            {card.description}
          </Text>
        </View>

        <InfoRow label="Hours" value={place?.hours ?? null} loading={loading} />
        <InfoRow
          label="Price"
          value={null}
          loading={loading}
          custom={
            place && place.priceLevel !== null ? <PriceLevel level={place.priceLevel} /> : undefined
          }
        />
        <InfoRow
          label="Rating"
          value={place?.rating !== null && place?.rating !== undefined ? `${place.rating}` : null}
          hint={place?.ratingCount ? `(${place.ratingCount.toLocaleString()})` : undefined}
          loading={loading}
        />
        {/*
          The address is a chip rather than a row.

          As a row it was the one value long enough to wrap, so it pushed the
          sheet taller than the screen and read as a paragraph of postcode. As
          a chip it is one line that says where, truncates gracefully, and is
          obviously the thing to tap to open Maps.
        */}
        {place?.address ? (
          <View style={styles.chipRow}>
            <Pressable
              onPress={() => void openInMaps(place.address as string)}
              accessibilityRole="button"
              accessibilityLabel={`Open ${card.name} in Maps`}
              style={({ pressed }) => [styles.addressChip, pressed && styles.pressed]}
            >
              <MapPin size={13} strokeWidth={ICON_STROKE} color={colors.textTertiary} />
              <Text style={[t('rowMeta'), styles.addressText]} numberOfLines={1}>
                {place.address}
              </Text>
            </Pressable>
          </View>
        ) : null}

        {place?.photoAttribution ? (
          <Text style={[t('rowMeta'), styles.attribution]} numberOfLines={2}>
            {place.photoAttribution}
          </Text>
        ) : null}

        {note ? (
          <Text style={[t('rowMeta'), styles.note]} numberOfLines={2}>
            {note}
          </Text>
        ) : null}
      </ScrollView>

      <View style={[styles.floating, { paddingBottom: bottom + 16 }]}>
        <PillButton
          label={added ? 'Added' : 'Add to day'}
          variant={added ? 'outline' : 'solid'}
          glyph={
            added ? <Check size={15} strokeWidth={2.5} color={colors.textPrimary} /> : undefined
          }
          onPress={onToggle}
        />
      </View>
    </View>
  );
}

/**
 * One hairline row of the detail sheet: micro-label left, value right.
 *
 * A row with nothing to say is not drawn. A row whose value has not arrived
 * yet draws a dim bar in its place, which is the shimmer: the layout settles
 * once and the values fill in, rather than the sheet growing under the reader.
 */
function InfoRow({
  label,
  value,
  hint,
  loading,
  custom,
  onMap,
}: {
  label: string;
  value: string | null;
  hint?: string;
  loading: boolean;
  custom?: React.ReactNode;
  onMap?: () => void;
}) {
  const shimmer = useShimmer(loading);

  if (!loading && !value && !custom) return null;

  return (
    <View style={styles.infoRow}>
      <Text style={t('microLabel')}>{label}</Text>

      <View style={styles.infoValue}>
        {loading && !value && !custom ? (
          <Animated.View style={[styles.shimmer, { opacity: shimmer }]} />
        ) : custom ? (
          custom
        ) : (
          <Text style={t('rowSubtitle')} numberOfLines={1}>
            {value}
            {hint ? <Text style={styles.hint}>{`  ${hint}`}</Text> : null}
          </Text>
        )}

        {onMap ? (
          <Pressable
            onPress={onMap}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Open in Maps"
            style={({ pressed }) => [styles.mapPin, pressed && styles.pressed]}
          >
            <MapPin size={15} strokeWidth={ICON_STROKE} color={colors.textTertiary} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** A slow pulse on the value side. The only moving thing on this sheet. */
function useShimmer(active: boolean): Animated.Value {
  const value = useRef(new Animated.Value(0.5)).current;

  useEffect(() => {
    if (!active) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(value, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(value, { toValue: 0.4, duration: 700, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [active, value]);

  return value;
}

/** Four marks, the first `level` of them lit. Monochrome, like everything. */
function PriceLevel({ level }: { level: number }) {
  return (
    <Text style={t('rowSubtitle')}>
      {[0, 1, 2, 3].map((i) => (
        <Text key={i} style={i < level ? styles.lit : styles.unlit}>
          $
        </Text>
      ))}
    </Text>
  );
}

/* ------------------------------------------------------------- arrange -- */

/**
 * The day, sequenced.
 *
 * Existing items are echoed back by the server with no placeId and render at
 * full opacity with their normal icons, because they are facts rather than
 * offers. Suggested rows carry a photo, a time and one practical line, and are
 * the only rows that can be moved.
 *
 * Reordering is a long press to lift, then a drag, built on PanResponder and
 * Animated from react-native itself. Nothing native is added and no new
 * package is installed, which is what keeps this shippable over the air. The
 * ScrollView stops scrolling while a row is lifted, so the two gestures never
 * compete for the same finger.
 */
function Arrange({
  subtitle,
  rows,
  busy,
  note,
  onReorder,
  onCommit,
  bottom,
}: {
  subtitle: string;
  rows: ArrangedItemBlock[];
  busy: boolean;
  note: string | null;
  onReorder: (next: ArrangedItemBlock[]) => void;
  onCommit: () => void;
  bottom: number;
}) {
  const [lifted, setLifted] = useState<string | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const heights = useRef<Record<string, number>>({});
  const offset = useRef(new Animated.Value(0)).current;

  // Read inside the gesture, which is created once per row and must not close
  // over a stale list.
  const latest = useRef(rows);
  latest.current = rows;
  const liftedRef = useRef<string | null>(null);
  liftedRef.current = lifted;

  const drop = useCallback(
    (id: string, to: number | null) => {
      const current = latest.current;
      const from = current.findIndex((row) => row.id === id);
      setLifted(null);
      setTarget(null);
      offset.setValue(0);

      if (from < 0 || to === null || to === from) return;

      const next = [...current];
      const [moved] = next.splice(from, 1);
      if (!moved) return;
      next.splice(to > from ? to - 1 : to, 0, moved);
      onReorder(next);
    },
    [offset, onReorder]
  );

  /**
   * Where the finger has taken the row, as an index in the list.
   *
   * Walked from measured heights rather than assumed ones, because a row with
   * a note and a travel connector is a good deal taller than one without.
   */
  const indexFor = useCallback((id: string, dy: number): number => {
    const current = latest.current;
    const from = current.findIndex((row) => row.id === id);
    if (from < 0) return 0;

    let travelled = 0;
    let index = from;

    if (dy > 0) {
      for (let i = from + 1; i < current.length; i++) {
        const row = current[i];
        if (!row) break;
        travelled += heights.current[row.id] ?? 0;
        if (dy < travelled) break;
        index = i;
      }
      return index + 1;
    }

    for (let i = from - 1; i >= 0; i--) {
      const row = current[i];
      if (!row) break;
      travelled -= heights.current[row.id] ?? 0;
      if (dy > travelled) break;
      index = i;
    }
    return index;
  }, []);

  return (
    <View style={styles.fill}>
      <View style={styles.arrangeHead}>
        <Text style={[t('microLabel'), styles.label]}>Your day</Text>
        <Text style={[t('rowSubtitle'), styles.subtitle]}>{subtitle}</Text>
      </View>

      <ScrollView
        style={styles.fill}
        scrollEnabled={lifted === null}
        contentContainerStyle={{ paddingBottom: bottom + 16 + PILL_HEIGHT + 20 }}
        showsVerticalScrollIndicator={false}
      >
        {note ? (
          <Text style={[t('rowMeta'), styles.note]} numberOfLines={3}>
            {note}
          </Text>
        ) : null}

        {rows.length === 0 && busy ? (
          <Text style={[t('rowMeta'), styles.note]}>Working out the order...</Text>
        ) : null}

        {rows.map((row, i) => (
          <ArrangeRow
            key={row.id}
            row={row}
            last={i === rows.length - 1}
            lifted={lifted === row.id}
            marker={target === i}
            offset={offset}
            onMeasure={(h) => {
              heights.current[row.id] = h;
            }}
            onLift={() => setLifted(row.id)}
            canLift={() => liftedRef.current === row.id}
            onMove={(dy) => {
              offset.setValue(dy);
              setTarget(indexFor(row.id, dy));
            }}
            onDrop={(dy) => drop(row.id, indexFor(row.id, dy))}
          />
        ))}

        {target === rows.length ? <View style={styles.marker} /> : null}
      </ScrollView>

      <View style={[styles.floating, { paddingBottom: bottom + 16 }]}>
        <PillButton
          label="Add day to trip"
          onPress={onCommit}
          disabled={rows.every((row) => row.placeId === null)}
          busy={busy}
        />
      </View>
    </View>
  );
}

function ArrangeRow({
  row,
  last,
  lifted,
  marker,
  offset,
  onMeasure,
  onLift,
  canLift,
  onMove,
  onDrop,
}: {
  row: ArrangedItemBlock;
  last: boolean;
  lifted: boolean;
  marker: boolean;
  offset: Animated.Value;
  onMeasure: (height: number) => void;
  onLift: () => void;
  canLift: () => boolean;
  onMove: (dy: number) => void;
  onDrop: (dy: number) => void;
}) {
  const anchor = row.placeId === null;

  // Created once. The callbacks it needs read through refs above, so it never
  // has to be rebuilt and the gesture is never interrupted mid drag.
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: () => canLift(),
        onPanResponderMove: (_, gesture) => onMove(gesture.dy),
        onPanResponderRelease: (_, gesture) => onDrop(gesture.dy),
        onPanResponderTerminate: (_, gesture) => onDrop(gesture.dy),
      }),
    [canLift, onMove, onDrop]
  );

  const travel = row.travelToNext;

  const body = (
    <ListRow
      // An anchor keeps its icon. A suggestion gets the photo slot, empty
      // until a provider supplies a reference, which is what `null` means
      // here rather than "fall back to an icon".
      {...(anchor
        ? { icon: iconForType(row.itemType) }
        : {
            thumbnail: placePhotoSource(row.photoRef, 'thumb')?.uri ?? null,
            thumbnailIcon: iconForType(row.itemType),
          })}
      title={row.name}
      subtitle={row.note ?? row.subtitle}
      // The subtitle here is the model's practical line, and one line cuts
      // most of them in half.
      subtitleLines={2}
      meta={row.time}
      last={last}
      footer={
        travel ? (
          <Text style={t('rowMeta')}>
            {`${travel.minutes} min by ${TRAVEL_WORDS[travel.mode]}`}
          </Text>
        ) : undefined
      }
      onLongPress={anchor ? undefined : onLift}
    />
  );

  return (
    <>
      {marker ? <View style={styles.marker} /> : null}
      <Animated.View
        onLayout={(event) => onMeasure(event.nativeEvent.layout.height)}
        style={lifted ? [styles.liftedRow, { transform: [{ translateY: offset }] }] : undefined}
        {...(anchor ? {} : pan.panHandlers)}
      >
        {body}
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  fill: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: HEADER_HEIGHT + 44,
    paddingHorizontal: SCREEN_PAD,
  },
  back: {
    width: 32,
    height: 32,
    marginLeft: -8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    paddingTop: 18,
  },
  label: {
    paddingHorizontal: SCREEN_PAD,
    marginBottom: 8,
  },
  subtitle: {
    paddingHorizontal: SCREEN_PAD,
    marginBottom: 24,
  },
  intentBox: {
    marginHorizontal: SCREEN_PAD,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
    borderRadius: DASHED_RADIUS,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
  },
  // A real target, not a glyph.
  //
  // Fourteen points of icon is not something a thumb can reliably hit, and it
  // was sitting hard against the edge of the field, so half of what could be
  // aimed at was outside it. Forty four square is the smallest control anyone
  // should be asked to tap, and the negative margin keeps the glyph optically
  // where it was while the target grows around it.
  mic: {
    alignSelf: 'flex-end',
    width: 44,
    height: 44,
    marginRight: -10,
    marginTop: -4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: SCREEN_PAD,
    marginTop: 16,
  },
  spacer: {
    flex: 1,
    minHeight: 20,
  },
  footer: {
    paddingHorizontal: SCREEN_PAD,
    paddingTop: 12,
  },
  planningAround: {
    marginBottom: 12,
  },
  pinned: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    height: CHIP_HEIGHT + 6,
    borderRadius: (CHIP_HEIGHT + 6) / 2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  pinnedText: {
    flex: 1,
    color: colors.textSecondary,
    marginRight: 10,
  },
  skeleton: {
    marginHorizontal: SCREEN_PAD,
    marginTop: 14,
    height: 86,
    borderRadius: 16,
    backgroundColor: colors.iconCircle,
  },
  editBox: {
    paddingHorizontal: SCREEN_PAD,
    paddingBottom: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  tasteLink: {
    marginTop: 4,
  },
  editPill: {
    marginTop: 14,
  },
  note: {
    paddingHorizontal: SCREEN_PAD,
    paddingVertical: 10,
  },
  card: {
    paddingHorizontal: SCREEN_PAD,
    marginBottom: 16,
  },
  cardFrame: {
    height: CARD_HEIGHT,
    borderRadius: CARD_RADIUS,
    overflow: 'hidden',
    backgroundColor: colors.iconCircle,
    justifyContent: 'flex-end',
  },
  flatCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  flatText: {
    flex: 1,
  },
  flatCheck: {
    marginLeft: 14,
  },
  thinking: {
    alignItems: 'center',
    paddingHorizontal: SCREEN_PAD,
    paddingTop: 26,
    paddingBottom: 4,
  },
  thinkingLabel: {
    marginTop: 12,
  },
  cardPhoto: {
    height: CARD_HEIGHT,
    justifyContent: 'flex-end',
  },
  cardFade: {
    pointerEvents: 'none',
    position: 'absolute',
    top: CARD_FADE,
    left: 0,
    right: 0,
    bottom: 0,
    height: '68%',
  },
  cardText: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    paddingRight: 16 + CHECK_CIRCLE + 12,
  },
  cardLine: {
    marginTop: 4,
  },
  cardMeta: {
    marginTop: 6,
  },
  centred: {
    textAlign: 'center',
  },
  cardCheck: {
    position: 'absolute',
    right: 16,
    bottom: 16,
  },
  check: {
    width: CHECK_CIRCLE,
    height: CHECK_CIRCLE,
    borderRadius: CHECK_CIRCLE / 2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.textTertiary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  strip: {
    flexDirection: 'row',
    gap: 3,
  },
  stripMain: {
    flex: 2,
  },
  stripSide: {
    flex: 1,
    gap: 3,
  },
  stripSmall: {
    flex: 1,
  },
  stripDim: {
    pointerEvents: 'none',
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: PHOTO_SCRIM,
  },
  stripCaption: {
    position: 'absolute',
    left: SCREEN_PAD,
    right: 12,
    bottom: 12,
  },
  detailHead: {
    paddingHorizontal: SCREEN_PAD,
    paddingTop: 16,
  },
  chipRow: {
    paddingHorizontal: SCREEN_PAD,
    paddingTop: 14,
    alignItems: 'flex-start',
  },
  addressChip: {
    flexDirection: 'row',
    alignItems: 'center',
    maxWidth: '100%',
    paddingHorizontal: 12,
    height: CHIP_HEIGHT,
    borderRadius: CHIP_HEIGHT / 2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  addressText: {
    marginLeft: 8,
    flexShrink: 1,
  },
  detailPhoto: {
    justifyContent: 'flex-end',
  },
  detailFade: {
    pointerEvents: 'none',
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '60%',
  },
  detailBody: {
    paddingHorizontal: SCREEN_PAD,
    paddingTop: 18,
    paddingBottom: 10,
  },
  detailTag: {
    marginTop: 6,
  },
  detailLine: {
    marginTop: 12,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SCREEN_PAD,
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.hairline,
  },
  infoValue: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    marginLeft: 16,
  },
  hint: {
    color: colors.textTertiary,
  },
  lit: {
    color: colors.textPrimary,
  },
  unlit: {
    color: colors.textTertiary,
  },
  shimmer: {
    width: 96,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.iconCircle,
  },
  mapPin: {
    marginLeft: 12,
  },
  attribution: {
    paddingHorizontal: SCREEN_PAD,
    paddingTop: 14,
  },
  arrangeHead: {
    paddingTop: 18,
  },
  liftedRow: {
    // Lifts out of the list rather than moving inside it, so it passes over
    // the rows it is being dragged across instead of under them.
    zIndex: 2,
    backgroundColor: colors.bgElevated,
    opacity: 0.94,
  },
  marker: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: SCREEN_PAD,
    backgroundColor: colors.textTertiary,
  },
  floating: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: SCREEN_PAD,
    paddingTop: 12,
    backgroundColor: colors.bg,
  },
  pressed: {
    opacity: 0.55,
  },
});

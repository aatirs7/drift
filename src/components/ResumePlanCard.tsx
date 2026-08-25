import { Image } from 'expo-image';
import { ChevronRight } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { PlanSessionSummary } from '@/data/planBlocks';
import { placePhotoSource } from '@/lib/api';
import { colors } from '@/theme/colors';
import { ICON_STROKE, SCREEN_PAD } from '@/theme/layout';
import { t } from '@/theme/type';

type Props = {
  session: PlanSessionSummary;
  onPress: () => void;
  onLongPress: () => void;
};

/** Three is enough to say "some places". A fourth only makes the card taller. */
const MAX_THUMBS = 3;

/**
 * A plan left half finished on this day.
 *
 * It stands in place of the empty state rather than beside it, because a day
 * with a plan in progress is not an empty day and offering "Plan this day"
 * next to it would offer to throw the plan away.
 *
 * The thumbnails stack vertically and do not overlap. An overlapping stack
 * reads as a pile of cards to be dealt, which is the wrong promise: these are
 * places already chosen, and the card's job is to say so at a glance. They are
 * also the only colour on the screen, which is why they are the one thing
 * here that is not type.
 *
 * Everything survives the app being killed, so this is drawn from the trip
 * payload at first paint rather than fetched. See PlanSessionSummary.
 */
export function ResumePlanCard({ session, onPress, onLongPress }: Props) {
  const thumbs = session.picks.slice(0, MAX_THUMBS);
  const count = session.picks.length;

  // With no picks yet there is nothing to show but the words, and the ask is
  // the only thing that distinguishes this plan from any other.
  const subtitle =
    count > 0 ? `${count} ${count === 1 ? 'pick' : 'picks'} · ${session.ask}` : session.ask;

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityLabel={`Planning in progress, ${subtitle}`}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      {thumbs.length > 0 ? (
        <View style={styles.thumbs}>
          {thumbs.map((pick) => (
            <View key={pick.placeId} style={styles.thumb}>
              {placePhotoSource(pick.photoRef, 'thumb') ? (
                <Image
                  source={{ uri: placePhotoSource(pick.photoRef, 'thumb')?.uri }}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  transition={160}
                  cachePolicy="memory-disk"
                />
              ) : null}
            </View>
          ))}
        </View>
      ) : null}

      <View style={styles.body}>
        <Text style={t('rowTitle')}>Planning in progress</Text>
        <Text style={[t('rowSubtitle'), styles.subtitle]} numberOfLines={2}>
          {subtitle}
        </Text>
      </View>

      <ChevronRight size={16} strokeWidth={ICON_STROKE} color={colors.textTertiary} />
    </Pressable>
  );
}

const THUMB = 26;

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: SCREEN_PAD,
    marginTop: 6,
    padding: 14,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  thumbs: {
    marginRight: 14,
    gap: 4,
  },
  thumb: {
    width: THUMB,
    height: THUMB,
    borderRadius: 6,
    backgroundColor: colors.iconCircle,
    overflow: 'hidden',
  },
  body: {
    flex: 1,
  },
  subtitle: {
    marginTop: 3,
  },
  pressed: {
    opacity: 0.55,
  },
});

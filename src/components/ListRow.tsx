import { Image } from 'expo-image';
import type { LucideIcon } from 'lucide-react-native';
import { Check, ChevronRight } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme/colors';
import {
  CHECK_CIRCLE,
  ICON_CHIP,
  ICON_SIZE,
  ICON_STROKE,
  ROW_HEIGHT,
  SCREEN_PAD,
} from '@/theme/layout';
import { t } from '@/theme/type';

type Props = {
  icon?: LucideIcon;
  /**
   * A photo in the icon's slot, for a row that stands for a real place.
   *
   * Takes precedence over `icon` when both are given. Null is meaningful and
   * is not the same as leaving this out: it means "this row is a place, and
   * there is no photo for it", which draws the empty slot rather than falling
   * back to an icon. That is the state the planner is in until a provider that
   * supplies photos is wired.
   *
   * Square with a soft radius rather than the icon chip's circle, because a
   * circle crops a photograph badly and a glyph is not a photograph.
   */
  thumbnail?: string | null;
  /**
   * What fills the photo slot until there is a photo.
   *
   * An empty square is a hole in the row. The place's own type says something
   * true about it in the meantime, and it keeps the row's left edge aligned
   * whether a photograph has arrived or not.
   */
  thumbnailIcon?: LucideIcon;
  title: string;
  subtitle?: string;
  /** Right aligned time or date. */
  meta?: string;
  /**
   * How many lines the subtitle may take. One everywhere except the planner's
   * arranged day, where the subtitle is a written note and losing half of it
   * loses the point of having written it.
   */
  subtitleLines?: number;
  onPress?: () => void;
  /** Opens the destructive action sheet. Tap still runs onPress. */
  onLongPress?: () => void;
  chevron?: boolean;
  /**
   * A small dim affordance at the right of the row, for example the map pin on
   * an item that has an address. Tapping it does not trigger the row.
   */
  action?: {
    icon: LucideIcon;
    /** Read by screen readers, since the icon is the only visible label. */
    label: string;
    onPress: () => void;
  };
  /** Past trips render dimmer, with the chevron de-emphasised. */
  dim?: boolean;
  /**
   * Something offered rather than something recorded, for example a planner
   * proposal. Renders at 70%, so it reads as lighter than the real rows around
   * it without disappearing.
   *
   * Deliberately not `dim`, which already means "past trip" on Home. One prop
   * meaning two things is how a shared component starts getting forked.
   */
  proposed?: boolean;
  /**
   * A hairline circle on the far right that fills white with a dark check.
   *
   * A state indicator, not a control: the row's own `onPress` is what toggles
   * it. That is why this is not the `action` slot, which is a button carrying
   * its own onPress and swallows the tap.
   *
   * Undefined means no circle at all, which is every row outside the planner.
   */
  checked?: boolean;
  /**
   * A line under the row, inside its divider and aligned with the title.
   *
   * The planner's travel connector ("12 min by walk") lives here. It belongs
   * to the row above it rather than floating between two rows, because a gap
   * between two dividers is a gap, not a relationship.
   */
  footer?: ReactNode;
  /** Suppress the divider on the final row of a section. */
  last?: boolean;
};

/**
 * The single row used by every list in the app: today's items, upcoming trips,
 * past trips, a day's itinerary, documents. There are no per screen forks.
 */
export function ListRow({
  icon: Icon,
  thumbnail,
  thumbnailIcon: ThumbIcon,
  title,
  subtitle,
  meta,
  subtitleLines = 1,
  onPress,
  onLongPress,
  action,
  chevron = false,
  dim = false,
  proposed = false,
  checked,
  footer,
  last = false,
}: Props) {
  const row = (
    <View style={styles.row}>
      {thumbnail !== undefined ? (
        <View style={[styles.thumb, proposed && styles.proposed]}>
          {thumbnail ? (
            <Image
              source={{ uri: thumbnail }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              transition={160}
              cachePolicy="memory-disk"
            />
          ) : ThumbIcon ? (
            <View style={styles.thumbFallback}>
              <ThumbIcon size={ICON_SIZE} strokeWidth={ICON_STROKE} color={colors.textTertiary} />
            </View>
          ) : null}
        </View>
      ) : Icon ? (
        <View style={[styles.chip, proposed && styles.proposed]}>
          <Icon size={ICON_SIZE} strokeWidth={ICON_STROKE} color={colors.textSecondary} />
        </View>
      ) : null}

      {/*
        The proposal dimming is applied to the content rather than the row so
        the check circle keeps full contrast. A 70% white fill reads as a third
        state, half accepted, which is the one thing it must not look like.
      */}
      <View style={[styles.text, proposed && styles.proposed]}>
        <Text style={t('rowTitle')} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[t('rowSubtitle'), styles.subtitle]} numberOfLines={subtitleLines}>
            {subtitle}
          </Text>
        ) : null}
      </View>

      {meta ? (
        <Text style={[t('rowMeta'), styles.meta, proposed && styles.proposed]}>{meta}</Text>
      ) : null}

      {action ? (
        <Pressable
          onPress={action.onPress}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          // The icon is small and sits next to the row's own tap target, so it
          // needs the slop to be hittable without swallowing the row.
          hitSlop={10}
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
        >
          <action.icon size={15} strokeWidth={ICON_STROKE} color={colors.textTertiary} />
        </Pressable>
      ) : null}

      {checked === undefined ? null : (
        <View style={[styles.check, checked && styles.checkOn]}>
          {checked ? <Check size={13} strokeWidth={2.5} color={colors.bg} /> : null}
        </View>
      )}

      {chevron ? (
        <ChevronRight
          size={16}
          strokeWidth={ICON_STROKE}
          color={dim ? colors.hairline : colors.textTertiary}
          style={styles.chevron}
        />
      ) : null}
    </View>
  );

  const body = (
    <View style={[styles.block, last && styles.blockLast, dim && styles.dim]}>
      {row}
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </View>
  );

  if (!onPress && !onLongPress) return body;

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => (pressed ? styles.pressed : undefined)}
    >
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // The divider sits on the block rather than the row, so a footer falls
  // inside it. A connector line below the divider would belong to neither row.
  block: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  blockLast: {
    borderBottomWidth: 0,
  },
  row: {
    minHeight: ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SCREEN_PAD,
  },
  // Indented to the title, past the icon or photo slot.
  footer: {
    paddingLeft: SCREEN_PAD + ICON_CHIP + 12,
    paddingRight: SCREEN_PAD,
    paddingBottom: 12,
  },
  dim: {
    opacity: 0.6,
  },
  proposed: {
    opacity: 0.7,
  },
  check: {
    width: CHECK_CIRCLE,
    height: CHECK_CIRCLE,
    borderRadius: CHECK_CIRCLE / 2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.textTertiary,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 12,
  },
  checkOn: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  chip: {
    width: ICON_CHIP,
    height: ICON_CHIP,
    borderRadius: ICON_CHIP / 2,
    backgroundColor: colors.iconCircle,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  thumb: {
    width: ICON_CHIP,
    height: ICON_CHIP,
    borderRadius: 8,
    backgroundColor: colors.iconCircle,
    overflow: 'hidden',
    marginRight: 12,
  },
  thumbFallback: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    flex: 1,
    justifyContent: 'center',
  },
  subtitle: {
    marginTop: 2,
  },
  meta: {
    marginLeft: 12,
    textAlign: 'right',
  },
  chevron: {
    marginLeft: 8,
  },
  action: {
    marginLeft: 12,
  },
  pressed: {
    opacity: 0.55,
  },
});

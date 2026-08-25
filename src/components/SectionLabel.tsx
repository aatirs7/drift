import { Pressable, StyleSheet, Text, View } from 'react-native';

import { SCREEN_PAD, SECTION_GAP } from '@/theme/layout';
import { t } from '@/theme/type';

type Props = {
  label: string;
  /** Rendered on the right in the same micro-label style. */
  action?: string;
  onActionPress?: () => void;
  /** First section after a hero does not need the full gap above it. */
  flush?: boolean;
  /**
   * Centres the label.
   *
   * The app is left aligned everywhere it is listing things, because a left
   * edge is what makes a list scannable. The planner's full screen surfaces
   * are not lists: they are one thing at a time, and a heading pinned to the
   * left of an otherwise centred screen reads as a stray label. Only those
   * pass this.
   */
  center?: boolean;
};

/** CURRENT TRIP, UPCOMING, PAST TRIPS, OTHER DOCUMENTS. */
export function SectionLabel({
  label,
  action,
  onActionPress,
  flush = false,
  center = false,
}: Props) {
  return (
    <View style={[styles.row, flush && styles.flush, center && styles.center]}>
      <Text style={t('microLabel')}>{label}</Text>
      {action ? (
        <Pressable
          onPress={onActionPress}
          hitSlop={12}
          style={({ pressed }) => (pressed ? styles.pressed : undefined)}
        >
          <Text style={t('microLabel')}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SCREEN_PAD,
    marginTop: SECTION_GAP,
    marginBottom: 10,
  },
  flush: {
    marginTop: 0,
  },
  center: {
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.55,
  },
});

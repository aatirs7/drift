import { StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme/colors';
import { t } from '@/theme/type';

/** A row of ticks, filled for elapsed days. Used for a trip in progress. */
export function DayTicks({ day, total }: { day: number; total: number }) {
  const ticks = Array.from({ length: total }, (_, i) => i < day);

  return (
    <View style={styles.progress}>
      <View style={styles.ticks} accessibilityLabel={`Day ${day} of ${total}`}>
        {ticks.map((filled, i) => (
          <View key={i} style={[styles.tick, filled ? styles.tickFilled : styles.tickEmpty]} />
        ))}
      </View>
      <Text style={[t('rowMeta'), styles.ticksLabel]}>
        Day {day} of {total}
      </Text>
    </View>
  );
}

/** Big number plus micro-copy. Used for a trip that has not started. */
export function Countdown({ days }: { days: number }) {
  return (
    <View style={styles.progress}>
      <Text style={t('countdown')}>{days}</Text>
      <Text style={[t('rowMeta'), styles.countdownLabel]}>Days to departure</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  progress: {
    marginTop: 10,
  },
  ticks: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  tick: {
    width: 3,
    height: 12,
    borderRadius: 1.5,
  },
  tickFilled: {
    backgroundColor: colors.textPrimary,
  },
  tickEmpty: {
    backgroundColor: colors.hairline,
  },
  ticksLabel: {
    marginTop: 8,
  },
  countdownLabel: {
    marginTop: 2,
  },
});

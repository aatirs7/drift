import { useMemo, useRef } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import type { DateString } from '@/data/types';
import {
  WEEKDAYS_MIN,
  addDays,
  addMonths,
  dayOfMonth,
  daysInMonth,
  formatMonthYear,
  monthsBetween,
  parseDate,
  startOfMonth,
  todayString,
} from '@/lib/dates';
import { colors } from '@/theme/colors';
import { DAY_CELL, DAY_CIRCLE, SCREEN_PAD } from '@/theme/layout';
import { t } from '@/theme/type';

export type CalendarRange = { start: DateString | null; end: DateString | null };

type CommonProps = {
  /** Days before this are dimmed and not selectable. */
  minDate?: DateString;
  /** Days after this are dimmed and not selectable. */
  maxDate?: DateString;
  /** Months rendered when maxDate is open ended. */
  monthsAhead?: number;
};

type RangeProps = CommonProps & {
  mode: 'range';
  value: CalendarRange;
  onChange: (range: CalendarRange) => void;
};

type SingleProps = CommonProps & {
  mode: 'single';
  value: DateString | null;
  onChange: (date: DateString) => void;
};

type Props = RangeProps | SingleProps;

type Month = {
  key: string;
  first: DateString;
  /** Fixed seven column rows. Null is a leading or trailing blank. */
  weeks: (DateString | null)[][];
};

const DEFAULT_MONTHS_AHEAD = 14;

function buildWeeks(first: DateString): (DateString | null)[][] {
  const leading = parseDate(first).getDay();
  const total = daysInMonth(first);

  const cells: (DateString | null)[] = Array.from({ length: leading }, () => null);
  for (let i = 0; i < total; i++) cells.push(addDays(first, i));
  while (cells.length % 7 !== 0) cells.push(null);

  const weeks: (DateString | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/**
 * Vertically scrolled months: month header, weekday row, day grid, then the
 * next month. Day cells hold the day number and nothing else.
 *
 * The range fill is drawn as two half width bars behind each cell rather than
 * one bar per row. That is what makes a range wrap across rows cleanly: the
 * start cell fills only its right half, the end cell only its left, and a run
 * gets rounded ends wherever it breaks, which is at a row edge or at a month
 * edge where the grid runs into blank cells.
 */
export function InlineCalendar(props: Props) {
  const { minDate, maxDate, monthsAhead = DEFAULT_MONTHS_AHEAD } = props;

  const start = props.mode === 'range' ? props.value.start : props.value;
  const end = props.mode === 'range' ? props.value.end : props.value;

  // The month the list starts at, fixed on mount. Deriving it from the live
  // selection instead would shift every month up or down as the user taps.
  const anchor = useRef(startOfMonth(minDate ?? start ?? todayString())).current;

  const months = useMemo<Month[]>(() => {
    const count = maxDate ? Math.max(0, monthsBetween(anchor, maxDate)) + 1 : monthsAhead;

    return Array.from({ length: count }, (_, i) => {
      const first = addMonths(anchor, i);
      return { key: first.slice(0, 7), first, weeks: buildWeeks(first) };
    });
  }, [anchor, maxDate, monthsAhead]);

  // Open on the month holding the current selection, resolved once on mount so
  // later taps never scroll the list out from under the user.
  const initialIndex = useRef(
    Math.max(
      0,
      months.findIndex((m) => m.key === (start ?? todayString()).slice(0, 7))
    )
  ).current;

  function handlePress(date: DateString) {
    if (props.mode === 'single') {
      props.onChange(date);
      return;
    }

    const { start: from, end: to } = props.value;
    // No start yet, a completed range, or a tap before the start: begin again.
    if (!from || to || date < from) {
      props.onChange({ start: date, end: null });
      return;
    }
    props.onChange({ start: from, end: date });
  }

  const hasRange = props.mode === 'range' && Boolean(start && end && start < end);

  return (
    <FlatList
      data={months}
      keyExtractor={(month) => month.key}
      showsVerticalScrollIndicator={false}
      initialScrollIndex={initialIndex}
      initialNumToRender={2}
      keyboardShouldPersistTaps="handled"
      getItemLayout={(_, index) => ({
        // Six week rows plus the header block. Months with five rows scroll a
        // little short of their header, which is invisible at this list size
        // and is the price of a synchronous initialScrollIndex.
        length: DAY_CELL * 6 + 62,
        offset: (DAY_CELL * 6 + 62) * index,
        index,
      })}
      renderItem={({ item: month }) => (
        <View style={styles.month}>
          <Text style={[t('calendarMonth'), styles.monthLabel]}>
            {formatMonthYear(month.first)}
          </Text>

          <View style={styles.weekdays}>
            {WEEKDAYS_MIN.map((label) => (
              <Text key={label} style={[t('calendarWeekday'), styles.weekday]}>
                {label}
              </Text>
            ))}
          </View>

          {month.weeks.map((week, weekIndex) => (
            <View key={`${month.key}-${weekIndex}`} style={styles.week}>
              {week.map((date, column) => {
                if (!date) return <View key={`blank-${column}`} style={styles.cell} />;

                const disabled = Boolean(
                  (minDate && date < minDate) || (maxDate && date > maxDate)
                );
                const isStart = date === start;
                const isEnd = date === end;
                const selected = isStart || isEnd;

                // Only ever true between a real start and a real end.
                const inBand = hasRange && start !== null && end !== null
                  && date >= start && date <= end;
                const fillLeft = inBand && date !== start;
                const fillRight = inBand && date !== end;

                // A run of fill breaks at a row edge and at a month edge, and
                // a blank cell is exactly how a month edge shows up in a week.
                const roundLeft = fillLeft && (column === 0 || week[column - 1] == null);
                const roundRight = fillRight && (column === 6 || week[column + 1] == null);

                return (
                  <Pressable
                    key={date}
                    disabled={disabled}
                    onPress={() => handlePress(date)}
                    style={styles.cell}
                    accessibilityRole="button"
                    accessibilityState={{ selected, disabled }}
                    accessibilityLabel={date}
                  >
                    {fillLeft ? (
                      <View style={[styles.band, styles.bandLeft, roundLeft && styles.bandRoundLeft]} />
                    ) : null}
                    {fillRight ? (
                      <View
                        style={[styles.band, styles.bandRight, roundRight && styles.bandRoundRight]}
                      />
                    ) : null}

                    <View style={[styles.circle, selected && styles.circleSelected]}>
                      <Text
                        style={[
                          t('calendarDay'),
                          selected && styles.daySelected,
                          disabled && styles.dayDisabled,
                        ]}
                      >
                        {dayOfMonth(date)}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  month: {
    paddingHorizontal: SCREEN_PAD,
  },
  monthLabel: {
    textAlign: 'center',
    marginTop: 14,
    marginBottom: 10,
  },
  weekdays: {
    flexDirection: 'row',
    marginBottom: 4,
  },
  weekday: {
    flex: 1,
    textAlign: 'center',
  },
  week: {
    flexDirection: 'row',
  },
  cell: {
    flex: 1,
    height: DAY_CELL,
    alignItems: 'center',
    justifyContent: 'center',
  },
  band: {
    position: 'absolute',
    top: (DAY_CELL - DAY_CIRCLE) / 2,
    height: DAY_CIRCLE,
    width: '50%',
    backgroundColor: colors.rangeFill,
  },
  bandLeft: {
    left: 0,
  },
  bandRight: {
    right: 0,
  },
  bandRoundLeft: {
    borderTopLeftRadius: DAY_CIRCLE / 2,
    borderBottomLeftRadius: DAY_CIRCLE / 2,
  },
  bandRoundRight: {
    borderTopRightRadius: DAY_CIRCLE / 2,
    borderBottomRightRadius: DAY_CIRCLE / 2,
  },
  circle: {
    width: DAY_CIRCLE,
    height: DAY_CIRCLE,
    borderRadius: DAY_CIRCLE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleSelected: {
    backgroundColor: colors.accent,
  },
  daySelected: {
    color: colors.bg,
  },
  dayDisabled: {
    color: colors.hairline,
  },
});

import { useMemo, useRef } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import type { DateString } from '@/data/types';
import { addDays, dayOfMonth, startOfWeek, weekdayShort } from '@/lib/dates';
import { colors } from '@/theme/colors';
import { SCREEN_PAD } from '@/theme/layout';
import { t } from '@/theme/type';

type Props = {
  rangeStart: DateString;
  rangeEnd: DateString;
  selected: DateString;
  onSelect: (date: DateString) => void;
};

type Week = { key: DateString; days: DateString[] };

const CELL_HEIGHT = 56;

/**
 * One horizontal week row, paged across the weeks the trip spans. Days outside
 * the trip range are dimmed and not selectable.
 *
 * All weeks are built up front and the list is fixed height, so selecting a day
 * is a state change on already mounted views. No layout pass, no jank.
 */
export function CalendarStrip({ rangeStart, rangeEnd, selected, onSelect }: Props) {
  const { width } = useWindowDimensions();
  const pageWidth = width - SCREEN_PAD * 2;
  const listRef = useRef<FlatList<Week>>(null);

  const weeks = useMemo<Week[]>(() => {
    const out: Week[] = [];
    let cursor = startOfWeek(rangeStart);
    const lastWeek = startOfWeek(rangeEnd);
    while (cursor <= lastWeek) {
      out.push({
        key: cursor,
        days: Array.from({ length: 7 }, (_, i) => addDays(cursor, i)),
      });
      cursor = addDays(cursor, 7);
    }
    return out;
  }, [rangeStart, rangeEnd]);

  const initialIndex = Math.max(
    0,
    weeks.findIndex((w) => w.key === startOfWeek(selected))
  );

  return (
    <FlatList
      ref={listRef}
      data={weeks}
      keyExtractor={(week) => week.key}
      horizontal
      pagingEnabled
      showsHorizontalScrollIndicator={false}
      style={styles.list}
      initialScrollIndex={initialIndex}
      getItemLayout={(_, index) => ({
        length: pageWidth,
        offset: pageWidth * index,
        index,
      })}
      renderItem={({ item }) => (
        <View style={[styles.week, { width: pageWidth }]}>
          {item.days.map((date) => {
            const inRange = date >= rangeStart && date <= rangeEnd;
            const isSelected = date === selected;
            return (
              <Pressable
                key={date}
                disabled={!inRange}
                onPress={() => onSelect(date)}
                style={styles.cell}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected, disabled: !inRange }}
                accessibilityLabel={date}
              >
                <Text style={[t('microLabel'), !inRange && styles.outOfRange]}>
                  {weekdayShort(date)}
                </Text>
                <View style={[styles.dayCircle, isSelected && styles.dayCircleSelected]}>
                  <Text
                    style={[
                      t('rowTitle'),
                      isSelected && styles.daySelected,
                      !inRange && styles.outOfRange,
                    ]}
                  >
                    {dayOfMonth(date)}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  list: {
    marginHorizontal: SCREEN_PAD,
    flexGrow: 0,
  },
  week: {
    flexDirection: 'row',
    height: CELL_HEIGHT,
  },
  cell: {
    flex: 1,
    alignItems: 'center',
    gap: 8,
  },
  dayCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCircleSelected: {
    backgroundColor: colors.accent,
  },
  daySelected: {
    color: colors.bg,
  },
  outOfRange: {
    color: colors.hairline,
  },
});

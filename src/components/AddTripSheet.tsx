import { Search } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { type Destination, searchDestinations } from '@/data/destinations';
import type { DateString } from '@/data/types';
import { formatMediumDate } from '@/lib/dates';
import { colors } from '@/theme/colors';
import { SCREEN_PAD } from '@/theme/layout';
import { t } from '@/theme/type';
import { type CalendarRange, InlineCalendar } from './InlineCalendar';
import { PillButton } from './PillButton';
import { Sheet } from './Sheet';
import { FieldInput, FieldValue, SheetField } from './SheetField';

type Props = {
  visible: boolean;
  onClose: () => void;
  onSubmit: (input: {
    city: string;
    country: string;
    startDate: DateString;
    endDate: DateString;
  }) => void;
};

const EMPTY_RANGE: CalendarRange = { start: null, end: null };

export function AddTripSheet({ visible, onClose, onSubmit }: Props) {
  const [query, setQuery] = useState('');
  const [destination, setDestination] = useState<Destination | null>(null);
  const [range, setRange] = useState<CalendarRange>(EMPTY_RANGE);

  // Reset on open rather than on close, so the closing animation plays over
  // the values the user just committed instead of an empty form.
  useEffect(() => {
    if (!visible) return;
    setQuery('');
    setDestination(null);
    setRange(EMPTY_RANGE);
  }, [visible]);

  // Results collapse once a destination is chosen, and come back on the next
  // keystroke because typing clears the choice.
  const results = useMemo(
    () => (destination ? [] : searchDestinations(query)),
    [query, destination]
  );

  function choose(picked: Destination) {
    setDestination(picked);
    setQuery(`${picked.city}, ${picked.country}`);
  }

  const ready = Boolean(destination && range.start && range.end);

  function submit() {
    if (!destination || !range.start || !range.end) return;
    onSubmit({
      city: destination.city,
      country: destination.country,
      startDate: range.start,
      endDate: range.end,
    });
    onClose();
  }

  return (
    <Sheet
      visible={visible}
      label="New trip"
      onClose={onClose}
      footer={<PillButton label="Add trip" onPress={submit} disabled={!ready} />}
    >
      <SheetField label="Destination" icon={Search}>
        <FieldInput
          value={query}
          onChangeText={(text) => {
            setQuery(text);
            setDestination(null);
          }}
          placeholder="Search a city"
        />
      </SheetField>

      {results.map((result) => (
        <Pressable
          key={`${result.city}-${result.country}`}
          onPress={() => choose(result)}
          accessibilityRole="button"
          accessibilityLabel={`${result.city}, ${result.country}`}
          style={({ pressed }) => [styles.result, pressed && styles.pressed]}
        >
          <Text style={t('sheetValue')} numberOfLines={1}>
            {result.city}
            <Text style={styles.country}>{`, ${result.country}`}</Text>
          </Text>
        </Pressable>
      ))}

      <SheetField label="Start date">
        <FieldValue
          value={range.start ? formatMediumDate(range.start) : undefined}
          placeholder="Tap a day below"
        />
      </SheetField>

      <SheetField label="End date" last>
        <FieldValue
          value={range.end ? formatMediumDate(range.end) : undefined}
          placeholder="Tap a second day"
        />
      </SheetField>

      <View style={styles.calendar}>
        <InlineCalendar mode="range" value={range} onChange={setRange} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  result: {
    paddingHorizontal: SCREEN_PAD,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  country: {
    color: colors.textSecondary,
  },
  calendar: {
    // Takes whatever height the fields and results leave, which is what makes
    // the results push the calendar down rather than float over it. minHeight
    // matters: flex alone resolves to zero until the sheet is tall enough to
    // clamp against its own maximum.
    flex: 1,
    minHeight: 280,
  },
  pressed: {
    opacity: 0.55,
  },
});

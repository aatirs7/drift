import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { DateString, ItemType, TimeString, Trip } from '@/data/types';
import { formatMediumDate } from '@/lib/dates';
import { iconForType } from '@/lib/icons';
import { colors } from '@/theme/colors';
import { ICON_SIZE, ICON_STROKE, SCREEN_PAD } from '@/theme/layout';
import { InlineCalendar } from './InlineCalendar';
import { PillButton } from './PillButton';
import { Sheet } from './Sheet';
import { FieldInput, FieldValue, SheetField } from './SheetField';
import { TimePicker } from './TimePicker';

type Props = {
  visible: boolean;
  trip: Trip;
  /** The day selected in the trip detail calendar strip. */
  defaultDate: DateString;
  onClose: () => void;
  onSubmit: (input: {
    date: DateString;
    time: TimeString;
    type: ItemType;
    title: string;
    subtitle: string;
  }) => void;
};

/** The five types offered here. `other` stays available to the API, not the UI. */
const TYPES: ItemType[] = ['flight', 'train', 'hotel', 'food', 'activity'];

const CHIP = 46;

type Expanded = 'none' | 'date' | 'time';

export function AddItemSheet({ visible, trip, defaultDate, onClose, onSubmit }: Props) {
  const [type, setType] = useState<ItemType | null>(null);
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [date, setDate] = useState<DateString>(defaultDate);
  const [time, setTime] = useState<TimeString>('');
  const [expanded, setExpanded] = useState<Expanded>('none');

  // Reset on open rather than on close, so the closing animation plays over
  // the values the user just committed instead of an empty form.
  useEffect(() => {
    if (!visible) return;
    setType(null);
    setTitle('');
    setSubtitle('');
    setDate(defaultDate);
    setTime('');
    setExpanded('none');
  }, [visible, defaultDate]);

  const ready = Boolean(type && title.trim() && date);

  function submit() {
    if (!ready || !type) return;
    onSubmit({ date, time, type, title: title.trim(), subtitle: subtitle.trim() });
    onClose();
  }

  return (
    <Sheet
      visible={visible}
      label="New item"
      onClose={onClose}
      footer={<PillButton label="Add to day" onPress={submit} disabled={!ready} />}
    >
      <View style={styles.chips}>
        {TYPES.map((candidate) => {
          const Icon = iconForType(candidate);
          const selected = candidate === type;
          return (
            <Pressable
              key={candidate}
              onPress={() => setType(candidate)}
              accessibilityRole="button"
              accessibilityLabel={candidate}
              accessibilityState={{ selected }}
              style={({ pressed }) => [
                styles.chip,
                selected && styles.chipSelected,
                pressed && styles.pressed,
              ]}
            >
              <Icon
                size={ICON_SIZE}
                strokeWidth={ICON_STROKE}
                color={selected ? colors.bg : colors.textSecondary}
              />
            </Pressable>
          );
        })}
      </View>

      <SheetField label="Title">
        <FieldInput value={title} onChangeText={setTitle} placeholder="e.g. Flight AA123" />
      </SheetField>

      <SheetField label="Subtitle">
        <FieldInput
          value={subtitle}
          onChangeText={setSubtitle}
          placeholder="Optional, e.g. details, address"
        />
      </SheetField>

      <SheetField
        label="Date"
        onPress={() => setExpanded((current) => (current === 'date' ? 'none' : 'date'))}
      >
        <FieldValue value={formatMediumDate(date)} placeholder="Pick a day" />
      </SheetField>

      {expanded === 'date' ? (
        <View style={styles.calendar}>
          <InlineCalendar
            mode="single"
            value={date}
            minDate={trip.startDate}
            maxDate={trip.endDate}
            onChange={setDate}
          />
        </View>
      ) : null}

      <SheetField
        label="Time"
        last
        onPress={() => setExpanded((current) => (current === 'time' ? 'none' : 'time'))}
      >
        <FieldValue value={time} placeholder="Optional" />
      </SheetField>

      {expanded === 'time' ? <TimePicker value={time} onChange={setTime} /> : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  chips: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: SCREEN_PAD,
    paddingBottom: 18,
  },
  chip: {
    width: CHIP,
    height: CHIP,
    borderRadius: CHIP / 2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.textTertiary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipSelected: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  calendar: {
    // Bounded so the fields and the button stay on screen with the calendar
    // open, which is the whole point of expanding inline rather than pushing.
    height: 300,
  },
  pressed: {
    opacity: 0.55,
  },
});

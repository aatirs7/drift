import DateTimePicker from '@react-native-community/datetimepicker';
import { Platform, StyleSheet, View } from 'react-native';

import type { TimeString } from '@/data/types';
import { parseTime, toTimeString } from '@/lib/dates';
import { colors } from '@/theme/colors';
import { SCREEN_PAD } from '@/theme/layout';
import { FieldInput } from './SheetField';

type Props = {
  /** Empty when no time is set yet. */
  value: TimeString;
  onChange: (time: TimeString) => void;
};

/** Seeds the picker at a sensible hour rather than the current minute. */
const DEFAULT_TIME = '09:00';

/**
 * The system time picker, expanded inline under the TIME field.
 *
 * The native module has no web implementation and renders nothing there, so
 * web QA gets a plain HH:MM input instead. That path exists for the browser
 * harness in README.md, not for shipping.
 */
export function TimePicker({ value, onChange }: Props) {
  if (Platform.OS === 'web') {
    return (
      <View style={styles.web}>
        <FieldInput
          value={value}
          onChangeText={onChange}
          placeholder="HH:MM"
          keyboardType="numbers-and-punctuation"
        />
      </View>
    );
  }

  return (
    <View style={styles.picker}>
      <DateTimePicker
        value={parseTime(value || DEFAULT_TIME)}
        mode="time"
        display="spinner"
        themeVariant="dark"
        textColor={colors.textPrimary}
        onValueChange={(_event, date) => onChange(toTimeString(date))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  picker: {
    // The spinner sets its own height. Keeping it flush with the fields above
    // avoids a gap that reads as a broken row.
    marginTop: -6,
  },
  web: {
    paddingHorizontal: SCREEN_PAD,
    paddingBottom: 12,
  },
});

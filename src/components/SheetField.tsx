import type { LucideIcon } from 'lucide-react-native';
import type { ReactNode, RefObject } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { colors } from '@/theme/colors';
import { ICON_SIZE, ICON_STROKE, SCREEN_PAD } from '@/theme/layout';
import { t } from '@/theme/type';

type FieldProps = {
  label: string;
  /** Sits to the left of the label and value, for example a magnifier. */
  icon?: LucideIcon;
  onPress?: () => void;
  /** Suppress the divider on the last field of a group. */
  last?: boolean;
  /** Sits at the right of the row, for example a settings toggle. */
  accessory?: ReactNode;
  children: ReactNode;
};

/**
 * One row of a sheet form: micro-label above, value or input below, hairline
 * underneath. Text fields carry no edit affordance, the row is the affordance.
 */
export function SheetField({
  label,
  icon: Icon,
  onPress,
  last = false,
  accessory,
  children,
}: FieldProps) {
  const body = (
    <View style={[styles.field, last && styles.fieldLast]}>
      {Icon ? (
        <Icon
          size={ICON_SIZE}
          strokeWidth={ICON_STROKE}
          color={colors.textTertiary}
          style={styles.icon}
        />
      ) : null}
      <View style={styles.body}>
        <Text style={[t('microLabel'), styles.label]}>{label}</Text>
        {children}
      </View>
      {accessory ? <View style={styles.accessory}>{accessory}</View> : null}
    </View>
  );

  if (!onPress) return body;

  return (
    <Pressable onPress={onPress} style={({ pressed }) => (pressed ? styles.pressed : undefined)}>
      {body}
    </Pressable>
  );
}

/** The value line of a field that opens a picker rather than the keyboard. */
export function FieldValue({ value, placeholder }: { value?: string; placeholder: string }) {
  return (
    <Text style={[t('sheetValue'), !value && styles.placeholder]}>{value || placeholder}</Text>
  );
}

type InputProps = {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  autoFocus?: boolean;
  keyboardType?: 'default' | 'numbers-and-punctuation';
  onSubmitEditing?: () => void;
  /** Cities and places are proper nouns, so they read better capitalised. */
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  /**
   * Grows with the text instead of scrolling one fixed line.
   *
   * For the planner's intent input, which asks for a sentence rather than a
   * value. The single line height below is a deliberate anti-jump measure for
   * form rows and is exactly wrong here, so multiline swaps it for a floor.
   */
  multiline?: boolean;
  /** Lets a sibling control, like the dictation glyph, focus the field. */
  inputRef?: RefObject<TextInput | null>;
};

/** The value line of a field that takes typing. */
export function FieldInput({
  value,
  onChangeText,
  placeholder,
  autoFocus,
  keyboardType = 'default',
  onSubmitEditing,
  autoCapitalize = 'sentences',
  multiline = false,
  inputRef,
}: InputProps) {
  return (
    <TextInput
      ref={inputRef}
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={colors.textTertiary}
      autoFocus={autoFocus}
      keyboardType={keyboardType}
      keyboardAppearance="dark"
      multiline={multiline}
      // A multiline field keeps the return key as a newline, so submitting is
      // the pill's job there rather than the keyboard's.
      returnKeyType={multiline ? undefined : 'done'}
      // Every field in these sheets is a proper noun, an address or a code:
      // a destination, a hotel name, a station, a flight number like SK682.
      // Autocorrect fights all of them, and it fought the destination search
      // hardest because it rewrites the query as you type it.
      autoCorrect={false}
      spellCheck={false}
      autoComplete="off"
      textContentType="none"
      autoCapitalize={autoCapitalize}
      onSubmitEditing={onSubmitEditing}
      style={[t('sheetValue'), multiline ? styles.inputMultiline : styles.input]}
    />
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SCREEN_PAD,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  fieldLast: {
    borderBottomWidth: 0,
  },
  icon: {
    marginRight: 12,
  },
  body: {
    flex: 1,
  },
  accessory: {
    marginLeft: 12,
  },
  label: {
    marginBottom: 3,
  },
  placeholder: {
    color: colors.textTertiary,
  },
  input: {
    // Height is fixed so the row does not jump between empty and filled, and
    // padding is zeroed because Android inputs carry their own.
    height: 22,
    padding: 0,
  },
  inputMultiline: {
    // A floor rather than a fixed height: this one is meant to grow, and it
    // starts tall enough to read as somewhere to write a sentence.
    minHeight: 72,
    padding: 0,
    textAlignVertical: 'top',
  },
  pressed: {
    opacity: 0.55,
  },
});

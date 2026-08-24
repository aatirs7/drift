import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme/colors';
import { PILL_HEIGHT } from '@/theme/layout';
import { t } from '@/theme/type';

type Props = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** solid is the white commit button. outline is the secondary choice. */
  variant?: 'solid' | 'outline';
  /** Sits to the left of the label, for example the Apple mark. */
  glyph?: ReactNode;
};

/** The full width pill that commits a sheet or a screen. Monochrome, no color. */
export function PillButton({
  label,
  onPress,
  disabled = false,
  variant = 'solid',
  glyph,
}: Props) {
  const outline = variant === 'outline';

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.pill,
        outline && styles.outline,
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      {glyph ? <View style={styles.glyph}>{glyph}</View> : null}
      <Text style={[t('pillLabel'), outline && styles.outlineLabel]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    height: PILL_HEIGHT,
    borderRadius: PILL_HEIGHT / 2,
    backgroundColor: colors.accent,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  outline: {
    backgroundColor: 'transparent',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.textTertiary,
  },
  outlineLabel: {
    color: colors.textPrimary,
  },
  glyph: {
    marginRight: 8,
  },
  disabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.8,
  },
});

import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme/colors';
import { DASHED_RADIUS, PILL_HEIGHT } from '@/theme/layout';
import { t } from '@/theme/type';

type Props = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /**
   * solid is the white commit button. outline is the secondary choice.
   *
   * dashed is neither: it is an empty slot asking to be filled, used for Add
   * document. It reads as a placeholder rather than an action, which is why it
   * is a rounded rectangle with a dashed hairline instead of a pill.
   */
  variant?: 'solid' | 'outline' | 'dashed';
  /** Sits to the left of the label, for example the Apple mark. */
  glyph?: ReactNode;
  /** Shows a spinner and blocks presses while the action is in flight. */
  busy?: boolean;
};

/** The full width pill that commits a sheet or a screen. Monochrome, no color. */
export function PillButton({
  label,
  onPress,
  disabled = false,
  variant = 'solid',
  glyph,
  busy = false,
}: Props) {
  const outline = variant === 'outline';
  const dashed = variant === 'dashed';
  const inert = disabled || busy;

  return (
    <Pressable
      onPress={onPress}
      disabled={inert}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inert, busy }}
      style={({ pressed }) => [
        styles.pill,
        outline && styles.outline,
        dashed && styles.dashed,
        disabled && styles.disabled,
        pressed && !inert && styles.pressed,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={outline || dashed ? colors.textPrimary : colors.bg} />
      ) : (
        <>
          {glyph ? <View style={styles.glyph}>{glyph}</View> : null}
          <Text
            style={[
              t('pillLabel'),
              outline && styles.outlineLabel,
              dashed && styles.dashedLabel,
            ]}
          >
            {label}
          </Text>
        </>
      )}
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
  dashed: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.hairline,
    // A rounded rectangle rather than a pill. A slot to fill should not look
    // like the white button that commits a form.
    borderRadius: DASHED_RADIUS,
  },
  dashedLabel: {
    color: colors.textTertiary,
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

import { BlurView } from 'expo-blur';
import type { LucideIcon } from 'lucide-react-native';
import { ChevronLeft } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors } from '@/theme/colors';
import { HEADER_HEIGHT, ICON_STROKE, SCREEN_PAD } from '@/theme/layout';
import { t } from '@/theme/type';

export type HeaderAction = {
  icon: LucideIcon;
  onPress?: () => void;
  label: string;
};

type Props = {
  /** Shown on the left. Omit when a back button takes its place. */
  wordmark?: string;
  onBack?: () => void;
  actions: HeaderAction[];
};

/**
 * Wordmark (or back chevron) on the left, a frosted pill of icon actions on
 * the right. Sits over the hero photo, above the top scrim.
 */
export function HeaderBar({ wordmark, onBack, actions }: Props) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.bar, { paddingTop: insets.top, pointerEvents: 'box-none' }]}>
      <View style={[styles.inner, { pointerEvents: 'box-none' }]}>
        {onBack ? (
          <Pressable
            onPress={onBack}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Back"
            style={({ pressed }) => [styles.back, pressed && styles.pressed]}
          >
            <ChevronLeft size={22} strokeWidth={ICON_STROKE} color={colors.textPrimary} />
          </Pressable>
        ) : (
          <Text style={t('wordmark')}>{wordmark}</Text>
        )}

        <BlurView intensity={24} tint="dark" style={styles.pill}>
          {actions.map((action) => (
            <Pressable
              key={action.label}
              onPress={action.onPress}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={action.label}
              style={({ pressed }) => [styles.action, pressed && styles.pressed]}
            >
              <action.icon size={19} strokeWidth={ICON_STROKE} color={colors.textPrimary} />
            </Pressable>
          ))}
        </BlurView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  inner: {
    height: HEADER_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SCREEN_PAD,
  },
  back: {
    width: 32,
    height: 32,
    marginLeft: -8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: colors.pill,
  },
  action: {
    width: 44,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.55,
  },
});

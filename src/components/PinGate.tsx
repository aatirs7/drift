import { Delete } from 'lucide-react-native';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PASSCODE_LENGTH, lock, markUnlocked, ownerForPasscode, unlockedOwner } from '@/lib/lock';
import { colors } from '@/theme/colors';
import { ICON_STROKE, SCREEN_PAD } from '@/theme/layout';
import { t } from '@/theme/type';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'] as const;

type LockControl = { relock: () => void };

const LockContext = createContext<LockControl | null>(null);

/**
 * Lets a screen send the app back to the passcode. Sign out uses it, so that
 * row does something visible instead of quietly closing a sheet.
 */
export function useLock(): LockControl {
  const value = useContext(LockContext);
  if (!value) throw new Error('useLock must be used inside a PinGate.');
  return value;
}

/** Renders `children` only once the passcode has been entered. */
export function PinGate({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [checked, setChecked] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [entry, setEntry] = useState('');
  const [error, setError] = useState(false);
  const shake = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let active = true;
    // Resolves the owner too, so no request can go out before the app knows
    // which account it is in.
    unlockedOwner().then((owner) => {
      if (!active) return;
      setUnlocked(owner !== null);
      setChecked(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const fail = useCallback(() => {
    setError(true);
    setEntry('');
    Animated.sequence([
      Animated.timing(shake, { toValue: 1, duration: 55, useNativeDriver: true }),
      Animated.timing(shake, { toValue: -1, duration: 55, useNativeDriver: true }),
      Animated.timing(shake, { toValue: 1, duration: 55, useNativeDriver: true }),
      Animated.timing(shake, { toValue: 0, duration: 55, useNativeDriver: true }),
    ]).start();
  }, [shake]);

  const control = useMemo<LockControl>(
    () => ({
      relock: () => {
        setEntry('');
        setError(false);
        setUnlocked(false);
        void lock();
      },
    }),
    []
  );

  const press = useCallback(
    (key: string) => {
      if (key === '') return;
      setError(false);

      if (key === 'del') {
        setEntry((current) => current.slice(0, -1));
        return;
      }

      setEntry((current) => {
        if (current.length >= PASSCODE_LENGTH) return current;
        const next = current + key;
        if (next.length === PASSCODE_LENGTH) {
          const owner = ownerForPasscode(next);
          if (owner) {
            markUnlocked(owner).then(() => setUnlocked(true));
          } else {
            // Defer so the final dot paints before the reset.
            setTimeout(fail, 90);
          }
        }
        return next;
      });
    },
    [fail]
  );

  // Hold a blank screen rather than flashing the gate at someone already in.
  if (!checked) return <View style={styles.screen} />;
  if (unlocked) return <LockContext.Provider value={control}>{children}</LockContext.Provider>;

  return (
    <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <View style={styles.top}>
        <Text style={t('wordmark')}>Drift</Text>
        <Text style={[t('emptyBody'), styles.prompt]}>
          {error ? 'Incorrect passcode' : 'Enter your passcode'}
        </Text>

        <Animated.View
          style={[
            styles.dots,
            { transform: [{ translateX: shake.interpolate({ inputRange: [-1, 1], outputRange: [-9, 9] }) }] },
          ]}
        >
          {Array.from({ length: PASSCODE_LENGTH }, (_, i) => (
            <View key={i} style={[styles.dot, i < entry.length && styles.dotFilled]} />
          ))}
        </Animated.View>
      </View>

      <View style={styles.pad}>
        {KEYS.map((key, i) => (
          <Pressable
            key={`${key}-${i}`}
            onPress={() => press(key)}
            disabled={key === ''}
            accessibilityRole="button"
            accessibilityLabel={key === 'del' ? 'Delete' : key}
            style={({ pressed }) => [styles.key, pressed && key !== '' && styles.keyPressed]}
          >
            {key === 'del' ? (
              <Delete size={22} strokeWidth={ICON_STROKE} color={colors.textSecondary} />
            ) : (
              <Text style={styles.keyLabel}>{key}</Text>
            )}
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  top: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  prompt: {
    marginTop: 4,
  },
  dots: {
    flexDirection: 'row',
    gap: 14,
    marginTop: 16,
  },
  dot: {
    width: 11,
    height: 11,
    borderRadius: 5.5,
    borderWidth: 1,
    borderColor: colors.textTertiary,
  },
  dotFilled: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  pad: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: SCREEN_PAD,
    paddingBottom: 32,
    maxWidth: 340,
    alignSelf: 'center',
    width: '100%',
  },
  key: {
    width: '33.333%',
    height: 68,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyPressed: {
    opacity: 0.45,
  },
  keyLabel: {
    ...t('countdown'),
    fontSize: 25,
    color: colors.textPrimary,
  },
});

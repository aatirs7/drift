import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { hasOnboarded, markOnboarded } from '@/lib/onboarding';
import { colors } from '@/theme/colors';
import { Onboarding } from './Onboarding';

/**
 * Renders `children` once onboarding has been through, which is every launch
 * after the first. Sits outside PinGate, so the order is slides, sign in,
 * passcode, app.
 */
export function OnboardingGate({ children }: { children: ReactNode }) {
  const [checked, setChecked] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let active = true;
    hasOnboarded().then((value) => {
      if (!active) return;
      setDone(value);
      setChecked(true);
    });
    return () => {
      active = false;
    };
  }, []);

  // Hold a blank screen rather than flashing the carousel at a returning user.
  if (!checked) return <View style={styles.screen} />;
  if (done) return <>{children}</>;

  return (
    <Onboarding
      onDone={() => {
        setDone(true);
        void markOnboarded();
      }}
    />
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
});

import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { NotificationSync } from '@/components/NotificationSync';
import { OnboardingGate } from '@/components/OnboardingGate';
import { PinGate } from '@/components/PinGate';
import { TripsProvider } from '@/data/store';
import { installNotificationHandler } from '@/lib/notifications';
import { colors } from '@/theme/colors';

SplashScreen.preventAutoHideAsync().catch(() => {
  // Already hidden, nothing to do.
});

// How a notification behaves when one arrives with the app open. Set once, at
// module scope, because it has to be in place before any notification can be
// delivered rather than after the first render.
installNotificationHandler();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync().catch(() => {
        // Already hidden, nothing to do.
      });
    }
  }, [fontsLoaded, fontError]);

  // Render nothing rather than a frame of fallback type at the wrong metrics.
  if (!fontsLoaded && !fontError) return null;

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <OnboardingGate>
        <PinGate>
          <TripsProvider>
            <NotificationSync />
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: colors.bg },
                animation: 'slide_from_right',
              }}
            />
          </TripsProvider>
        </PinGate>
      </OnboardingGate>
    </SafeAreaProvider>
  );
}

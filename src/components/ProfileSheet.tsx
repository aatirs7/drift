import Constants from 'expo-constants';
import { useCallback, useEffect, useState } from 'react';
import { Linking, Platform, StyleSheet, Switch } from 'react-native';

import {
  type PermissionState,
  isEnabled,
  permissionState,
  requestPermission,
  setEnabled,
} from '@/lib/notifications';
import { colors } from '@/theme/colors';
import { useLock } from './PinGate';
import { SectionLabel } from './SectionLabel';
import { FieldValue, SheetField } from './SheetField';
import { Sheet } from './Sheet';

type Props = {
  visible: boolean;
  onClose: () => void;
};

const VERSION = Constants.expoConfig?.version ?? '1.0.0';

/** A placeholder until Clerk lands and there is an account to show. */
export function ProfileSheet({ visible, onClose }: Props) {
  const { relock } = useLock();

  const [permission, setPermission] = useState<PermissionState>('undetermined');
  const [enabled, setLocalEnabled] = useState(true);

  // Re-read on every open. Permission can be changed in iOS Settings while the
  // app is backgrounded, so a value cached from the first open goes stale
  // without anything in the app happening.
  const refresh = useCallback(async () => {
    setPermission(await permissionState());
    setLocalEnabled(await isEnabled());
  }, []);

  useEffect(() => {
    if (!visible) return;
    void refresh();
  }, [visible, refresh]);

  const denied = permission === 'denied';

  async function toggle(next: boolean) {
    // Switching on without permission has to ask for it first, or the toggle
    // says yes while iOS says no.
    if (next && permission !== 'granted') {
      const granted = await requestPermission();
      setPermission(await permissionState());
      if (!granted) return;
    }

    setLocalEnabled(next);
    await setEnabled(next);
    // NotificationSync rebuilds the schedule from this flag, and it reads it
    // on the next data change or foreground. Nothing to do here.
  }

  function signOut() {
    // TODO: end the Clerk session here once Clerk lands. There is no session
    // yet, so the honest equivalent is dropping the passcode and sending the
    // user back to the gate. It has to do something visible: a row that only
    // closes the sheet is a dead button.
    onClose();
    relock();
  }

  return (
    <Sheet visible={visible} label="Profile" onClose={onClose}>
      <SectionLabel label="Preferences" flush />

      <SheetField
        label="Notifications"
        last
        // Refused in iOS Settings, so the switch cannot turn it back on. The
        // row becomes a signpost to the only place that can, rather than a
        // control that silently does nothing.
        onPress={denied ? () => void Linking.openSettings() : undefined}
        accessory={
          denied ? undefined : (
            <Switch
              value={enabled}
              onValueChange={(next) => void toggle(next)}
              accessibilityLabel="Notifications"
              // Monochrome, like everything else. The platform default here is
              // green, which would be the only hue in the app.
              trackColor={{ false: colors.iconCircle, true: colors.accent }}
              thumbColor={enabled ? colors.bg : colors.textTertiary}
              ios_backgroundColor={colors.iconCircle}
              style={styles.switch}
            />
          )
        }
      >
        <FieldValue
          value={denied ? offLabel() : enabled ? 'On' : 'Off'}
          placeholder="Off"
        />
      </SheetField>

      <SectionLabel label="About" />

      <SheetField label="Version">
        <FieldValue value={VERSION} placeholder={VERSION} />
      </SheetField>

      <SheetField label="Account" last onPress={signOut}>
        <FieldValue value="Sign out" placeholder="Sign out" />
      </SheetField>
    </Sheet>
  );
}

/** Names the place the user has to go, which differs by platform. */
function offLabel(): string {
  return Platform.OS === 'ios' ? 'Off in iOS Settings' : 'Off in Settings';
}

const styles = StyleSheet.create({
  switch: {
    // The stock switch is tall enough to stretch the row it sits in.
    transform: [{ scale: 0.85 }],
  },
});

import { ActionSheetIOS, Alert, Platform } from 'react-native';

/**
 * Destructive confirmations, using the platform's own UI.
 *
 * iOS gets a real action sheet. Everywhere else falls back to an alert with
 * the same two choices, and web falls back again to the browser dialog,
 * because react-native-web does not implement Alert. The web path exists for
 * the QA harness in README.md, not for shipping.
 */

function sheet(title: string, destructive: string, onConfirm: () => void) {
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title,
        options: ['Cancel', destructive],
        destructiveButtonIndex: 1,
        cancelButtonIndex: 0,
        userInterfaceStyle: 'dark',
      },
      (index) => {
        if (index === 1) onConfirm();
      }
    );
    return;
  }

  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${destructive}?`)) onConfirm();
    return;
  }

  Alert.alert(title, undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: destructive, style: 'destructive', onPress: onConfirm },
  ]);
}

function alert(title: string, body: string, destructive: string, onConfirm: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${body}`)) onConfirm();
    return;
  }

  Alert.alert(title, body, [
    { text: 'Cancel', style: 'cancel' },
    { text: destructive, style: 'destructive', onPress: onConfirm },
  ]);
}

/** Two steps, because deleting a trip takes its whole itinerary with it. */
export function confirmDeleteTrip(name: string, onConfirm: () => void) {
  sheet(name, 'Delete Trip', () => {
    alert('Delete trip?', 'This deletes the trip and all its items.', 'Delete', onConfirm);
  });
}

/** One step. A single item is cheap enough to lose. */
export function confirmDeleteItem(title: string, onConfirm: () => void) {
  sheet(title, 'Delete Item', onConfirm);
}

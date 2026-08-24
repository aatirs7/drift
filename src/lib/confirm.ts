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

/**
 * Where a document comes from: a file, or the photo library.
 *
 * Two sources rather than one picker because they are two different system
 * UIs, and asking first is shorter than opening the wrong one.
 */
export function openAddDocument(onFile: () => void, onPhoto: () => void) {
  const options = ['Cancel', 'Choose a File', 'Choose a Photo'];

  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      { title: 'Add document', options, cancelButtonIndex: 0, userInterfaceStyle: 'dark' },
      (index) => {
        if (index === 1) onFile();
        if (index === 2) onPhoto();
      }
    );
    return;
  }

  if (Platform.OS === 'web') {
    // No photo library worth reaching on the QA harness, so this is the file
    // branch and nothing else.
    onFile();
    return;
  }

  Alert.alert('Add document', undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Choose a File', onPress: onFile },
    { text: 'Choose a Photo', onPress: onPhoto },
  ]);
}

/** Long press on a document row. Delete confirms, because the file goes too. */
export function openDocumentMenu(title: string, onRename: () => void, onDelete: () => void) {
  const confirmDelete = () =>
    alert(
      'Delete document?',
      'This deletes the document and the file behind it.',
      'Delete',
      onDelete
    );

  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title,
        options: ['Cancel', 'Rename', 'Delete Document'],
        destructiveButtonIndex: 2,
        cancelButtonIndex: 0,
        userInterfaceStyle: 'dark',
      },
      (index) => {
        if (index === 1) onRename();
        if (index === 2) confirmDelete();
      }
    );
    return;
  }

  if (Platform.OS === 'web') {
    confirmDelete();
    return;
  }

  Alert.alert(title, undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Rename', onPress: onRename },
    { text: 'Delete Document', style: 'destructive', onPress: confirmDelete },
  ]);
}

/**
 * The Trip Detail overflow menu.
 *
 * Share is listed but disabled, because the row is a signpost rather than a
 * button. It says the feature is coming without pretending it is here.
 */
export function openTripMenu(name: string, onDelete: () => void) {
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: name,
        options: ['Cancel', 'Share (coming soon)', 'Delete Trip'],
        destructiveButtonIndex: 2,
        cancelButtonIndex: 0,
        disabledButtonIndices: [1],
        userInterfaceStyle: 'dark',
      },
      (index) => {
        if (index === 2) confirmDeleteTrip(name, onDelete);
      }
    );
    return;
  }

  if (Platform.OS === 'web') {
    confirmDeleteTrip(name, onDelete);
    return;
  }

  Alert.alert(name, undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete Trip', style: 'destructive', onPress: () => confirmDeleteTrip(name, onDelete) },
  ]);
}

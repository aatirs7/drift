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
 * Long press on a plan in progress.
 *
 * Two steps, like deleting a trip, because the picks are the only thing the
 * session holds and they are gone afterwards. Nothing in the itinerary is
 * touched either way: an abandoned plan never wrote anything to begin with,
 * and the confirmation says so rather than implying items are at risk.
 */
export function confirmDiscardPlan(onConfirm: () => void) {
  sheet('Planning in progress', 'Discard plan', () => {
    alert(
      'Discard this plan?',
      'The places you picked are lost. Nothing in your itinerary changes.',
      'Discard',
      onConfirm
    );
  });
}

/**
 * The Trip Detail overflow menu.
 *
 * Plan sits first because it is the only thing here anyone opens this menu to
 * do. Share is listed but disabled, because the row is a signpost rather than
 * a button. It says the feature is coming without pretending it is here.
 */
export function openTripMenu(name: string, onPlan: (() => void) | null, onDelete: () => void) {
  // A null onPlan means the places provider does not cover this destination,
  // so the row is not drawn at all rather than drawn and disabled. A disabled
  // row invites a tap and explains nothing.
  const canPlan = onPlan !== null;

  if (Platform.OS === 'ios') {
    const options = canPlan
      ? ['Cancel', 'Plan this trip', 'Share (coming soon)', 'Delete Trip']
      : ['Cancel', 'Share (coming soon)', 'Delete Trip'];
    const shareIndex = canPlan ? 2 : 1;
    const deleteIndex = canPlan ? 3 : 2;

    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: name,
        options,
        destructiveButtonIndex: deleteIndex,
        cancelButtonIndex: 0,
        disabledButtonIndices: [shareIndex],
        userInterfaceStyle: 'dark',
      },
      (index) => {
        if (canPlan && index === 1) onPlan();
        if (index === deleteIndex) confirmDeleteTrip(name, onDelete);
      }
    );
    return;
  }

  if (Platform.OS === 'web') {
    // The QA harness has one dialog and it answers yes or no, so a menu has to
    // become a chain of questions. Plan is asked first and declining it falls
    // through to the delete confirmation, which is the same order as the real
    // sheet. This path exists for README.md's web QA, not for shipping.
    if (canPlan && window.confirm(`${name}

Plan this trip?`)) {
      onPlan();
      return;
    }
    confirmDeleteTrip(name, onDelete);
    return;
  }

  Alert.alert(name, undefined, [
    { text: 'Cancel', style: 'cancel' },
    ...(canPlan ? [{ text: 'Plan this trip', onPress: onPlan }] : []),
    { text: 'Delete Trip', style: 'destructive', onPress: () => confirmDeleteTrip(name, onDelete) },
  ]);
}


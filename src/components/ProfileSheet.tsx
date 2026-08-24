import Constants from 'expo-constants';

import { FieldValue, SheetField } from './SheetField';
import { Sheet } from './Sheet';

type Props = {
  visible: boolean;
  onClose: () => void;
};

const VERSION = Constants.expoConfig?.version ?? '1.0.0';

/** A placeholder until Clerk lands and there is an account to show. */
export function ProfileSheet({ visible, onClose }: Props) {
  function signOut() {
    // TODO: sign out through Clerk. There is no session to end yet: the app is
    // gated by the shared passcode in src/lib/lock.ts and every row belongs to
    // one seeded owner, so this row exists to hold the place in the layout.
    onClose();
  }

  return (
    <Sheet visible={visible} label="Profile" onClose={onClose}>
      <SheetField label="Version">
        <FieldValue value={VERSION} placeholder={VERSION} />
      </SheetField>

      <SheetField label="Account" last onPress={signOut}>
        <FieldValue value="Sign out" placeholder="Sign out" />
      </SheetField>
    </Sheet>
  );
}

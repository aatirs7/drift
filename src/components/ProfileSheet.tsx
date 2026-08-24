import Constants from 'expo-constants';

import { useLock } from './PinGate';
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
      <SheetField label="Version">
        <FieldValue value={VERSION} placeholder={VERSION} />
      </SheetField>

      <SheetField label="Account" last onPress={signOut}>
        <FieldValue value="Sign out" placeholder="Sign out" />
      </SheetField>
    </Sheet>
  );
}

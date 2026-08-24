import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme/colors';
import { SCREEN_PAD } from '@/theme/layout';
import { t } from '@/theme/type';
import { PillButton } from './PillButton';
import { Sheet } from './Sheet';
import { FieldInput, SheetField } from './SheetField';

type Props = {
  visible: boolean;
  /** ADD DOCUMENT while uploading a new file, RENAME for an existing one. */
  mode: 'add' | 'rename';
  /** Prefilled from the filename when adding, from the row when renaming. */
  initialTitle: string;
  /** 0 to 1 while an upload is in flight, null when there is nothing to show. */
  progress: number | null;
  /** Set when the last attempt failed. Shown dim, with the button offering a retry. */
  failed: string | null;
  onClose: () => void;
  onSubmit: (title: string) => void;
};

/**
 * One field, one button.
 *
 * A document only needs a name: everything else about it (its type, its size,
 * where it lives) the file already knows. Asking for more would be a form
 * standing between the user and an attachment they have already chosen.
 */
export function DocumentSheet({
  visible,
  mode,
  initialTitle,
  progress,
  failed,
  onClose,
  onSubmit,
}: Props) {
  const [title, setTitle] = useState(initialTitle);

  // Reset on open rather than on close, so the closing animation plays over
  // the value the user committed instead of an empty field.
  useEffect(() => {
    if (!visible) return;
    setTitle(initialTitle);
  }, [visible, initialTitle]);

  const adding = mode === 'add';
  const busy = progress !== null;
  const ready = title.trim().length > 0;

  function submit() {
    if (!ready || busy) return;
    onSubmit(title.trim());
  }

  return (
    <Sheet
      visible={visible}
      label={adding ? 'Add document' : 'Rename document'}
      onClose={busy ? () => undefined : onClose}
      footer={
        <PillButton
          label={failed ? 'Try again' : adding ? 'Add document' : 'Save'}
          onPress={submit}
          disabled={!ready}
          busy={busy}
        />
      }
    >
      <SheetField label="Title" last>
        <FieldInput
          value={title}
          onChangeText={setTitle}
          placeholder="e.g. Boarding pass"
          autoFocus={!busy}
          onSubmitEditing={submit}
        />
      </SheetField>

      {/*
        A hairline that fills as the upload runs. Deliberately not a percentage
        or a spinner: on a 20 MB file over hotel wifi the user needs to see
        that something is still moving, and nothing more precise than that.
      */}
      {busy ? (
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${Math.round((progress ?? 0) * 100)}%` }]} />
        </View>
      ) : null}

      {failed && !busy ? <Text style={[t('rowMeta'), styles.failed]}>{failed}</Text> : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  track: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.hairline,
    marginHorizontal: SCREEN_PAD,
    marginTop: 16,
  },
  fill: {
    height: '100%',
    backgroundColor: colors.textSecondary,
  },
  failed: {
    paddingHorizontal: SCREEN_PAD,
    paddingTop: 14,
  },
});

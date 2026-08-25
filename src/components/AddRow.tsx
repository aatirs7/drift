import { Plus } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme/colors';
import { ICON_STROKE, SCREEN_PAD } from '@/theme/layout';
import { t } from '@/theme/type';

type Props = {
  label: string;
  onPress: () => void;
};

/**
 * The quiet way to add one more of something.
 *
 * It replaces two louder things that were saying the same thing: the dashed
 * "Add document" box, and the "Add your first item" pill that sat above "Plan
 * this day" and competed with it. Both drew a border around an action that had
 * not earned one. A day with nothing in it should look calm, not like a form
 * waiting to be filled in.
 *
 * Deliberately text only and at tertiary weight. It is always the least
 * important thing on its screen: the pill above it is the offer, and this is
 * the way out of taking it.
 */
export function AddRow({ label, onPress }: Props) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.body}>
        <Plus size={14} strokeWidth={ICON_STROKE} color={colors.textTertiary} />
        <Text style={[t('rowMeta'), styles.label]}>{label}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    paddingHorizontal: SCREEN_PAD,
    paddingVertical: 14,
  },
  body: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  label: {
    marginLeft: 8,
  },
  pressed: {
    opacity: 0.55,
  },
});

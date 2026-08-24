import { StyleSheet, Text, View } from 'react-native';

import { t } from '@/theme/type';

/** The two line, right aligned date block beside a hero title. */
export function StackedDate({ lines }: { lines: [string, string] }) {
  return (
    <View style={styles.block}>
      <Text style={[t('rowMeta'), styles.line]}>{lines[0]}</Text>
      <Text style={[t('rowMeta'), styles.line]}>{lines[1]}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    alignItems: 'flex-end',
  },
  line: {
    textAlign: 'right',
    lineHeight: 16,
  },
});

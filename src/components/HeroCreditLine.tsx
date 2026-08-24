import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import type { HeroCredit } from '@/data/types';
import { colors } from '@/theme/colors';
import { SCREEN_PAD } from '@/theme/layout';
import { t } from '@/theme/type';

const UNSPLASH_URL = 'https://unsplash.com/?utm_source=drift&utm_medium=referral';

/**
 * Photographer and Unsplash credit.
 *
 * Not decoration. The Unsplash API guidelines require both to be shown and
 * linked wherever a fetched photo appears, and production rate limits depend
 * on it. Rendered at the dimmest step in the scale so it reads as a caption,
 * not as content.
 */
export function HeroCreditLine({ credit }: { credit?: HeroCredit }) {
  if (!credit) return null;

  return (
    <View style={styles.row}>
      <Text style={[t('rowMeta'), styles.text]} numberOfLines={1}>
        Photo by{' '}
      </Text>
      <Pressable
        onPress={() => void Linking.openURL(credit.authorUrl)}
        hitSlop={8}
        accessibilityRole="link"
        accessibilityLabel={`${credit.authorName} on Unsplash`}
      >
        <Text style={[t('rowMeta'), styles.link]}>{credit.authorName}</Text>
      </Pressable>
      <Text style={[t('rowMeta'), styles.text]}> on </Text>
      <Pressable
        onPress={() => void Linking.openURL(UNSPLASH_URL)}
        hitSlop={8}
        accessibilityRole="link"
        accessibilityLabel="Unsplash"
      >
        <Text style={[t('rowMeta'), styles.link]}>Unsplash</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SCREEN_PAD,
    paddingTop: 10,
  },
  text: {
    color: colors.hairline,
  },
  link: {
    color: colors.textTertiary,
    textDecorationLine: 'underline',
  },
});

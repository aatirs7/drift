import { useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { ImageSourcePropType } from 'react-native';

import { EMPTY_STATE_HEROES } from '@/data/seed';
import { colors } from '@/theme/colors';
import { SCREEN_PAD } from '@/theme/layout';
import { t } from '@/theme/type';
import { BrandGlyph } from './BrandGlyph';
import { HeroPhoto } from './HeroPhoto';
import { PillButton } from './PillButton';

/**
 * Advances on each mount so a second look shows a different photo.
 *
 * Seeded from the clock rather than zero. A module counter resets when the
 * process does, so on a real device it restarted at the same photo every
 * launch, which is the opposite of rotating.
 */
let rotation = Math.floor(Date.now() / 60000);

const HERO_RATIO = 0.55;

type Props = {
  /** Opens the trip creation flow. */
  onStart: () => void;
  /** The last load failed, so say so rather than implying there are no trips. */
  offline?: boolean;
};

export function EmptyState({ onStart, offline = false }: Props) {
  const hero = useRef<ImageSourcePropType>(
    EMPTY_STATE_HEROES[rotation++ % EMPTY_STATE_HEROES.length]
  ).current;

  return (
    <View style={styles.screen}>
      <HeroPhoto source={hero} heightRatio={HERO_RATIO} />

      <View style={styles.block}>
        <View style={styles.glyph}>
          <BrandGlyph size={24} tintColor={colors.textTertiary} />
        </View>
        <Text style={[t('emptyTitle'), styles.center]}>Your journeys start here</Text>
        <Text style={[t('emptyBody'), styles.center, styles.body]}>
          Your trips will appear here once you add your travel details.
        </Text>

        <View style={styles.action}>
          <PillButton label="Start your first trip" onPress={onStart} variant="outline" />
        </View>

        {offline ? (
          <Text style={[t('rowMeta'), styles.center, styles.offline]}>You're offline</Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  block: {
    alignItems: 'center',
    paddingHorizontal: SCREEN_PAD + 24,
    marginTop: -18,
  },
  glyph: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  center: {
    textAlign: 'center',
  },
  body: {
    marginTop: 8,
  },
  action: {
    alignSelf: 'stretch',
    marginTop: 26,
  },
  offline: {
    marginTop: 14,
  },
});

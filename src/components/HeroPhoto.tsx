import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import type { ImageSourcePropType } from 'react-native';

import { colors } from '@/theme/colors';
import {
  PHOTO_SCRIM,
  TOP_SCRIM_ALPHA,
  easedGradientColors,
  easedGradientLocations,
  easedScrim,
} from '@/theme/gradient';
import { FADE_FRACTION } from '@/theme/layout';

type Props = {
  source: ImageSourcePropType;
  /** Hero height as a fraction of screen height. */
  heightRatio: number;
  /** Rendered over the photo, bottom aligned, inside the faded region. */
  children?: ReactNode;
  /**
   * Crossfade duration in ms when `source` changes. Zero everywhere except
   * Home, which is the one screen whose photo is replaced after first paint,
   * because its hero rotates. The rest mount with their photo already decided
   * and a fade would only add a flicker on arrival.
   */
  transition?: number;
};

/**
 * The one place a hero photo fades into the background.
 *
 * The fade is an eleven stop gradient following easeInOutSine. A two stop
 * linear fade leaves a visible seam where the photo meets `bg` (see the
 * "before" half of Image 8), which is why the stops are not negotiable.
 *
 * The container is painted `bg` underneath the photo so the last stop lands on
 * exactly the same value the screen continues with, and there is no edge at
 * the bottom of the photo at all.
 */
export function HeroPhoto({ source, heightRatio, children, transition = 0 }: Props) {
  const { height } = useWindowDimensions();
  const heroHeight = Math.round(height * heightRatio);
  const fadeHeight = Math.round(heroHeight * FADE_FRACTION);
  const scrimHeight = Math.round(heroHeight * 0.45);

  return (
    <View style={[styles.container, { height: heroHeight }]}>
      <Image
        source={source}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        transition={transition}
        cachePolicy="memory-disk"
      />

      {/* Pulls any photo into the app's dark register. See PHOTO_SCRIM. */}
      <View style={styles.photoScrim} />

      {/* Keeps the wordmark and header pill legible on bright photos. */}
      <LinearGradient
        colors={easedScrim(TOP_SCRIM_ALPHA)}
        locations={easedGradientLocations}
        start={{ x: 0.5, y: 1 }}
        end={{ x: 0.5, y: 0 }}
        style={[styles.scrim, { height: scrimHeight }]}
      />

      <LinearGradient
        colors={easedGradientColors}
        locations={easedGradientLocations}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={[styles.fade, { height: fadeHeight }]}
      />

      {children ? <View style={styles.content}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    // The fade resolves to exactly this value, so the photo edge disappears.
    backgroundColor: colors.bg,
    width: '100%',
  },
  photoScrim: {
    // Purely decorative overlays must not swallow touches.
    pointerEvents: 'none',
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: PHOTO_SCRIM,
  },
  scrim: {
    pointerEvents: 'none',
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  fade: {
    pointerEvents: 'none',
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
  },
  content: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
  },
});

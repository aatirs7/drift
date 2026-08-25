import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { StyleSheet, View } from 'react-native';

import { placePhotoSource } from '@/lib/api';
import { colors } from '@/theme/colors';

type Props = {
  /**
   * The provider's reference, not a URL. Null draws the placeholder and
   * nothing else, which is every place today: Google Places is not wired, so
   * the server has no references to send.
   */
  photoRef: string | null | undefined;
  /** Height and radius are the caller's, because a card and a row differ. */
  style?: StyleProp<ViewStyle>;
  radius?: number;
  /** Laid over the photo, for example a card's fade and its title. */
  children?: ReactNode;
};

/**
 * A place's photo, as a card or a thumbnail.
 *
 * Deliberately not HeroPhoto with another prop. HeroPhoto exists to fade a
 * photo into exactly `bg` so the screen continues with no edge at all, and a
 * card must do the opposite: it has to end, with a corner and a boundary. One
 * component cannot both dissolve and stop, and giving HeroPhoto a flag for it
 * would be the first fork of a shared primitive rather than an extension.
 *
 * The photo is prefetched before it is put on screen, the same discipline
 * heroRotation.ts uses. Handing the URL straight to the Image leaves the
 * container empty while the bytes arrive, so the photo sits over a monochrome
 * field of the right size and fades in when it is ready.
 *
 * It deliberately does not prefetch and then swap. That was the earlier design
 * and it is the reason a photo appeared to vanish and come back on every
 * remount: `ready` starts null each time the component mounts, so a photo
 * already sitting in the disk cache was hidden behind the placeholder until
 * the prefetch call returned to say what the cache already knew. Handing the
 * URL straight to expo-image lets it answer from its own cache in the same
 * frame, and a cached photo now draws immediately.
 *
 * The placeholder is a flat monochrome field, and it is what shows when there
 * is no reference, while one is being fetched, and when the fetch fails. All
 * three are the same state as far as the layout is concerned: the frame is
 * the right size and has nothing in it yet.
 */
export function PlacePhoto({ photoRef, style, radius = 14, children }: Props) {
  const uri = placePhotoSource(photoRef)?.uri ?? null;

  return (
    <View style={[styles.frame, { borderRadius: radius }, style]}>
      {uri ? (
        <Image
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={220}
          cachePolicy="memory-disk"
        />
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    // The placeholder. One flat value, no shimmer and no icon: a card with
    // nothing in it should read as quiet rather than as broken.
    backgroundColor: colors.iconCircle,
    overflow: 'hidden',
  },
});

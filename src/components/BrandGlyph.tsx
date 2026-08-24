import { Image } from 'expo-image';

import { colors } from '@/theme/colors';

const GLYPH = require('../../assets/brand/glyph.png');

type Props = {
  /** Rendered size in points. The mark needs roughly 60 physical pixels to
   *  stay legible, so keep this at 24 or above on a 3x screen, 32 or above on
   *  a 2x screen. Below that the concentric lines merge. */
  size: number;
  tintColor?: string;
};

/** The Drift mark, tintable. White on transparent, so any tint reads true. */
export function BrandGlyph({ size, tintColor = colors.accent }: Props) {
  return (
    <Image
      source={GLYPH}
      style={{ width: size, height: size }}
      tintColor={tintColor}
      contentFit="contain"
      transition={0}
      accessibilityLabel="Drift"
    />
  );
}

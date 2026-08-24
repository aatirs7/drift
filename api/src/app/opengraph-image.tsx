import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';

import * as tokens from '@/site/tokens';

/**
 * The share card, rendered at build time and served as a static file.
 *
 * It is the app's trip header, not a web banner: the torii photo, the eased
 * fade into the background, a micro-label and the destination. A link to the
 * site should look like the thing the site is selling.
 */

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'Drift. Every trip, beautifully kept.';

const root = process.cwd();

export default async function OpengraphImage() {
  const [photo, semibold, bold, medium] = await Promise.all([
    readFile(join(root, 'src/site/media/og-kyoto.jpg')),
    readFile(join(root, 'src/site/fonts/Inter_600SemiBold.ttf')),
    readFile(join(root, 'src/site/fonts/Inter_700Bold.ttf')),
    readFile(join(root, 'src/site/fonts/Inter_500Medium.ttf')),
  ]);

  const photoUrl = `data:image/jpeg;base64,${photo.toString('base64')}`;

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          position: 'relative',
          background: tokens.colors.bg,
        }}
      >
        <img
          src={photoUrl}
          width={size.width}
          height={size.height}
          style={{ position: 'absolute', inset: 0, objectFit: 'cover' }}
          alt=""
        />

        {/* The flat darkening the app lays over every photo. */}
        <div style={{ position: 'absolute', inset: 0, background: tokens.PHOTO_SCRIM }} />

        {/* The eleven stop eased fade, over the lower 60 percent. */}
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: Math.round(size.height * 0.6),
            background: tokens.easedGradient('to bottom'),
          }}
        />

        <div
          style={{
            position: 'absolute',
            left: 64,
            bottom: 56,
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div
            style={{
              fontFamily: 'Inter',
              fontWeight: tokens.type.microLabel.weight,
              fontSize: 22,
              letterSpacing: 3.6,
              color: tokens.colors.textTertiary,
              marginBottom: 14,
            }}
          >
            THE TRIP
          </div>
          <div
            style={{
              fontFamily: 'Inter',
              fontWeight: tokens.type.heroTitle.weight,
              fontSize: 76,
              letterSpacing: -1.5,
              color: tokens.colors.textPrimary,
            }}
          >
            Kyoto
          </div>
        </div>

        <div
          style={{
            position: 'absolute',
            left: 64,
            top: 52,
            fontFamily: 'Inter',
            fontWeight: tokens.type.wordmark.weight,
            fontSize: 26,
            letterSpacing: 5,
            color: tokens.colors.textPrimary,
          }}
        >
          DRIFT
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: 'Inter', data: medium, weight: 500, style: 'normal' },
        { name: 'Inter', data: semibold, weight: 600, style: 'normal' },
        { name: 'Inter', data: bold, weight: 700, style: 'normal' },
      ],
    }
  );
}

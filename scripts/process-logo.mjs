// Turns the source Drift mark (cream line art on a dark textured background)
// into the app assets: a tintable white-on-transparent glyph, the app icon,
// and the splash image.
//
// Run: npm run logo
//
// The glyph is built by forcing every pixel to white and deriving alpha from
// luminance. Because the color channels are white everywhere, a partially
// covered edge pixel fades out cleanly instead of carrying background darkness
// into the antialiasing, so the mark has no halo on a light background.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BRAND = join(ROOT, 'assets', 'brand');
const SOURCE = join(BRAND, 'logo-source.png');

const BG = { r: 0x0a, g: 0x0a, b: 0x0b };

// Luminance ramp. Below LO is background, above HI is solid line, in between
// is the antialiased edge. Tightened until the checkerboard QA sheet is clean.
const LO = 96;
const HI = 168;

const GLYPH_SIZE = 480;
const GLYPH_COVERAGE = 0.88;

const ICON_SIZE = 1024;
const ICON_COVERAGE = 0.55;

const SPLASH_SIZE = 600;
const SPLASH_ALPHA = 0.96;

mkdirSync(BRAND, { recursive: true });

const src = sharp(SOURCE);
const meta = await src.metadata();
const { data, info } = await src.raw().toBuffer({ resolveWithObject: true });
const channels = info.channels;

const luminance = (i) => {
  const r = data[i];
  const g = data[i + 1];
  const b = data[i + 2];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

// Sample the line color from the brightest pixels so the icon uses the real
// cream rather than an assumed one.
let sampled = { r: 0, g: 0, b: 0, n: 0 };
for (let i = 0; i < data.length; i += channels) {
  if (luminance(i) > 200) {
    sampled.r += data[i];
    sampled.g += data[i + 1];
    sampled.b += data[i + 2];
    sampled.n++;
  }
}
const cream =
  sampled.n > 0
    ? {
        r: Math.round(sampled.r / sampled.n),
        g: Math.round(sampled.g / sampled.n),
        b: Math.round(sampled.b / sampled.n),
      }
    : { r: 0xf2, g: 0xef, b: 0xe6 };
const creamHex = `#${[cream.r, cream.g, cream.b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
console.log(`sampled line color: ${creamHex}`);

// White RGB, alpha from the luminance ramp.
const rgba = Buffer.alloc(info.width * info.height * 4);
for (let p = 0; p < info.width * info.height; p++) {
  const lum = luminance(p * channels);
  const a = Math.round(255 * Math.min(1, Math.max(0, (lum - LO) / (HI - LO))));
  rgba[p * 4] = 255;
  rgba[p * 4 + 1] = 255;
  rgba[p * 4 + 2] = 255;
  rgba[p * 4 + 3] = a;
}

// Bounding box of anything meaningfully opaque, so the trim ignores stray
// texture speckle that survived the ramp.
let minX = info.width;
let minY = info.height;
let maxX = -1;
let maxY = -1;
for (let y = 0; y < info.height; y++) {
  for (let x = 0; x < info.width; x++) {
    if (rgba[(y * info.width + x) * 4 + 3] > 24) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
}
if (maxX < 0) throw new Error('no line art found, check the LO and HI thresholds');

const boxW = maxX - minX + 1;
const boxH = maxY - minY + 1;
console.log(`source ${meta.width}x${meta.height}, mark bounds ${boxW}x${boxH}`);

const trimmed = await sharp(rgba, { raw: { width: info.width, height: info.height, channels: 4 } })
  .extract({ left: minX, top: minY, width: boxW, height: boxH })
  .png()
  .toBuffer();

/** The mark on a transparent square, occupying `coverage` of the canvas. */
async function square(size, coverage) {
  const inner = Math.round(size * coverage);
  const scaled = await sharp(trimmed)
    .resize(inner, inner, { fit: 'inside' })
    .png()
    .toBuffer();
  const { width = inner, height = inner } = await sharp(scaled).metadata();
  return sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([
      {
        input: scaled,
        top: Math.round((size - height) / 2),
        left: Math.round((size - width) / 2),
      },
    ])
    .png();
}

// 1. Tintable glyph. White on transparent, one 480px master (max render is
// 160px at 3x, so there is nothing to gain from a larger file).
const glyphPath = join(BRAND, 'glyph.png');
await (await square(GLYPH_SIZE, GLYPH_COVERAGE)).toFile(glyphPath);
console.log(`glyph.png ${GLYPH_SIZE}x${GLYPH_SIZE}`);

// 2. App icon. Cream mark on the app background, no text.
const iconGlyph = await (await square(ICON_SIZE, ICON_COVERAGE)).toBuffer();
const iconTinted = await sharp(iconGlyph)
  .composite([{ input: { create: { width: ICON_SIZE, height: ICON_SIZE, channels: 4, background: { ...cream, alpha: 1 } } }, blend: 'in' }])
  .png()
  .toBuffer();
const iconPath = join(BRAND, 'icon.png');
await sharp({
  create: { width: ICON_SIZE, height: ICON_SIZE, channels: 4, background: { ...BG, alpha: 1 } },
})
  .composite([{ input: iconTinted }])
  .png()
  .toFile(iconPath);
console.log(`icon.png ${ICON_SIZE}x${ICON_SIZE} on ${creamHex}`);

// 3. Splash mark. White at 96 percent on transparent, sized in app.json.
const splashPath = join(BRAND, 'splash.png');
await (await square(SPLASH_SIZE, 1))
  .composite([
    {
      input: {
        create: {
          width: SPLASH_SIZE,
          height: SPLASH_SIZE,
          channels: 4,
          background: { r: 255, g: 255, b: 255, alpha: SPLASH_ALPHA },
        },
      },
      blend: 'in',
    },
  ])
  .toFile(splashPath);
console.log(`splash.png ${SPLASH_SIZE}x${SPLASH_SIZE}`);

// Android adaptive icon foreground, same mark on transparent with the safe
// zone respected (the outer 25 percent of an adaptive icon can be masked off).
const adaptivePath = join(BRAND, 'android-foreground.png');
await (await square(ICON_SIZE, 0.42))
  .composite([{ input: { create: { width: ICON_SIZE, height: ICON_SIZE, channels: 4, background: { ...cream, alpha: 1 } } }, blend: 'in' }])
  .toFile(adaptivePath);
console.log(`android-foreground.png ${ICON_SIZE}x${ICON_SIZE}`);

// 4. QA sheet. The glyph over light and dark checkerboards to expose any halo,
// plus a 24px render to confirm the lines stay distinct at the smallest size
// the app uses.
const CHECK = 20;
function checkerboard(size, a, b) {
  const buf = Buffer.alloc(size * size * 3);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const on = (Math.floor(x / CHECK) + Math.floor(y / CHECK)) % 2 === 0;
      const c = on ? a : b;
      const i = (y * size + x) * 3;
      buf[i] = c[0];
      buf[i + 1] = c[1];
      buf[i + 2] = c[2];
    }
  }
  return sharp(buf, { raw: { width: size, height: size, channels: 3 } }).png().toBuffer();
}

const TILE = 240;
const glyphTile = await sharp(glyphPath).resize(TILE, TILE).png().toBuffer();
const light = await checkerboard(TILE, [255, 255, 255], [214, 214, 214]);
const dark = await checkerboard(TILE, [26, 26, 28], [58, 58, 62]);

const small24 = await sharp(glyphPath).resize(24, 24).png().toBuffer();
const small24Zoom = await sharp(small24)
  .resize(TILE, TILE, { kernel: 'nearest' })
  .png()
  .toBuffer();

const qa = await sharp({
  create: { width: TILE * 3, height: TILE, channels: 3, background: { r: 0, g: 0, b: 0 } },
})
  .composite([
    { input: light, left: 0, top: 0 },
    { input: glyphTile, left: 0, top: 0 },
    { input: dark, left: TILE, top: 0 },
    { input: glyphTile, left: TILE, top: 0 },
    { input: dark, left: TILE * 2, top: 0 },
    { input: small24Zoom, left: TILE * 2, top: 0 },
  ])
  .png()
  .toBuffer();
const qaPath = join(ROOT, 'assets', 'brand', 'qa-sheet.png');
writeFileSync(qaPath, qa);
console.log(`qa-sheet.png (light checker, dark checker, 24px render magnified)`);

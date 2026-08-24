// Imports the source hero photography into assets/heroes at the size and crop
// the app needs (portrait, 1170 wide, metadata stripped).
//
// Run: npm run heroes
//
// SOURCE_DIR holds the original files. It is outside the repo, only the
// processed output is committed. Point it at a new folder to reimport.

import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const SOURCE_DIR = process.env.HERO_SOURCE ?? 'C:/Users/aatir/Downloads/picsfordrift';
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'heroes');

const W = 1170;
const H = 1400;

// source file -> destination name. Destination names are what the app imports,
// so reassigning a photo is a change here and nowhere else.
const MAP = {
  '37efc98f-af3a-4e48-9287-3be2863bdac8.jpg': 'kyoto',
  'e37e0377-9ef7-4a1a-91c0-809270fd3bd5.jpg': 'tromso',
  '98ea1033-ab19-4444-94d8-bc0e9ebab973.jpg': 'vancouver',
  '9e6a9db3-f9f2-4f7e-be4b-90ca48398860.jpg': 'copenhagen',
  'f3fc7e0b-676e-4bb4-a187-6d171184a832.jpg': 'porto',
  'eb23a437-3fed-46d4-bbb7-af56e33b6c0d.jpg': 'taipei',
  '677b9edb-7c0a-4c1c-966c-bb3db0b89cbc.jpg': 'naples',
  'abd76d8d-91ed-4cd8-9a33-ae8ce1fe883e.jpg': 'reykjavik',
  'f382cb05-aeb5-49d3-9010-89f904cfdae5.jpg': 'seville',
  '39c1172d-ad29-4880-884e-9d0236008f15.jpg': 'florence',
  '121d7037-5cd9-4bb7-ae8b-abc71735b8d0.jpg': 'empty-mountain-dusk',
  '2d2d92a6-8681-4f1b-b002-0b0536b026bf.jpg': 'empty-alpenglow',
  '5bb8361b-5817-4d95-8124-94b5f077f98c.jpg': 'empty-autumn-forest',
  'af6dc539-03d6-43c8-bb92-04237714d996.jpg': 'empty-blossom-night',
};

mkdirSync(OUT, { recursive: true });

let missing = 0;
for (const [src, name] of Object.entries(MAP)) {
  const from = join(SOURCE_DIR, src);
  if (!existsSync(from)) {
    console.error(`missing source: ${from}`);
    missing++;
    continue;
  }
  const to = join(OUT, `${name}.jpg`);
  const info = await sharp(from)
    .resize(W, H, { fit: 'cover', position: 'attention' })
    .jpeg({ quality: 82, chromaSubsampling: '4:2:0', mozjpeg: true })
    .toFile(to);
  console.log(`${name}.jpg  ${(info.size / 1024).toFixed(0)} kB`);
}

if (missing > 0) process.exit(1);

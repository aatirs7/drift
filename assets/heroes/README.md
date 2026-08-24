# Hero photos

Processed by `npm run heroes` (see `scripts/import-heroes.mjs`) from the source
folder outside the repo. Only the processed output is committed: portrait,
1170x1400, metadata stripped.

| File | Used by |
| --- | --- |
| `kyoto.jpg` | Kyoto, Japan |
| `tromso.jpg` | Tromso, Norway |
| `vancouver.jpg` | Vancouver, Canada |
| `copenhagen.jpg` | Copenhagen, Denmark |
| `porto.jpg` | Porto, Portugal |
| `taipei.jpg` | Taipei, Taiwan |
| `naples.jpg` | Naples, Italy |
| `reykjavik.jpg` | Reykjavik, Iceland |
| `seville.jpg` | Seville, Spain |
| `florence.jpg` | Florence, Italy |
| `empty-mountain-dusk.jpg` | Empty state rotation (Image 1) |
| `empty-alpenglow.jpg` | Empty state rotation |
| `empty-autumn-forest.jpg` | Empty state rotation (Image 2) |
| `empty-blossom-night.jpg` | Empty state rotation (Image 3) |

To reassign a photo, edit `MAP` in `scripts/import-heroes.mjs` and rerun. The
app imports by destination filename only, so nothing else changes.

Requirements for a replacement:

- Portrait, at least 1170 wide.
- Dark leaning and low contrast. The wordmark and the header pill sit over the
  upper third, and the title block sits over the lower half.
- The bottom quarter should already be close to black. The app fades the photo
  into `#0A0A0B` with an eased gradient, and a bright bottom edge makes that
  fade work harder than it should.

In Phase 2 these are replaced by one fetched photo per destination, cached on
the trip row, with a user override.

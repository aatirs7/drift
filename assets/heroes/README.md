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

## The committed set does not meet the minimum below

Every file here is an upscale. The sources in the import folder are 825x1024
and `scripts/import-heroes.mjs` resizes them up to 1170x1400, so the committed
photos carry no more detail than an 825 wide original and the "at least 1170
wide" requirement below has never actually been met.

It does not show in any surface that ships today. A 402pt hero on a 3x phone
needs about 1206 physical pixels and the upscale is close enough at that size,
which is why it went unnoticed. It would show on an iPad or on web, neither of
which exists yet.

Left as is deliberately: regenerating fourteen photos to fix something invisible
in every shipped context is not worth it today. Fix it when a larger surface
arrives, and source replacements at 1290x1600 or above so the resize is a
downscale.

Requirements for a replacement:

- Portrait, at least 1170 wide. Source it larger and downscale. See the note
  above: the current set does not meet this.
- Dark leaning and low contrast. The wordmark and the header pill sit over the
  upper third, and the title block sits over the lower half.
- The bottom quarter should already be close to black. The app fades the photo
  into `#0A0A0B` with an eased gradient, and a bright bottom edge makes that
  fade work harder than it should.

In Phase 2 these are replaced by one fetched photo per destination, cached on
the trip row, with a user override.

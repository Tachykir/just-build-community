# Background images

Powers the "Image" background mode (Options → Background → Mode →
Image). See `--bg-image-layer` in `public/css/style.css` for the CSS
side of this.

## Current status

Each of these 14 themes has its own matching artwork, wired up in
`public/css/style.css` (search for "Per-theme background images"):

| Theme (data-theme value) | Desktop / landscape | Phone / portrait |
|---------------------------|---------------------|------------------|
| bloodweb                  | `bloodweb.jpg`      | `bloodweb_mobile.jpg` |
| matrixcore                | `matrixcore.jpg`    | `matrixcore_mobile.jpg` |
| neonsakura                | `neonsakura.jpg`    | `neonsakura_mobile.jpg` |
| bloodknight               | `bloodknight.jpg`   | `bloodknight_mobile.jpg` |
| arcanecosmos              | `arcanecosmos.jpg`  | `arcanecosmos_mobile.jpg` |
| ancientwilds              | `ancientwilds.jpg`  | `ancientwilds_mobile.jpg` |
| interstellar              | `Interstellar.jpg`  | `interstellar_mobile.jpg` |
| cyberglitch               | `cyberglitch.jpg`   | `cyberglitch_mobile.jpg` |
| blazingembers             | `blazingembers.jpg` | `blazingembers_mobile.jpg` |
| etchedrunes               | `etchedrunes.jpg`   | `etchedrunes_mobile.jpg` |
| stormcaller               | `stormcaller.jpg`   | `stormcaller_mobile.jpg` |
| midashoard                | `midashoard.jpg`    | `midashoard_mobile.jpg` |
| holofoil                  | `holofoil.jpg`      | `holofoil_mobile.jpg` |
| glacialshatter            | `glacialshatter.jpg` | `glacialshatter_mobile.jpg` |

The portrait files are used on screens up to 760px wide, and on
portrait screens up to 1200px wide (phones, tablets held upright).

**Still missing art:** `dark` (the default theme), `aurora` and
`light`. Picking "Image" mode on them keeps showing that theme's normal
color/gradient until art is added.

## Adding a new one (or replacing an existing one)

1. Save the image as `<theme-value>.jpg` in this folder - the exact
   `data-theme` value from `modal-options.html` (e.g. `interstellar.jpg`,
   `aurora.jpg`).
2. Add a matching rule in `public/css/style.css`, right after the other
   `html[data-theme="..."][data-bgmode="image"] body{...}` rules:
   ```css
   html[data-theme="interstellar"][data-bgmode="image"] body{
     --bg-image-layer: url('/images/backgrounds/interstellar.jpg');
   }
   ```
3. Optional portrait version: save `<theme-value>_mobile.jpg` and add the
   same rule inside the `@media (max-width: 760px), (orientation: portrait)
   and (max-width: 1200px)` block right below the desktop rules.

That's it - no other code changes needed.

## Notes

- Recommended: a wide (1600px+) landscape image, JPEG at ~85-90%
  quality (the current ones are ~1672×941, 225-515KB each - a good
  size/quality balance for a full-page cover background). Shown with
  `background-size: cover` (fills the screen, cropping edges as
  needed) and `background-attachment: fixed` (doesn't scroll with the
  page).
- Until a file actually exists at the referenced path, that theme's
  "Image" mode safely shows nothing extra - the existing solid-color/
  gradient background still renders underneath, so nothing breaks.
- The "Background Blur" slider (Options -> Background, only visible in
  Image mode) applies to whichever theme's image is currently active
  it's generic across all of them, not tied to any one theme. See
  `--bg-blur` / `body::before` in `public/css/style.css` and
  `applyBgBlur` in `public/js/01-ui-core.js`.

## Canvas packs (no artwork)

Abyssal Tide, Solar Eclipse, Phantom Veil, Clockwork and Toxic Hazard
have no `<key>.jpg`: their Image-mode background is drawn live by
`public/js/31-pack-scenes.js`. Only the 440 px crops in `spin/` exist
(spin cards, Options pack tiles, Shop rows); they are frames rendered
from that same canvas.

## The 2026-09-24 packs (no artwork)

Source Code, Ink and Brush, Iron Sentinel, Aurora Borealis and Lantern
Festival are canvas packs too (`public/js/33-pack-scenes-2026.js`, run by
the same runner). Opening Night, Origami, Sugar Rush, Vinyl Lounge,
Chalkboard, Blueprint and Dune paint their Image-mode background in CSS
(gradients on the `body::before` photo layer, "THE 2026-09-24 PACKS" in
`style.css`). All twelve only have their 440 px `spin/` crop: a frame of
the canvas or CSS background, except Vinyl Lounge and Chalkboard, which
use the card art from the preview.

## The Celestial packs (2026-09-26, no artwork)

Seraphim, Zodiac, Event Horizon and Tsukuyomi (Celestial tier, above Mythic) are
canvas packs (`public/js/38-pack-scenes-celestial.js`, same runner). Their
440 px `spin/` crops are frames of those scenes, rendered from
`Handoff/previews/celestial-packs-preview.html`.

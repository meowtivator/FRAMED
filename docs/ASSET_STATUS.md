# Asset Status

Runtime assets are replace-by-filename: keep the listed pixel dimensions and anchors, overwrite the file, and make no code change.

| Runtime file | Size | Status | Source / note |
| --- | ---: | --- | --- |
| `lab/lab-alarm.webp` | 1280 × 720 | supplied, normalized | `ChatGPT Image … 12_10_19.png` |
| `lab/lab-stable.webp` | 1280 × 720 | supplied, masked | cyan stable base plus the retake's matching scientist region |
| `lab/lab-antidote-taken.webp` | 1280 × 720 | supplied, masked | identical stable state with only the empty antidote-holder region replaced |
| `lab/lab-retake.webp` | 1280 × 720 | supplied, normalized | `ChatGPT Image … 12_29_57.png`; monitor enabled and context-wide setup |
| `lab/player-idle.png` | 96 × 128 | integrated | transparent responder, bottom-center anchor |
| `lab/player-action.png` | 96 × 128 | integrated | same anchor, visible switch-operation pose |
| `lab/player-carry.png` | 96 × 128 | integrated | same anchor, visible antidote canister |
| `lab/foreground.png` | 1280 × 720 | placeholder | transparent edge vignette/layer |
| `lab/cctv-noise.png` | 256 × 256 | placeholder | deterministic scanline/noise texture, no text |
| `lab/news-frame.png` | 1280 × 720 | placeholder | transparent broadcast frame, no text |

The unused `…12_24_16.png` remains an untouched source variant showing the CCTV beam. Readable UI text is always HTML or Phaser text; no texture contains baked-in words.

## Replacement checklist

- Keep room camera, geometry, object positions, and 16:9 framing identical.
- Change state assets with local masks only; antidote pickup must not reset reactor or door lighting.
- Keep player canvas size and bottom-center anchor consistent between poses.
- Preserve alpha in player and foreground PNG files.
- Keep UI textures free of readable text, logos, and third-party artwork.
- Run `npm run test` to verify file presence/dimensions, then inspect `/?debug=1`.

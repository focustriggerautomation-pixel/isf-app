# Branding

The app uses the event website's colours (ISF Startup Jathara 2026 — Startup
Jathara @ Dandakaranya) on light work-app surfaces, Inter for the interface and
the website's Libre Baskerville for the event name, and the website's artwork.

| File                                                                     | Source                                                                        | Used for                                  |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------- | ----------------------------------------- |
| `isf-logo.png`                                                           | website `public/logos/isf-logo.webp` (converted)                              | sign-in hero, error screen, partner strip |
| `giet-logo.png`                                                          | website `public/logos/giet-logo.png`                                          | partner strip (host institution)          |
| `incubatex-logo.png`                                                     | website `public/logos/incubatex-logo.png`                                     | partner strip                             |
| `../icon.png`, `../adaptive-icon.png`, `../splash.png`, `../favicon.png` | rendered from `isf-logo.png` on white (the official ISF logo is the app icon) | app icon and splash                       |

Logos sit on a white tile (`colors.logoTile`) because their artwork assumes a
white background. Replace any file with an updated official version under the
same name; keep the icon at 1024×1024. The wide logo must sit wholly inside the circle
Android crops it to: the adaptive icon's logo is about 490 px wide on the 1024
canvas (inside the 66 dp safe circle), and the splash image's about 540 px
(Android 12+ shows the splash icon in a circle two thirds of its size). A
higher-resolution `isf-logo.png` gives sharper icons. Colours live in `src/theme/colors.ts` (`palette`); the
splash and adaptive-icon backgrounds in `app.config.ts`.

# Design: Orynthia Finance

Status: 23.12.2026. Tokens live in `frontend/src/index.css` (light on `:root`, dark under
`prefers-color-scheme` and `[data-theme="dark"]`). The app belongs to the Orynthia family
together with the planned Orynthia Everyday; both share rules, each has its own palette.

## Palette

Six petrol tones carry the whole interface:

| Colour | Light role | Dark role |
|---|---|---|
| `#081a23` | text | background |
| `#0e4d55` | link text, accent icons, hover of the primary | brand gradient |
| `#147b78` | primary (buttons, active states, chart 1) | brand gradient |
| `#5fa69b` | – | primary, link text, chart 1 |
| `#b8cec6` | icon glyphs | accent icons, chart 6 |
| `#f0f0ea` | background | text |

Status colours (positive, negative, warning, info) and charts 2 to 8 are muted complements
(copper, slate blue, ochre, rose, brown, grey) so that categories stay distinguishable. No violet.

## Look

Oriented on Apple's Human Interface Guidelines
([Materials](https://developer.apple.com/design/human-interface-guidelines/materials)) and the
measurements of [Puppertino](https://puppertino.com) (MIT, values re-implemented in Tailwind, no
dependency):

- Content sits on solid surfaces: white cards (`rounded-3xl`, hairline `shadow-card`) on the
  off-white background; in dark mode cards are a lighter petrol with a hairline.
- Liquid Glass only for navigation chrome. `glass` (sidebar, menus, popovers, toasts) and
  `glass-control` (tab bar, toolbar capsule) combine blur 30 px, saturation 180 % and the glass
  edge: a 0.5 px keyline outside and a 1 px specular rim inside. Both fall back to an opaque
  surface without `backdrop-filter` or with `prefers-reduced-transparency`.
- Desktop: floating glass sidebar (240 px, radius 18 px), 36 px rows at 15 px, accent-tinted
  icons, quiet selection capsule, account in the footer; toolbar capsule top right.
- Phone: no top bar; a glass toolbar capsule and a 34 px large title. Floating tab bar capsule
  (62 px, max 360 px) with a selection pill. "Mehr" is an inset grouped list (52 px rows,
  30 px icon tiles, radius 24 px) with a profile card on top.
- System font stack (SF Pro on Apple devices); large titles 34/41 px bold with slightly positive
  tracking, smaller headings tighten.
- Capsule buttons with a light inner highlight; secondary buttons are tinted fills. Segmented
  controls (`segmented` / `segment` utilities) are capsules with the selected segment in the
  primary. Switches use iOS 26 proportions (64 × 28 px).
- Dialogs are bottom sheets on phones and centred sheets from `sm` up (radius 26 px).
- The "Frei verfügbar" hero uses the gradient `#0e4d55` to `#147b78` with white text
  (9.50 to 5.08:1).

## Logo

"Rest": three quarters of a disc are spent, the coin in the free quarter is what remains (the
"Frei verfügbar" idea). Disc `#f0f0ea` (8.30:1) and coin `#5fa69b` (3.35:1) on `#0e4d55`, the same in
light and dark mode.

- Master: `frontend/public/favicon.svg` on a 512 grid, corner radius 116. `components/app-icon.tsx`
  repeats the drawing for the sidebar and the sign-in page; change both together.
- The PNG icons in `frontend/public/` are rendered from the master: `pwa-*` with rounded corners and
  transparency, `pwa-maskable-*` and `apple-touch-icon` full-bleed, because the system cuts the shape.
  The mark stays inside the maskable safe zone (a circle of 80 % of the width).

## Rules

- One primary colour. `--accent` is only used for small hint icons.
- No violet or lavender anywhere (accent, charts, gradients).
- Status is never colour alone: amounts carry a sign, states carry text or an icon.
- Contrast is calculated (WCAG 2.x relative luminance), not estimated.
- `#147b78` as text on `#f0f0ea` is 4.44:1, so text uses `--link` (`#0e4d55`) instead of
  `--primary`.

## Contrast

| Pair | Light | Dark | Target |
|---|---|---|---|
| `--text` on `--background` | 15.53 | 15.53 | ≥ 7 |
| `--text` on `--surface` | 17.76 | 13.70 | ≥ 7 |
| `--text-muted` on `--background` | 6.11 | 9.00 | ≥ 4.5 |
| `--text-muted` on `--surface-muted` | 5.84 | 6.73 | ≥ 4.5 |
| `--link` on `--background` | 8.30 | 6.27 | ≥ 4.5 |
| `--link` on `--surface-muted` | 7.93 | 4.69 | ≥ 4.5 |
| `--on-primary` on `--primary` | 5.08 | 6.27 | ≥ 4.5 |
| `--positive` on `--surface` | 5.27 | 6.98 | ≥ 4.5 |
| `--negative` on `--surface` | 5.91 | 5.73 | ≥ 4.5 |
| `--warning` on `--surface` | 5.93 | 8.12 | ≥ 4.5 |
| `--info` on `--surface` | 6.72 | 6.67 | ≥ 4.5 |
| `--accent` (icons) on `--surface` | 9.50 | 9.46 | ≥ 3 |

Chart colours (`--chart-1` to `--chart-8`: petrol, copper, slate blue, ochre, rose, deep petrol or mint,
brown, grey) reach at least 3.96:1 (light) and 5.53:1 (dark) against `--surface`, above
the 3:1 needed for graphical objects. Categories store the token name, so changing a
value never needs a data migration.

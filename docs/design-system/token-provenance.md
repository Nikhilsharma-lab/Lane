# Where Lane's colours, sizes and spacing come from

Decided by Nikhil on 2026-12-14 (#617 and #618, spec #631; colours built in #633, sizes and spacing in #634). It
replaces the 2026-11-02 palette recorded in [lane-tokens.md](lane-tokens.md) and the sizes and spacing steps before it. This is the one place that names the source of Lane's values. Code, comments and
token names never do.

## The token library

The library is the folder `Linear-1.32.9-tokens`: Nikhil's export of Linear's tokens (desktop 1.32.9 and its hosted
client, captured 2026-12-13). It sits beside the Lane checkout, at `/Users/nikhilsharma/Documents/Work/Linear-1.32.9-tokens`
next to `/Users/nikhilsharma/Documents/Work/Lane`, outside git. Nothing in it is committed to Lane, and nothing in Lane
reads it at build time.

A record below is written `surface.key`, for example `sidebar.bgBase`. It is the key's value in the library's Light or
Dark theme (`themes/light.json`, `themes/dark.json`) at 2x density, on the base, sidebar, elevated or menu surface.
Each record shows the library's Display P3 value, its LCH input and its RGB output, in that order.

## The rules

- **Display P3, written in `oklch`.** Each Lane colour is the library's own Display P3 value converted to `oklch`.
  `src/styles/theme.css` holds no hex, no `rgb()` and no LCH, and has no RGB fallbacks. On an sRGB monitor the browser
  clips the few richest colours. `pnpm design:check` checks every value below against its Display P3 record.
- **Derived colours** (orchid, the re-hued warning and selection wash, the peach steps) are fitted to P3 by lowering
  chroma at the same lightness and hue.
- **Surfaces and text** come from the neutral ramp: the frame and sidebar are `sidebar.bgBase`, the card
  `base.bgBase`, menus `menu.bgBase`, dialogs `elevated.bgBase`.
- **Primary buttons and chosen controls are ink.** Near black on light pages, near white on dark (`--primary`,
  `--sidebar-primary`, `--lane-accent-ink`). Switches, checkboxes, radios and the info alert's icon match the buttons.
- **Peach `#ffe0c2` = `oklch(0.925 0.052 66.2)` is the brand ink.** It is the dark-mode link and focus colour. Light
  pages use the deep step `oklch(0.5 0.12 66.2)` (`#905200`) for links and focus. The selected-row wash and the brand
  gradient are re-hued to 66.2.
- **Status colours and tones.** Light pages take the library's deeper Bg step, dark pages its Text step. Warning is
  yellow at hue 97. Orchid isn't in the library: it is derived at hue 338.7, halfway between purple and red.
- Colours written as `color-mix()` of a name below (the soft washes, the focus outline, the overlay backdrop) follow
  that name and have no record of their own. Shadows and the button edge are Lane's own materials, not palette colours.

## Contrast

Measured in P3, every light-mode pair passes WCAG AA. In dark mode, destructive is the one known pair below AA:
4.08:1 as text on the card and 4.00:1 for the text on its fill. `pnpm design:check` prints it as a contrast warning,
never a failure.

## Every colour, light and dark

#617's resolution table is split into four parts, in its order, word for word, with the three tweakcn slots Lane
doesn't paint. `scripts/design-system/lane-theme.test.mjs` reads every part and checks that the theme paints exactly
these values.

| Part                                                                                                              | Holds                                                                                                       |
| ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| [tweakcn's colour slots](token-provenance/colours-tweakcn-slots.md)                                               | The top half of `theme.css`: surfaces, text, destructive, inputs, charts and the sidebar                    |
| [Lane's surfaces, lines and status colours](token-provenance/colours-surfaces-lines-and-status.md)                | Lane additions: text, surface and line levels, washes, dialogs, status colours and the error field          |
| [Project, avatar and label colours, and the neutral ramp](token-provenance/colours-project-avatar-and-neutral.md) | Lane additions: Project dots, avatar tones, the label colour and Arc's neutral ramp                         |
| [Arc's tones, the button and control ink, and peach](token-provenance/colours-tones-and-ink.md)                   | Arc's seven tones, the button plate and its hover, chosen controls, links and focus, and the brand gradient |

## Sizes and spacing

#618's tables are in [Size and spacing records](token-provenance/sizes-and-spacing.md): Compact sizes (the
library's 28px control family) with their touch sizes in the one device rule, the sizes that stay, and Tight
spacing with the derivation of its scale. A size record is the library's `tokens.csv` row of that name.

- **Spacing names stay, and the number is a position, not a size.** After Tight, `--space-4` is 14px and `--space-8`
  is 24px. `--space-1` stays 4px, a unit.
- **`--space-20` and `--space-24` are retired.** Lane's spacing names run from `--space-1` to `--space-16`.
- **The sidebar stays 256px.** The library's 244px is rejected (A112).

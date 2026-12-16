# The theme file: Lane's one source of look

Decided 2026-10-22 (spec [#87](https://github.com/Nikhilsharma-lab/Lane/issues/87), built in #91). Every colour, font, corner, shadow, size and motion value Lane paints is written in one file: `src/styles/theme.css`. Nothing else holds a visual value. This replaces the 2026-10-13 Supabase token setup (`supabase-tokens.css` and `lane-arc-theme.css`), which is deleted.

## Lane's colours (2026-12-14)

Every colour in both halves of the theme comes from Nikhil's token library (#617, spec #631, built in #633): each is
the library's own Display P3 value written in `oklch`, with no hex, `rgb()` or LCH and no RGB fallbacks. Primary
buttons and chosen controls are near black on light pages and near white on dark; peach is the brand ink (links and
focus take its deep step on light pages). [token-provenance.md](token-provenance.md) lists every colour with its
library record, and `lane-theme.test.mjs` checks that the theme paints exactly that table. The tweakcn half came in
the documented way: the new export is [references/lane/theme-export.css](references/lane/theme-export.css), pasted
with `pnpm theme:paste`. This replaces the 2026-11-02 palette ([lane-tokens.md](lane-tokens.md)); fonts, corners,
shadows and motion are unchanged, and the one-file contract still applies.

## Lane's sizes and spacing (2026-12-15)

Sizes are Compact and spacing is Tight, from the same library (#618, spec #631, built in #634).
[token-provenance/sizes-and-spacing.md](token-provenance/sizes-and-spacing.md) lists every value with its library
record and shows how the spacing scale was derived; `lane-theme.test.mjs` checks that the theme sets exactly those
values, on a desktop and in the device rule.

- **Compact sizes:** controls 24 / 28 / 32px, button padding 8 / 10 / 12px, textarea padding 6px 12px, sidebar rows
  28px, the page strip 44px, table head 36px, menu rows 30px, menu padding 6px, menu item padding 0 18px 0 14px,
  toolbar icons 28px, checkbox 14px.
- **Touch sizes** sit in the one device rule: controls 28 / 32 / 36px, sidebar and menu rows 36px, icon buttons
  (`--lane-toolbar-icon-size`) 32px, and the 44px tap target (`--lane-touch-target`, `0px` with a mouse) every touch
  control keeps around what it shows, through an invisible extension; rows in a list sit that far apart, so neighbours
  share the gap (Nikhil, 2026-12-15).
- **Tight spacing:** `--space-1` stays 4px (a unit Lane multiplies); `-2` 6, `-3` 10, `-4` 14, `-5` 18, `-6` 20,
  `-8` 24, `-10` 32, `-12` 40, `-16` 56px. **The names stay, and the number is a position, not a size:** `--space-4`
  is 14px, not 16. `--space-20` and `--space-24` are retired; `pnpm design:check` fails if either is declared or read
  anywhere in `src/`, Arc's foundation included.
- **Unchanged:** the sidebar's 256px width, icon sizes, the 24–44px inner sizes, Request rows at 44px, badges, the
  popover width, type sizes and weights, and corners.

## The files

| File                          | What it is                                                                                                             | Who edits it                                                                     |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `src/styles/theme.css`        | The theme. Top half: tweakcn's export. Bottom half: **Lane additions**.                                                | Top half: re-paste only. Bottom half: Lane token edits.                          |
| `src/styles/theme-bridge.css` | Plumbing only. Points the names Arc and Lane's screens already use at the theme's names. Holds no values.              | Only when a new Arc component or screen needs a name the theme doesn't have yet. |
| `src/app/globals.css`         | Loads the theme, Arc's foundation (in a lower layer, so Arc's defaults can never paint over the theme) and the bridge. | Rarely.                                                                          |
| `src/lib/fonts.ts`            | Loads Geist and Geist Mono so the font names in the theme work.                                                        | Only when the font changes (see below).                                          |

## The two halves of `theme.css`

**Top half: tweakcn's export.** Everything above the `/* Lane additions` comment is exactly what tweakcn's Code panel gives you (Tailwind v4, oklch): the Tailwind import, the light `:root` and dark `.dark` colours, fonts, corner radius, shadows, the `@theme inline` block and the base layer. Never edit it by hand. A re-paste replaces it entirely.

**Bottom half: Lane additions (`--lane-*`).** Everything below that comment is Lane's own: what tweakcn has no slot for. Each group has a one-line comment saying why it is there:

- Extra text, surface and line levels, and the see-through washes derived from them (tweakcn drops transparency).
- The ink chosen controls share with the primary button, and the peach brand ink for links, focus and the selected-row wash (tweakcn's `--accent` is a grey hover).
- Focus ring geometry (2px outline, 2px away).
- Success, warning and info colours, so changing the brand colour never moves them.
- Project, avatar and label colours: fixed hues.
- Arc's neutral ramp and brand gradient.
- Raised and floating (menu) shadows and the button edge, which tweakcn's shadow model can't make.
- Exact corner steps, written as ratios of tweakcn's `--radius`, so tweakcn's corner slider still moves every corner in proportion.
- Type sizes and weights, spacing steps (Tight, `--lane-space-1` to `-16`), component sizes (Compact: buttons, rows, header, icons, badges) and motion.
- Arc's seven tones (`--lane-tone-teal`, `-sky`, `-orchid`, `-violet`, `-rose`, `-amber`, `-green`), read by Arc's Pro screens, with #617's light and dark values, and the field text size `--lane-text-field` (14px) with its floor `--lane-text-field-floor` (0). The bridge renames them to Arc's `--tone-*`, `--text-field` and `--text-field-floor` (#600).

**The one device rule (#600, 2026-12-15).** Lane additions hold exactly one media rule, `@media (max-width: 640px), (pointer: coarse)`, for values that change with the device. Phones and touch screens alike match it: touch tablets zoom into small fields too, so Lane keeps the wider test rather than upstream Arc's 640px alone. It sets `--lane-text-field` and `--lane-text-field-floor` to 16px, so every Arc field (Input, Textarea, PasswordField, SearchField, the comment composer and Settings Command) types at 16px there and iOS never zooms the page on focus; on a desktop with a mouse they stay at 14px. It also holds the touch sizes (#618, #634): controls 28 / 32 / 36px, sidebar and menu rows 36px and icon buttons 32px, and the 44px tap target (`--lane-touch-target`). When a value must change with the device, add it to this rule. No other `@media` may appear anywhere in `theme.css`, in either half; `pnpm design:check` fails on a second one, on a different query and on this one placed in the tweakcn half. Page stylesheets don't restate the 16px field size: they read the field names.

**Three tweakcn names Lane does not paint with.** The bridge points `--accent` and `--accent-foreground` at the `--accent-ink` additions (Arc's `--accent` is the control ink; tweakcn's is a grey hover read only by its preview) and `--border` at the `--hairline` addition. Their tweakcn values stay in the paste, recorded in the provenance doc's own table.

Additions never reuse a name tweakcn exports (its `@theme inline` keys included), so a re-paste can't clash with them; `pnpm design:check` fails if one does. Anything that differs between light and dark has a value in both `:root` and `.dark`.

## Before the first real re-paste

The tweakcn half in the file today was **hand-written in tweakcn's export format** with Lane's current values (decision #84). It isn't saved in tweakcn yet. Do this once:

1. Run `pnpm theme:copy`. It copies Lane's current tweakcn half to your clipboard.
2. In tweakcn, open the editor, choose **Import**, paste, and import.
3. tweakcn's import loses shadow offsets and letter spacing, so check those two: shadow `0px 1px 2px 0px` at opacity 0.1, letter spacing `0em`. Fonts are Geist and Geist Mono.
4. **Save the theme in your tweakcn account** as "Lane". From then on, design in that saved theme.

## Trying a new look (one command)

Keep `pnpm dev` running and Lane open in the browser.

1. In tweakcn, change anything: colours, corners, shadows, or pick a whole preset.
2. Open **Code**, choose **Tailwind v4** and **oklch**, and click **Copy**.
3. Run `pnpm theme:paste`.

The browser updates on its own within a second, in light and dark (switch in Profile). The command replaces only the top half of `theme.css` and keeps the Lane additions, refreshes the tab colour and app icon, and runs the design check. Hard-to-read text colours are listed as warnings; they never block you.

- **Try another option:** copy a different theme in tweakcn and run `pnpm theme:paste` again. Repeat as often as you like.
- **Keep several options side by side:** save each one in tweakcn under its own name (for example "Lane – grey frame", "Lane – warm"). To switch, open it, Copy, `pnpm theme:paste`. You can also keep exports as files and paste one with `pnpm theme:paste path/to/option.css`.
- **Go back:** `pnpm theme:reset` returns the theme to the last committed version.
- **Keep one:** ask an engineer (or Claude) to commit it. Visible changes still go through the parity check: re-record with `LANE_E2E_ALLOW_REMOTE=1 pnpm theme-parity:record` and review the listed differences.
- **After any token or bridge change:** re-run the screenshot specs (`git grep -l toHaveScreenshot e2e`) whose controls use the changed names, and re-record the baselines the change meant to move. CI runs no browser tests and the baselines are Mac-only, so nothing else catches a stale one (#574: #544's accent radios).

What tweakcn controls: page, sidebar, card and pop-up colours, text colours, the button plate and focus ring, borders' fallback, fonts, the corner slider and the resting shadow. What it doesn't control (kept in Lane additions): success/warning/Project/avatar colours, see-through hover and line colours, menu shadows, sizes and motion. Those change only by editing the bottom half.

If you change the font in tweakcn, an engineer also needs to load the new font in `src/lib/fonts.ts`; otherwise the browser falls back to a plain font.

## tweakcn quirks to remember

- **Keep the theme saved in tweakcn.** Importing an exported file back into tweakcn loses the shadow offsets and the letter-spacing. The saved theme in tweakcn is the real source; the CSS is a copy.
- **Transparency is dropped** in every export format except rgb. That is why Lane's see-through lines and washes live in Lane additions.
- **One radius, four corners.** tweakcn only exports small to extra-large corners (`--radius-sm` to `--radius-xl`) from one `--radius`. Lane's exact corner steps are in additions as `--lane-corner-*`, ratios of `--radius`; the bridge points the `--radius-*` names Arc, Lane and Tailwind read at them.
- **tweakcn's preview won't match Lane exactly** for corner steps, menu shadows and slots Lane doesn't use (tweakcn's grey `--accent`, the charts it previews).
- Lane sets dark mode with the `.dark` class tweakcn expects; your light/dark/system choice in Profile keeps working.

## Rules for code (enforced by `pnpm design:check`)

- Product CSS and JSX write no visual literals: no colour, px/rem, ms or font values. They read theme or bridge names. Mechanical exceptions only: the 1px screen-reader pattern, zero values, media/container query thresholds, SVG geometry, measured layout, and Arc animation geometry. JavaScript motion durations, eases, stagger and blur are a checked numeric adapter of Lane tokens; they may not drift.
- The theme file has exactly one `@media` rule, the device rule in Lane additions (see above).
- Spacing names run from `--space-1` to `--space-16`. `--space-20` and `--space-24` are retired (#618): no file in `src/` declares or reads them.
- Only the theme file (and Arc's layered foundation) has dark-mode selectors (`.dark`, `[data-theme="dark"]`, `prefers-color-scheme: dark`). When a screen looks different in dark, give it a Lane additions token with a light and a dark value.
- The bridge holds only renames: no literals, calculations, colour mixing, keywords or dark-mode selectors. Every name it reads must be defined in `theme.css`.
- Non-binary opacity, stacking layers, text-relative dimensions and icon strokes read Lane tokens. Required variable references must resolve; component slots with explicit fallbacks and Radix-provided measurements are allowed.
- Every Arc foundation name must be defined by the theme or the bridge, so no Arc default can paint.
- Icons read `--icon-size` (roles xs to 2xl via `data-icon-size`); numeric icon sizes are rejected. Search inputs use Arc `SearchField`. Page CSS must not override shared control padding, corners or materials.
- `e2e/theme-parity.spec.ts` checks that pages paint the same resolved values as its recorded baseline, in light and dark; `lane-theme.test.mjs` checks the theme against [token-provenance.md](token-provenance.md), word for word: every colour, read back from its Display P3 record, and every size, touch size and spacing step.
- The theme writes no colour in hex, `rgb()` or LCH. Shadows and the button edge are materials, not palette colours, and keep their `hsl()` and `oklch()` black and white.

## Current verification boundaries

Contrast is measured as a Display P3 screen shows it (`token-contract-contrast.mjs`): tweakcn's text pairs, the avatar
initials, and the links, status words and Arc's tones as text on the card. Every light-mode pair passes WCAG AA.
Dark-mode destructive is the one known pair below AA, about 4.1:1 as text on the card and 4.0:1 for the text on its
fill; `pnpm design:check` prints both as warnings, never failures. Keyboard focus remains.

## Brand assets

`pnpm brand:assets` (`scripts/brand/brand-assets.mjs`) generates the favicon, app icons, web app manifest, browser tab colours (`src/app/theme-color.json`, read by the root layout and by `TabColour`, which switches the tab to Lane's resolved theme, the saved Profile choice) and Open Graph image from the theme file's light and dark `--background` / `--foreground` and Lane additions sizes, converted to hex because icon files are not CSS. `pnpm design:check` fails if a committed file differs from what the theme would produce. The mark is `LaneGlyph` in `src/components/brand/lane-glyph.tsx`, which `LaneMark` (`src/components/brand/lane-mark.tsx`) draws in the auth header, Privacy, Terms and the "Page not found" outside a workspace.

## History

2026-10-08 Geist preview and Linear review; 2026-10-09 Linear values in production; 2026-10-10 Lane-authored tokens (`lane-primitives.css`); 2026-10-13 Supabase Studio tokens (`supabase-tokens.css` mapped by `lane-arc-theme.css`, verification record in `supabase-controls-verification-2026-10-16.json`); 2026-10-22 one theme file. The older files are deleted; do not restore them.

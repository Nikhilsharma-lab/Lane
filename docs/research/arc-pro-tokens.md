# What Arc Pro's design system has that Lane's theme file doesn't

Research for [#593](https://github.com/Nikhilsharma-lab/Lane/issues/593) (map [#590](https://github.com/Nikhilsharma-lab/Lane/issues/590)), 2026-12-12. Throwaway branch; never merged. Nothing here changes `theme.css`.

Lane files are quoted at `main` `5c51896e`. Arc was read on 2026-12-12 through the Arc MCP (connection has Arc Pro) and Arc's public registry.

## Sources

| Short name | Source |
| --- | --- |
| **Arc upstream foundation** | `https://uiarc.dev/r/arc-foundation.json` → `registry/foundation.css`, SHA-256 `2adb68a9…6749` (fetched 2026-12-12) |
| **Arc upstream motion** | `https://uiarc.dev/r/arc-motion-tokens.json` → `registry/motion-tokens.ts`, SHA-256 `88206988…aec3` |
| **Arc design skill** | MCP `get_skill design` (`https://uiarc.dev/r/skills/arc/design.md`) |
| **Arc motion skill** | MCP `get_skill motion` |
| **Arc Pro skills** | MCP `get_skill arc-pro`, `get_skill design-system-generation` (Pro) |
| **Arc theming doc** | <https://uiarc.dev/docs/theming> |
| **Pro component sample** | MCP `get_component trial-banner` (Pro source, read for the tokens it uses) |
| **Lane installed foundation** | [`src/components/arc/foundation.css`](https://github.com/Nikhilsharma-lab/Lane/blob/5c51896e/src/components/arc/foundation.css) (recorded upstream SHA `73535d61…`, so an **older** upstream than today's) |
| **Lane theme** | [`src/styles/theme.css`](https://github.com/Nikhilsharma-lab/Lane/blob/5c51896e/src/styles/theme.css), [`src/styles/theme-bridge.css`](https://github.com/Nikhilsharma-lab/Lane/blob/5c51896e/src/styles/theme-bridge.css), [`src/components/arc/motion-tokens.ts`](https://github.com/Nikhilsharma-lab/Lane/blob/5c51896e/src/components/arc/motion-tokens.ts) |
| **Rules** | [ADR 0007](https://github.com/Nikhilsharma-lab/Lane/blob/5c51896e/docs/adr/0007-one-theme-file.md), [`docs/design-system/theme-file.md`](https://github.com/Nikhilsharma-lab/Lane/blob/5c51896e/docs/design-system/theme-file.md), `auditArcCoverage` in [`scripts/design-system/token-contract-theme.mjs`](https://github.com/Nikhilsharma-lab/Lane/blob/5c51896e/scripts/design-system/token-contract-theme.mjs#L124) |

## Short answer

1. **Arc Pro has no separate token set.** Pro components read the same free `foundation.css` names. The Trial banner, for example, reads only foundation roles: surfaces, text levels, borders, `--accent`, `--success`, `--warning`, `--danger`, `--radius-control`, `--radius-panel`, `--control-height-sm`, `--text-xs`, `--text-sm`, `--shadow-floating`, `--duration-*` and `--ease-*`. Only one Pro component's source was read; the Inbox triage, Support conversation and Help center screens were not checked name by name. What Pro adds is a **workflow**, `design-system-generation`, which outputs a brand theme as one CSS override file (details below). Pro components also hard-code local pixel literals (12px gaps, 18px line heights, `calc(var(--text-sm) - 1px)`) tuned to Arc's own scale.
2. **Arc's foundation has moved since Lane installed it.** Upstream now has a compact default scale (13/15px text, 32/40/44px controls, 14/20/24px radii), a `data-arc-density="comfortable"` switch back to the old scale, a seven-hue `--tone-*` palette that status colours derive from, `--info`, typed-text tokens `--text-field` / `--text-field-floor`, non-zero light and dark shadows, and a critically damped spring curve. Lane's installed copy predates all of this.
3. **Only 9 upstream foundation names are not defined by Lane's theme or bridge:** `--tone-teal`, `--tone-sky`, `--tone-orchid`, `--tone-violet`, `--tone-rose`, `--tone-amber`, `--tone-green`, `--text-field`, `--text-field-floor`. No Arc file installed in Lane today reads them. If Lane re-installs `arc-foundation`, `pnpm design:check` (`auditArcCoverage`) will fail on all nine until the theme or bridge defines them, which is the intended guard.
4. **Lane already defines everything else Arc reads**, usually with different values: Lane is denser (26/34/38px controls), has smaller corners (8px control), keeps Geist for body text, uses 450 and 600 weights Arc bans, gives menus the raised shadow instead of the floating one, and collapses some of Arc's levels (light text-secondary equals text-muted; border equals border-subtle).
5. **Lane's `theme.css` carries about 50 tweakcn/shadcn names Arc never reads** (`--card`, `--popover`, `--primary`, `--secondary`, `--muted`, `--sidebar-*`, `--chart-5`, the tweakcn shadow model and shadow scale, `--radius`, `--spacing`, `--font-serif`). They reach Arc only through `--lane-*` aliases and the bridge, which is the design ADR 0007 already records.

## Side-by-side: token groups

Arc column = today's upstream foundation (compact default). "Comfortable" = upstream's `data-arc-density="comfortable"` values, which equal Lane's older installed copy. Lane column = the value Lane paints after theme + bridge.

### Colour roles, light

| Role (Arc name) | Arc upstream light | Lane light (theme name) |
| --- | --- | --- |
| `--background` | `--neutral-0` oklch(100% 0 0) | oklch(0.985 0.002 247.839) (tweakcn `--background`, grey frame) |
| `--surface` | `--neutral-0` white | `#fff` (`--card` via `--lane-card`) |
| `--surface-raised` | `--neutral-0` white | `#fff` (`--popover`) |
| `--surface-muted` | `--neutral-2` oklch(97.8% 0 0) | oklch(0.967 0.003 264.542) (`--lane-surface-muted`) |
| `--foreground` | `--neutral-11` oklch(15% 0 0) | oklch(0.21 0.034 264.665) |
| `--text-secondary` | `--neutral-8` oklch(46% 0 0) | oklch(0.446 0.03 256.802) (`--muted-foreground`) |
| `--text-muted` | `--neutral-7` oklch(59% 0 0) | oklch(0.446 0.03 256.802) (`--lane-text-muted`, **same as secondary**) |
| `--border` | oklch(93.5% 0 0) | oklch(0.928 0.006 264.531) (`--lane-hairline`) |
| `--border-subtle` | oklch(96.5% 0 0) | `--lane-hairline` (**same as border**) |
| `--border-strong` | oklch(82% 0 0) | oklch(0.872 0.01 258.338) |
| `--accent` | neutral preset oklch(33% 0 0); 7 hue presets via `data-accent` | blue oklch(0.546 0.245 262.881) (`--lane-accent-ink`) |
| `--accent-strong` | oklch(24% 0 0) | oklch(0.488 0.243 264.376) |
| `--accent-subtle` | oklch(33% 0 0 / .1) | `color-mix(--ring 15%, transparent)` |
| `--accent-foreground` | `var(--background)` | `#fff` |
| `--success` | `--tone-green` oklch(50% .12 162) | oklch(0.596 0.145 163.225) |
| `--warning` | `--tone-amber` oklch(55% .12 68) | oklch(68.1% 0.162 75.834), plus `--lane-warning-ink` 47.3% for text |
| `--danger` | `--tone-rose` oklch(53% .18 10) | oklch(0.637 0.237 25.331) (`--destructive`) |
| `--info` | `--tone-sky` oklch(51% .11 240) | oklch(58.5% 0.233 277.117) (indigo) |
| `--control-on` / `-glyph` / `-track` | oklch(23% 0 0) / white / oklch(89.5% 0 0); tuned per accent preset | accent ink / white / `--lane-pressed-wash` |
| `--series-1..4` | derived from `--accent` with relative colour; hex fallbacks | tweakcn `--chart-1..4` (fixed) |
| `--focus-outline` | `color-mix(--accent-strong 72%)` | `color-mix(--ring 55%)` |
| Categorical `--tone-*` | teal 50% .095 182, sky 51% .11 240, orchid 52% .17 322, violet 51% .16 290, rose 53% .18 10, amber 55% .12 68, green 50% .12 162 | **not defined**; Lane has `--lane-project-*` (blue, green, violet, amber, coral, slate), `--lane-avatar-tone-*`, `--lane-label-purple` |

### Colour roles, dark

| Role | Arc upstream dark | Lane dark |
| --- | --- | --- |
| `--background` | oklch(19% 0 0) | `#090909` |
| `--surface` | oklch(21.5% 0 0) | `#111` |
| `--surface-raised` | oklch(24% 0 0) | `#111` (same as surface) |
| `--surface-muted` | oklch(26% 0 0) | `#181818` |
| `--foreground` | oklch(96% 0 0) | `#fff` |
| `--text-secondary` | oklch(77% 0 0) | `#858585` |
| `--text-muted` | oklch(64% 0 0) | `#858585` (**same as secondary**) |
| `--border` / `-subtle` / `-strong` | 29% / 25% / 40% | `#212121` / `#212121` / `#292929` |
| `--accent` | neutral oklch(80% 0 0); presets tuned to L 75–82 | oklch(0.546 0.245 262.881) (**same as light**); links use `--lane-accent-strong` oklch(0.707 0.165 254.624) |
| `--success` / `--warning` / `--danger` / `--info` | tone pastels: 79% .14 162 / 83% .12 78 / 71% .155 8 / 79% .095 236 | 0.765 .177 163 / 79.5% .184 86 / 0.637 .237 25.3 (same as light) / 58.5% .233 277 (same as light) |
| `--control-on` | oklch(93% 0 0), thumb inverts | accent ink |

Arc's Pro theming rule is "keep neutrals achromatic; if the brand insists on a tint, keep chroma under 0.01" (design-system-generation step 4). Lane's light neutrals are tinted to hue ~264 with chroma up to 0.034 (the approved 2026-11-02 Polar palette); its dark neutrals are achromatic hex.

### Text levels, borders, radii, shadows

| Group | Arc upstream | Lane |
| --- | --- | --- |
| Text levels | 3 distinct: foreground, secondary, muted | 3 names, 2 values in both themes |
| Lines | 3 distinct: border, subtle, strong | 3 names, 2 values; plus `--lane-border-overlay`, `--lane-input-border-hover`, see-through floating-surface overrides in the bridge |
| `--radius-control` / `-panel` / `-surface` | 14 / 20 / 24px (comfortable 18 / 26 / 34; theming doc still says 18 / 26 / 34) | 8 / 8 / 10.67px (`--lane-corner-md`, `-md`, `-lg` at `--radius` 0.5rem) |
| Extra corner steps | `--radius-pill` only | `--lane-corner-xs..4xl` (2.67 to 42.67px), `-item`, `-command-result`, three button radii, all ratios of tweakcn `--radius` |
| `--shadow-resting` | light `0 1px 2px /.035`; dark `/.18` | tweakcn `--shadow-xs` (`0 1px 2px hsl(0 0% 0% / .05)`), same in dark |
| `--shadow-raised` | light `0 6px 18px /.065, 0 1px 3px /.035`; dark `0 8px 22px /.22` | Tailwind md: `0 4px 6px -1px /.1, 0 2px 4px -2px /.1`, same in dark |
| `--shadow-floating` | light `0 20px 48px /.105, 0 3px 10px /.045`; dark `0 22px 55px /.34`; Arc rule: menus, popovers, dialogs, sheets use it | Tailwind lg `0 10px 15px -3px /.1 …`, same in dark; Lane points `--menu-shadow` and `--popover-shadow` at **raised**, not floating |
| Button edge and sheen | none in foundation | `--lane-button-*-shadow`, edge strength/colour, sheens (Lane component-token adaptation) |

### Type scale

| Token | Arc upstream (compact) | Arc comfortable | Lane |
| --- | --- | --- | --- |
| `--text-xs` | 12px | 12 | 12px, lh 16px |
| `--text-sm` | 13px | 14 | 14px, lh 20px |
| `--text-base` | 15px | 16 | 16px, lh 24px |
| `--text-lg` | 17px | 18 | 18px, lh 28px |
| `--text-xl` | 20px | 22 | 20px, lh 28px |
| `--text-2xl` | 22px | 28 | 22px |
| `--text-3xl` | 28px | 36 | 28px |
| `--text-4xl` | 34px | 52 | 34px |
| `--text-5xl` | 40px | 72 | 46px, lh 1 |
| `--text-field` / `--text-field-floor` | 14px / 0; both 16px under `max-width: 640px` | 14px | **not defined**; three Lane pages set 16px on phones themselves (`auth.module.css`, `profile-account.module.css`, `workspace-rows.module.css`) |
| Line-height tokens | `--leading-display` 1.1, `--leading-body` 1.4; no per-size line heights | | per-size `--lane-text-*--line-height`; body 1.43, display 1.33 |
| Tracking | display -0.03em, body -0.01em | | display -0.025em, body 0 |
| Fonts | display Geist, body Inter | | Geist for both, Geist Mono |
| Weights | 400 and 500 only ("never 600") | | 450, 500, 600 |

Lane's xl to 4xl already equal Arc's compact steps; Lane's sm, base and lg equal Arc's comfortable steps.

### Spacing, sizes

| Group | Arc upstream | Lane |
| --- | --- | --- |
| `--space-1..4` | 4, 8, 12, 16 | 4, 8, 12, 16 |
| `--space-5, 6, 8, 10, 12, 16, 20, 24` | 18, 20, 24, 32, 40, 48, 56, 64 (compact no longer N × 4; the design skill still says N × 4) | 20, 24, 32, 40, 48, 64, 80, 96 (N × tweakcn `--spacing`, equals Arc comfortable) |
| `--control-height-sm / md / lg` | 32 / 40 / 44px (comfortable 36 / 44 / 50); Pro density rule keeps 44px on coarse pointers | 26 / 34 / 38px (no coarse-pointer step) |
| Icons | skill: 16, 20, 24px, stroke 1.75 (not tokens) | `--lane-icon-size-xs..2xl` 12 to 24px, `--lane-icon-stroke` 1.75 |
| Component sizes | none | header 48px, sidebar row 32px, request row 44px, table head 40px, popover 288px, navigation 256px, badges, `--lane-size-inner-*`, z-index layers, opacity scale, prose width |

### Motion presets

| Token | Arc upstream | Lane |
| --- | --- | --- |
| `--duration-instant / fast / standard` | 100 / 150 / 200ms | 100 / 150 / 200ms (same) |
| `--duration-considered` | 360ms | 200ms (pointed at standard on purpose, #262) |
| `--duration-spring` | 440ms | 200ms |
| `--duration-exit` (CSS) | not defined | 150ms |
| `--ease-enter` / `--ease-standard` | (.16,1,.3,1) / (.22,1,.36,1) | same |
| `--ease-exit` | (.7,0,.84,0) | (.4,0,1,1) |
| `--ease-in-out` | (.65,0,.35,1) | (.4,0,.2,1) |
| `--ease-spring` | `linear(…)` critically damped spring, no overshoot | `cubic-bezier(.22,1,.36,1)` |
| JS `duration` | instant .1, fast .15, exit .14, standard .2, considered .36 | instant .1, fast .15, exit .15, standard .2; no considered |
| JS `spring` | responsive stiffness 520 / damping 44; gentle 340 / 34; snappy visualDuration .2; smooth .3; morph .3; all bounce 0 | responsive .15, gentle .2, snappy .15, smooth .2, morph .2 (visualDuration), all bounce 0 |
| `stagger`, `blur` | char .016, word .04, line .08, item .035; blur 2 / 4 / 8px | same |

Upstream has moved toward Lane: its base durations now match Lane's exactly and every spring has dropped its bounce. The remaining differences are the exit and in-out curves, the spring curve, and Lane's shorter considered, spring, smooth and morph steps.

**Arc's own docs disagree with its source.** The motion skill still lists the older values (smooth 0.4s, snappy 0.26s bounce 0.12, morph 0.42s bounce 0.16, durations .12 / .16 / .18 / .24 / .48s, spring 580ms), which are what Lane's installed foundation copy holds. The theming doc lists 18 / 26 / 34px radii (the comfortable values). The registry source is the newest and is what this comparison uses.

## What Arc defines that theme.css and theme-bridge.css don't

| Arc has | Lane today | Notes |
| --- | --- | --- |
| `--tone-*`, 7 categorical hues, light and dark | No such names; Project, avatar and label colours cover the same job | Not read by any installed Arc item; Pro screens installed later might read them |
| `--text-field`, `--text-field-floor`, and the `max-width: 640px` rule that raises typed text to 16px | Done page by page in three CSS modules | One token would replace three local fixes |
| `data-arc-density="comfortable"` switch | No effect in Lane: the foundation sits in a lower cascade layer, so unlayered theme and bridge values always win | Same for `data-accent` presets and Arc's `[data-theme="dark"]` block |
| Eight accent presets with per-accent control fills; accent-derived chart series | One pinned accent; tweakcn chart slots | Deliberate: one brand |
| Distinct text-muted and border-subtle values | Collapsed | Names exist, values match |
| Heavier dark-mode shadows; floating shadow for menus | Same shadows in both themes; menus use raised | Lane's 2026-10-08 "borders not shadows" decision is the background |
| A spring curve in CSS (`linear()`) | cubic-bezier stand-in | |
| Metallic treatment (`--metal-plate`, `--metal-edge`, `--metal-ink`) | None | Arc defines these locally on one element, not in the foundation |

## What theme.css defines that Arc doesn't read

- **tweakcn/shadcn slots:** `--card(-foreground)`, `--popover(-foreground)`, `--primary(-foreground)`, `--secondary(-foreground)`, `--muted(-foreground)`, tweakcn's grey `--accent(-foreground)`, `--destructive(-foreground)`, `--input`, `--ring`, `--chart-1..5`, eight `--sidebar-*` names, `--font-sans`, `--font-serif`, `--font-mono`, `--radius` and Tailwind's `--radius-sm..xl`, the shadow model (`--shadow-x/y/blur/spread/opacity/color`) and `--shadow-2xs..2xl`, `--tracking-normal`, `--spacing`, the `@theme inline` `--color-*` keys. No Arc file reads any of them; they reach Arc only through `--lane-*` aliases and the bridge.
- **Lane additions with no Arc counterpart:** z-index `--lane-layer-*`, the opacity scale, `--lane-prose-width`, `--lane-line-unit`, `--lane-character-width`, `--lane-icon-stroke`, stagger and blur in CSS, component sizes (header, rows, table head, popover and navigation widths, checkbox, badges, `--lane-size-inner-*`), corner steps beyond Arc's three, button radii, edges and sheens, `--lane-weight-semibold` (Arc bans 600), warning ink, link ink, input-error colours, nav hover and pressed washes, dialog surface, Project, avatar and label colours. Upstream Arc reads none of these. Lane's adapted Arc components and Lane's own product CSS read them through the bridge.

## Pro theming and brand generation

`design-system-generation` (Pro skill, MCP `get_skill design-system-generation`):

- **Inputs:** one brand colour, corner style (sharp, balanced, round), density (compact or comfortable), an optional display font.
- **Steps:** a new `:root[data-accent="brand"]` block for light (`--accent`, `--accent-strong` about 9 lightness lower, `--accent-subtle` at .12 alpha, `--accent-foreground`, `--control-on`, `--control-thumb-on`, `--control-glyph`) and a separately tuned `:root[data-theme="dark"][data-accent="brand"]` block (text accent at L 75 to 82, `--control-on` and `--control-fill` at L 55 to 65). It then checks four-series charts, keeps status colours unless one collides with the accent (then the status hue moves at least 30°, not the accent), keeps neutrals achromatic, and allows no gradients. Shape scales the three radii together: balanced 18 : 26 : 34, sharp about 8 : 12 : 16, round about 22 : 30 : 38. Compact density lowers `--control-height-md` to 40px on fine pointers only. `--focus-ring` stays transparent.
- **Contrast loop:** accent text on background and surface 4.5:1; accent-foreground on accent 4.5:1; accent icon or border 3:1; thumb and glyph on control-on 3:1; control-on against track 3:1; accent text on accent-subtle 4.5:1. Each pair is checked in both themes.
- **Verification page:** button (all variants), input with error, switch, checkbox, radio group, segmented control, tabs, every badge and alert tone, progress, four-series line chart, dialog, in light and dark.
- **Output:** "One CSS file with the light and dark accent blocks, shape and density overrides, the contrast tables, and how to enable it (`<html data-accent="brand">`)."

Other Pro items are components, not theming tools. The nearest is `gradient-mesh`, a mesh-gradient editor that exports CSS or PNG. It is a marketing backdrop, and the design skill keeps gradients out of product UI. Free Arc has no theme generator; the public theming doc covers overriding roles in `:root` and `:root[data-theme="dark"]` only.

**Fit with ADR 0007.** Dropped in as written, the workflow's output would be a second file of visual values plus a `data-accent` attribute. Both break the one-theme-file rule, and the bridge forbids values. It also tunes a theme on a library-default foundation, while Lane's values sit in tweakcn's half and in Lane additions.

## Options (none recommended; each keeps one theme file)

1. **Leave the theme as it is.** Lane defines every name its installed Arc items read; the nine missing names only matter once a newly installed item reads them, and `design:check` catches that.
2. **Define the nine names when an install needs them.** Add `--lane-tone-*` (light and dark) and `--lane-text-field` with its 640px phone value to Lane additions in `theme.css`, and add plain renames in the bridge (`--tone-teal: var(--lane-tone-teal)`, `--text-field: var(--lane-text-field)`). The 640px block would be a new media rule inside `theme.css`; theme-file.md doesn't cover media rules in the theme file, so the rule would need a line saying so. `--text-field` would also let the three page-level iOS-zoom fixes go.
3. **Bridge `--tone-*` to existing Project colours** instead of adding hues. Renames only, but the hues don't line up: Arc has teal, sky and orchid; Lane has blue, coral and slate.
4. **Use the Pro workflow as a checklist, not a file.** Run its contrast table and verification page against a brand change, and type the resulting values into `theme.css` (tweakcn half by re-paste, Lane additions by hand) without the `data-accent` block. The verification page would have to be a local throwaway route, because no new routes ship without approval.
5. **Refresh `arc-foundation` to today's upstream** before installing Pro screens, so the coverage check runs against the names those screens expect. This changes no painted value in Lane (the foundation is layered below), but it would trigger option 1 or 2 for the nine names, and Lane's three local foundation adaptations (`--text-muted` aliased to `--neutral-8`, the `--radius-control` value, shadows set to `none`) would need re-applying or retiring. `arc-source-hashes.json` would need the new upstream SHA.

Decisions these leave for Nikhil (map "Not yet specified: the theme after the token comparison"): whether any of Arc's levels Lane collapsed (text-muted, border-subtle, dark shadows, floating menu shadow) should come back as distinct values, and whether Lane wants Arc's compact type at 13/15px or keeps 14/16px.

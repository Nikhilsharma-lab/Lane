# Size and spacing records

Lane's control, row and layout sizes and its spacing steps (#618, spec #631, built in #634): Compact sizes and Tight
spacing, picked by Nikhil on 2026-12-14. #618's tables, word for word, in their order. Back to
[the index](../token-provenance.md).

A record below is the library's `tokens.csv` row of that name, with its value. Sizes and spacing are the same in the
library's Light and Dark themes, so each has one value. `scripts/design-system/lane-theme.test.mjs` reads every table
here and checks that the theme sets exactly these values.

## Sizes

Compact: the library's 28px control family.

| Lane name                   | Before   | Decided         | Library record                                                                            |
| --------------------------- | -------- | --------------- | ----------------------------------------------------------------------------------------- |
| `--lane-control-height-sm`  | 26px     | `24px`          | `component.button.small.height` 24px                                                      |
| `--lane-control-height-md`  | 34px     | `28px`          | `component.button.medium.height` 28px (buttons and fields)                                |
| `--lane-control-height-lg`  | 38px     | `32px`          | `component.button.normal.height` 32px                                                     |
| `--lane-button-padding-sm`  | 10px     | `8px`           | `component.button.small.paddingLeft` 8px                                                  |
| `--lane-button-padding-md`  | 12px     | `10px`          | `component.button.medium.paddingLeft` 10px                                                |
| `--lane-button-padding-lg`  | 16px     | `12px`          | `component.button.normal.paddingLeft` 12px                                                |
| `--lane-textarea-padding`   | 8px 12px | `6px 12px`      | `component.input.base.paddingBlock` 6px + `component.input.base.paddingInline` 12px       |
| `--lane-sidebar-row-height` | 32px     | `28px`          | `layout.sidebar.itemHeight` 28px                                                          |
| `--lane-header-height`      | 48px     | `44px`          | `layout.app.mainHeaderHeight` 43.5px, rounded to a whole pixel by Nikhil (the page strip) |
| `--lane-table-head-height`  | 40px     | `36px`          | `layout.app.listHeaderHeight` 36px                                                        |
| `--lane-menu-row-height`    | 28px     | `30px`          | `component.select.option.medium.height` 30px                                              |
| `--lane-menu-padding`       | 4px      | `6px`           | `layout.menu.listPadding` 6px                                                             |
| `--lane-menu-item-padding`  | 0 8px    | `0 18px 0 14px` | `layout.menu.itemPaddingLeft` 14px + `layout.menu.itemPaddingRight` 18px                  |
| `--lane-toolbar-icon-size`  | 30px     | `28px`          | `component.button.medium.circle.width` 28px                                               |
| `--lane-checkbox-size`      | 16px     | `14px`          | `component.checkbox.regular.width` 14px                                                   |

## Touch sizes

Phones and touch screens, in the one device rule `@media (max-width: 640px), (pointer: coarse)` (#600). #618 names
`(pointer: coarse)` for these; they share the rule with the 16px fields, so a phone-width window with a mouse gets
them too.

| Lane name                   | Touch  | Library record                                                                                       |
| --------------------------- | ------ | ---------------------------------------------------------------------------------------------------- |
| `--lane-control-height-sm`  | `28px` | `component.button.small.touch.height` 28px                                                           |
| `--lane-control-height-md`  | `32px` | `component.button.medium.touch.height` 32px                                                          |
| `--lane-control-height-lg`  | `36px` | `component.button.normal.touch.height` 36px                                                          |
| `--lane-sidebar-row-height` | `36px` | `layout.sidebar.pureTouchItemHeight` 36px                                                            |
| `--lane-toolbar-icon-size`  | `32px` | `component.button.medium.touch.circle.width` 32px (icon buttons)                                     |
| `--lane-menu-row-height`    | `36px` | `layout.sidebar.pureTouchItemHeight` 36px (as the sidebar's rows; the library has no touch menu row) |
| `--lane-touch-target`       | `44px` | `component.button.large.height` 44px: the tap target every touch control keeps (`0px` with a mouse)  |

Nikhil (2026-12-15, "whatever is best for touch"): on touch, controls look 28 / 32 / 36px, rows 36px and icon buttons
32px, and every tap target keeps a 44px hit area. The hit area is an invisible extension around the visible control,
read from `--touch-target` by the components' own CSS; rows stacked in a list sit `--touch-target` less their height
apart, so adjacent rows share the gap between them instead of overlapping. With a mouse `--touch-target` is `0px`, so
nothing extends and no gap opens.

## Unchanged sizes

These were already the library's values, or stay Lane's own by decision.

| Lane name                  | Value   | Library record                                                                                   |
| -------------------------- | ------- | ------------------------------------------------------------------------------------------------ |
| `--lane-navigation-width`  | `16rem` | Lane's own 256px sidebar (A112 stands); the library's `splash.sidebarWidth` 244px is rejected    |
| `--lane-size-inner-tiny`   | `24px`  | `component.button.small.height` 24px                                                             |
| `--lane-size-inner-small`  | `28px`  | `component.button.medium.height` 28px                                                            |
| `--lane-size-inner-medium` | `32px`  | `component.button.normal.height` 32px                                                            |
| `--lane-size-inner-large`  | `36px`  | `component.button.normal.touch.height` 36px                                                      |
| `--lane-size-inner-xlarge` | `44px`  | `component.button.large.height` 44px; Request rows read it, `layout.app.listIssueRowHeight` 44px |
| `--lane-icon-size-xs`      | `12px`  | Lane's own: the library has no 12px icon                                                         |
| `--lane-icon-size-sm`      | `14px`  | `component.icon.micro.size` 14px                                                                 |
| `--lane-icon-size-md`      | `16px`  | `component.icon.tiny.size` 16px                                                                  |
| `--lane-icon-size-lg`      | `18px`  | `component.icon.small.size` 18px                                                                 |
| `--lane-icon-size-xl`      | `20px`  | Lane's own: the library has no 20px icon                                                         |
| `--lane-icon-size-2xl`     | `24px`  | `component.icon.regular.size` 24px                                                               |

Badges, the popover width, type sizes and weights, and corners are Lane's own and unchanged. Geist and Geist Mono stay.

## Spacing

Tight. Each name moves to the next value down in the derived scale below, except `--space-1`.

**The names stay, and the number is a position, not a size** (Nikhil, 2026-12-14). Arc's components are written
against `--space-N`, so the names don't change. After Tight, the number no longer means N × 4px: `--space-4` is 14px
and `--space-8` is 24px.

| Lane name         | Before | Decided | Record                                                                                    |
| ----------------- | ------ | ------- | ----------------------------------------------------------------------------------------- |
| `--lane-space-1`  | 4px    | `4px`   | unchanged: Lane multiplies it in `calc()`s, heights included, so it is a unit, not a step |
| `--lane-space-2`  | 8px    | `6px`   | derived scale, the kept value below 8px                                                   |
| `--lane-space-3`  | 12px   | `10px`  | derived scale, the kept value below 12px                                                  |
| `--lane-space-4`  | 16px   | `14px`  | derived scale, the kept value below 16px                                                  |
| `--lane-space-5`  | 20px   | `18px`  | derived scale, the kept value below 20px                                                  |
| `--lane-space-6`  | 24px   | `20px`  | derived scale, the kept value below 24px                                                  |
| `--lane-space-8`  | 32px   | `24px`  | derived scale, the kept value below 32px                                                  |
| `--lane-space-10` | 40px   | `32px`  | derived scale, the kept value below 40px                                                  |
| `--lane-space-12` | 48px   | `40px`  | derived scale, the kept value below 48px                                                  |
| `--lane-space-16` | 64px   | `56px`  | derived scale, the kept value below 64px                                                  |

The bridge gives each to Arc as `--space-N` (`--space-2` is `--lane-space-2`).

**`--space-20` and `--space-24` are retired** (Nikhil, 2026-12-14). The library has no 80 or 96px, so Tight would put
them on 56px beside `--space-16`: three names for one value. Each was used once in Lane, and both uses moved to
`--space-16`. Arc's foundation declared both, so #634 took them out of it too (a logged adaptation). Lane's spacing
names run from `--space-1` to `--space-16`, and `pnpm design:check` fails if either retired name is declared or read
anywhere in `src/`.

## How the spacing scale was derived

The library has no spacing scale: its README says its spacing records are values seen in components, and that
repeated values don't make a scale. #618 derived one from them.

- **The count.** Every value in the library's `audit/literals.csv` with category `spacing` (padding, margin, gap,
  scroll padding and margin, border spacing and text indent: 839 rows, 1,468 uses), weighted by each row's `count`.
  Each px value in a shorthand counts once per use, and a negative margin counts by its size.
- **Kept:** even whole pixels used at least 25 times, and above 40px multiples of 8 used at least 7 times.
- **The scale:** 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 24, 32, 40, 48, 56 and 64px.

| px   | 2   | 4   | 6   | 8   | 10  | 12  | 14  | 16  | 18  | 20  | 24  | 32  | 40  | 48  | 56  | 64  |
| ---- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Uses | 76  | 89  | 76  | 91  | 41  | 103 | 28  | 68  | 26  | 41  | 66  | 30  | 29  | 16  | 14  | 7   |

**Dropped:**

- odd values (1, 3, 5, 7, 9, 11px and up), the optical nudges beside borders and icons;
- rare even values (22, 26, 28, 30, 34, 36 and 38px, 16 uses at most; 44px, used 8 times, is above 40px and not a
  multiple of 8);
- fractions (0.5, 1.5, 2.5, 4.25px and the like);
- 80 and 96px (6 and 2 uses), and everything larger.

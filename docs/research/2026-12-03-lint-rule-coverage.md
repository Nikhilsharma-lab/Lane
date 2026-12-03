# Research: which of Lane's lint rules Biome and oxlint can express, and how fast each lints a staged set (#429)

Question (#429, map #426): for Biome 2.6's linter (with GritQL plugins) and oxlint 1.x (with JS plugins), which rules
of `eslint.config.mjs` can each express exactly, approximately or not at all, and how fast does each lint a staged set?
Facts only. Choosing comes in #430.

Snapshot: `main` at `ed96a197`. Versions: ESLint 9.39.4, eslint-config-next 16.3.8, typescript-eslint 8.60.1,
eslint-plugin-react-hooks 7.0.0, **Biome 2.6.9** (released 2026-11-24) and **oxlint 1.96.0** (released 2026-11-30).
Both are the latest releases. The candidates were installed only in a scratch worktree. No dependency change is
committed.

"Observed" means run here against Lane's code. Everything else cites a primary source (see [Sources](#sources)).

## Short answer

| | oxlint 1.96 | Biome 2.6.9 |
|---|---|---|
| Next presets (86 enabled rules, besides the two `no-restricted-*`) | 80 native. Missing: `react/jsx-uses-react`, `react/jsx-uses-vars`, `react/no-deprecated`, `react-hooks/config`, `react-hooks/gating`, `@next/next/no-location-assign-relative-destination`. The React Compiler rules are native. | 49 have a stable rule and 3 a nursery rule. 34 have no rule of their own, including 10 `@next/next` rules and 14 `react-hooks` rules. 11 of those 14 (the React Compiler rules) are reachable only through one nursery rule, `useReactCompiler`. |
| Import fences (`no-restricted-imports`, 11 blocks) | Same option shape as ESLint (`paths`, `patterns.regex`, `allowImportNames`). One regex needs rewriting: Rust regex has no look-ahead. | No `regex`. Every pattern needs rewriting as a gitignore `group`; `allowImportNames` becomes `importNamePattern` plus `invertImportNamePattern`. |
| Syntax fences (`no-restricted-syntax`, 4 blocks) | No native rule. A JS plugin that re-exports ESLint's own `no-restricted-syntax` runs the same selectors unchanged. JS plugins are alpha. | No native rule. Each selector was rewritten as a GritQL plugin (6 files). |
| `auth-fences.test.ts` ported (98 cases) | **98/98 pass** (native rules plus the JS plugin); 84/98 without the plugin | **98/98 pass** (native rule plus GritQL plugins); 85/98 without the plugins |
| Driven like `eslint.lintText` | No stdin and no Node lint API. A test writes temp files at the virtual path and runs the CLI with `-f json`. | `--stdin-file-path` prints no diagnostics (open bug). The JS API lints a virtual path but cannot load GritQL plugins. A test writes temp files and runs the CLI. |
| Honours Lane's 6 `eslint-disable` comments | Yes (observed) | No; it needs `biome-ignore` comments (observed) |
| 6 staged files, min / median (pass 1; pass 2) | 0.13 / 0.39 s; 0.15 / 0.20 s native. With the JS plugin (full fence parity): 0.41 / 0.56 s; 0.44 / 0.65 s. | 0.17 / 0.28 s; 0.18 / 0.43 s, with full fence parity. Adding `useReactCompiler`: 0.18 / 0.26 s; 0.18 / 0.26 s. |

ESLint on the same 6 files: 2.36 / 5.31 s (pass 1) and 2.24 / 3.62 s (pass 2). Load averages ran from 9 to 85 during the passes, so the absolute numbers are noisy. Details are in [Speed](#4-speed).

## 1. The Next presets, rule by rule

`eslint --print-config` on `src/app/layout.tsx`, `src/lib/same-problem.ts` and `scripts/token-budget.mjs`
(the last does not exist on this base; ESLint printed the config for the path):

- The `.tsx` and `.ts` files get the same 88 enabled rules. That is 86 from the presets, plus `no-restricted-imports`
  and `no-restricted-syntax`.
- `.mjs` files get 82.
- `eslint:recommended` is not in the presets. The only core rules on are the four that typescript-eslint's
  `eslint-recommended` adds (`no-var`, `prefer-const`, `prefer-rest-params`, `prefer-spread`). It turns 23 other core
  rules off.

How to read the table:

- **oxlint**: "native" means `oxlint --rules` lists the rule (observed). Aliases resolve: `react-hooks/*` → `react/*`,
  `@next/next/*` → `nextjs/*`, and `@typescript-eslint/no-unused-vars` → `no-unused-vars` (oxc `config/rules.rs`).
- **Biome**: the column gives the rule whose `sources:` metadata names the ESLint rule at tag `@biomejs/biome@2.6.9`.
  "same" and "inspired" are Biome's own labels. The published
  [rules-sources page](https://biomejs.dev/linter/rules-sources/) is out of date against 2.6.9. For example, it calls
  `noRenderReturnValue` "Biome exclusive". `biome migrate eslint --include-inspired` on Lane's config gave the same
  split (observed): 73 migrated, 3 nursery-only, 29 not implemented, 10 unknown source.

| ESLint rule (level) | oxlint 1.96 | Biome 2.6.9 |
|---|---|---|
| react/display-name (error) | native | none |
| react/jsx-key | native | useJsxKeyInIterable (same) |
| react/jsx-no-comment-textnodes | native | noCommentText (same) |
| react/jsx-no-duplicate-props | native | noDuplicateJsxProps (same) |
| react/jsx-no-undef | native | none |
| react/jsx-uses-react | **none** | none |
| react/jsx-uses-vars | **none** | none |
| react/no-children-prop | native | noChildrenProp (same) |
| react/no-danger-with-children | native | noDangerouslySetInnerHtmlWithChildren (same) |
| react/no-deprecated | **none** | none |
| react/no-direct-mutation-state | native | noReactDirectStateMutation (inspired, nursery) |
| react/no-find-dom-node | native | none |
| react/no-is-mounted | native | none |
| react/no-render-return-value | native | noRenderReturnValue (same) |
| react/no-string-refs | native | noReactStringRefs (same) |
| react/no-unescaped-entities | native | none |
| react/require-render-return | native (nursery category) | none |
| react-hooks/rules-of-hooks | native | useHookAtTopLevel (same) |
| react-hooks/exhaustive-deps (warn) | native | useExhaustiveDependencies (same) |
| react-hooks/static-components, use-memo, preserve-manual-memoization, incompatible-library (warn), immutability, globals, refs, set-state-in-effect, error-boundaries, purity, set-state-in-render | native, one rule each (the `oxc_react_compiler` crate; split into per-category rules in 1.79.0) | No per-rule equivalent. All are reported only through **nursery** `useReactCompiler`, one rule covering 18 categories (`use_react_compiler.rs`). |
| react-hooks/unsupported-syntax (warn) | native (restriction category) | none |
| react-hooks/config, react-hooks/gating | **none** | none |
| @next/next/google-font-display, google-font-preconnect, no-async-client-component, no-before-interactive-script-outside-document, no-head-element, no-img-element, no-sync-scripts, no-unwanted-polyfillio, inline-script-id, no-document-import-in-page, no-head-import-in-document | native | One rule each (same): useGoogleFontDisplay, useGoogleFontPreconnect, noNextAsyncClientComponent, noBeforeInteractiveScriptOutsideDocument, noHeadElement, noImgElement, noSyncScripts, noUnwantedPolyfillio, useInlineScriptId, noDocumentImportInPage, noHeadImportInDocument |
| @next/next/next-script-for-ga | native | useNextScriptForGoogleAnalytics (inspired, nursery) |
| @next/next/no-css-tags, no-html-link-for-pages, no-page-custom-font, no-styled-jsx-in-document, no-title-in-document-head, no-typos, no-assign-module-variable, no-duplicate-head, no-script-component-in-head | native | none |
| @next/next/no-location-assign-relative-destination | **none** | none |
| import/no-anonymous-default-export (warn) | native | none |
| jsx-a11y/alt-text, aria-props, aria-proptypes, aria-unsupported-elements, role-has-required-aria-props, role-supports-aria-props (warn) | native | useAltText, useValidAriaProps, useValidAriaValues, noAriaUnsupportedElements, useAriaPropsForRole, useAriaPropsSupportedByRole (same) |
| no-var, prefer-const, prefer-rest-params, prefer-spread | native | noVar, useConst, noArguments, useSpreadOverApply (same) |
| @typescript-eslint/ban-ts-comment | native | noTsIgnore (inspired) |
| @typescript-eslint/no-array-constructor | native (as `no-array-constructor`) | useArrayLiterals (same) |
| @typescript-eslint/no-duplicate-enum-values, no-explicit-any, no-extra-non-null-assertion, no-misused-new, no-namespace, no-non-null-asserted-optional-chain, no-require-imports, no-unnecessary-type-constraint, no-unsafe-declaration-merging, prefer-as-const, prefer-namespace-keyword | native | noDuplicateEnumValues, noExplicitAny, noExtraNonNullAssertion, noMisleadingInstantiator, noNamespace, noNonNullAssertedOptionalChain, noCommonJs, noUselessTypeConstraint, noUnsafeDeclarationMerging, useAsConstAssertion, useNamespaceKeyword (same) |
| @typescript-eslint/no-empty-object-type, no-unsafe-function-type, no-wrapper-object-types | native | noBannedTypes (inspired; one rule for all three) |
| @typescript-eslint/no-this-alias | native | noUselessThisAlias (inspired) |
| @typescript-eslint/no-unused-expressions (warn) | native (as `no-unused-expressions`) | noUnusedExpressions (same). `biome migrate` called the typescript-eslint variant "not yet implemented" and set the rule `off`. |
| @typescript-eslint/no-unused-vars (warn) | native (as `no-unused-vars`) | noUnusedVariables (same) |
| @typescript-eslint/triple-slash-reference | native | noTripleSlashReference (same, nursery) |

Notes on the gaps:

- `jsx-uses-react` and `jsx-uses-vars` exist only to mark JSX-used variables as used for ESLint's `no-unused-vars`.
  It is **unverified** whether either candidate needs a counterpart: their `no-unused-vars` rules read JSX themselves.
  Neither flagged a JSX-only variable in Lane's code (observed).
- `react-hooks/config` and `gating` validate React Compiler configuration. Lane sets none.

### The presets on Lane's code (observed)

Whole repository, with the presets mapped as above:

- **ESLint** reports nothing.
- **oxlint** reports 4 findings ESLint does not:
  - `react(purity)` ×3 on `new Date()` in render: `measurement-date-dialog.tsx:47`, `arc/date-picker/date-picker.tsx:50`,
    `requests/tasks/data-table-toolbar.tsx:47`.
  - `jsx-a11y(role-has-required-aria-props)` ×1 on `<Button role="combobox">` (`measurement-metric-picker.tsx:165`).
    oxlint checks custom components here; ESLint's jsx-a11y checks DOM elements only, unless settings map components.
- **Biome** reports 76 findings ESLint does not (66 warnings, 10 errors):
  - `useExhaustiveDependencies` ×55: 46 are "more dependencies than necessary", which ESLint's rule does not report;
    9 are missing dependencies that ESLint accepts.
  - `useAriaPropsSupportedByRole` ×8: `aria-label` on elements without a role.
  - `useHookAtTopLevel` ×7: for example, it treats `flow.usePassword()` in an `onClick` as a hook.
  - `useJsxKeyInIterable` ×2 in `arc/floating-button-group`.
  - `noImgElement` ×3: lines with `eslint-disable` comments.
  - With nursery `useReactCompiler` turned on, it adds 12 more.

So oxlint's ports behave close to ESLint's on this code. Biome's are labelled "same" but differ in what they report.

## 2. Lane's boundary fences, block by block

`eslint.config.mjs` has 15 fence blocks: 4 set `no-restricted-syntax` (S1–S4) and 11 set `no-restricted-imports`
(I1–I11). Flat config keeps only the options of the last matching block for a rule.

Both candidates do the same:

- oxlint: "the last one replaces the whole rule config" (`config_store.rs` `apply_overrides`). Biome: "the last
  matching override takes precedence", and its options replace earlier ones whole (`push_rule` is a HashMap insert).
- The same was observed in both. For example, `src/lib/session.ts` drops the session-read pattern that I1 sets.
- One observed difference: in oxlint, an override that sets only a severity (`"warn"`) **drops** the earlier options;
  in ESLint and Biome it keeps them. Lane's blocks always restate their options, so this does not bite today.

Per-path scoping:

- **oxlint**: `overrides[].files` plus `excludeFiles`. That is a one-to-one match for `files` plus `ignores`. Globs are
  relative to the config file's directory, and a pattern without `/` becomes `**/pattern`.
- **Biome**: `overrides[].includes` with `!` negations (`ignores` becomes `!glob`). Globs are case-sensitive and
  support `*`, `**` and `{a,b}`. They do not support `?` or `[abc]`.
- Lane's globs (`src/**/*.{ts,tsx}`, `src/app/(auth)/**`, `src/app/api/auth/[...all]` matched by `**`) worked in both
  (observed).

Regex support:

- **oxlint** supports `regex` in patterns. It is Rust regex: "supports not all features of JS-Regex, like Lookahead
  and Lookbehinds". `BETTER_AUTH_PACKAGE` (`^better-auth(?!/(client|react|vue|svelte|solid)(/|$))(/.*)?$`) makes the
  whole config fail to load: "look-around … is not supported" (observed).
- **Biome**: `noRestrictedImports` has no regex on module specifiers, only gitignore `group`s. Biome's groups are
  anchored to the whole specifier (observed): `@clerk` does not match `x/@clerk`, and `better-auth` does not match
  `./better-auth`.

### Translations used

| ESLint pattern | oxlint | Biome |
|---|---|---|
| `^@clerk(/\|$)` | verbatim | `["@clerk", "@clerk/**"]` |
| `^better-auth(?!/(client\|react\|vue\|svelte\|solid)(/\|$))(/.*)?$` | A look-ahead-free regex: the complement of the five words, spelled out as a trie (about 450 characters). It agreed with the original on 500,000 fuzzed specifiers. A `group` with `!` negations is **not** exact here: oxlint unanchors bare patterns, so it also refused `./better-auth` and `../../e2e/helpers/better-auth` (2 false findings on the repo). | `["better-auth", "better-auth/**", "!better-auth/client", "!better-auth/client/**", …]` for all five entries. Observed exact on the probe set, including `better-auth/clientx` (refused) and `better-auth/client/x` (allowed). |
| `(^\|/)auth-server$`, `(^\|/)better-auth-session$`, `(^\|/)auth-client$` | verbatim | `["auth-server", "**/auth-server"]`, and the same for the others |
| `allowImportNames: ["askAuthServer"]` on the `auth-server` regex | verbatim (supported on regex patterns) | `importNamePattern: "askAuthServer", invertImportNamePattern: true`. Anchors are implicit, and writing `^…$` is a config error (observed). |
| `paths: [{ name, message }]` | verbatim | an object keyed by name: `{ "next/link": { message } }` |

Behaviour that differs from ESLint's `no-restricted-imports`:

- **Case.** ESLint compiles `regex` patterns with the `iu` flags (`caseSensitive` defaults to false), so it refuses
  `@CLERK/nextjs`. oxlint (regex patterns as written) and Biome (globs are case-sensitive) let it through (observed).
  oxlint has a `caseSensitive` option, and Rust regex accepts `(?i)`; neither was tried.
- **Dynamic `import()`.** ESLint's rule ignores `import()`, which is why Lane has the `ImportExpression` selectors.
  Both candidates' rules also check `import()` with a string source (documented and observed), which overlaps those
  selectors. Two exceptions:
  - In oxlint, a pattern carrying `allowImportNames` does not flag `import("…/auth-server")`.
  - In Biome, `const { askAuthServer } = await import("@/lib/auth-server")` passes the door pattern.
  The syntax-fence ports cover both cases.
- **`require()`.** Biome checks it, though a `patterns.group` did not catch `require("@clerk/x")`. oxlint does not
  check it. ESLint's rule does not either; `@typescript-eslint/no-require-imports` covers `require` in all three.
- **Messages.** oxlint reports the custom message in `help` and a generic text in `message`. Biome reports it as
  the message.

### Syntax fences

| Selector | oxlint | Biome (GritQL) |
|---|---|---|
| All 7 (`ImportExpression[source.value=/…/]` ×5, `Identifier[name='testUtils']`, `Literal[value='testUtils']`, `CallExpression[...property.name='refresh']`, both zod selectors) | **Exact by construction**: a 3-line JS plugin re-exports `builtinRules.get("no-restricted-syntax")` from `eslint/use-at-your-own-risk`, and the S-blocks pass their options to it unchanged. oxlint's JS plugin layer implements esquery selectors (`plugins/selector.ts` imports `esquery`). This needs the `eslint` package installed, uses an API ESLint labels "use at your own risk", and JS plugins are "alpha and not subject to semver". | **Approximate, hand-written**: 6 `.grit` files. `import()` source: `JsImportCallExpression` plus a regex on the quoted source. Identifier: six Biome node kinds (`JsReferenceIdentifier`, `JsIdentifierBinding`, `JsName`, `JsLiteralMemberName`, `JsLiteralExportName`, `JsIdentifierAssignment`). Literal: `JsStringLiteralExpression`. `.refresh()`: `$obj.refresh($args)` plus `$obj?.refresh($args)`. zod: the default and combined import clauses plus named specifiers. Edge cases outside the test are unverified: JSX identifiers, `import` attributes, and template sources (ESLint ignores template sources; the Grit regexes ignore backticks). |
| Scoping S1–S4 | `overrides[].jsPlugins` / rules with `files` + `excludeFiles`, mirroring S1–S4 exactly | Plugins in overrides are **additive** ("run in addition to top-level plugins"), so a later block cannot remove a selector. The selectors were regrouped by the files where ESLint's last block applies them: 3 overrides (`src/**/*.{ts,tsx}` for Clerk, testUtils and auth-client `import()`; the same minus the refresh owners for refresh and zod; the same minus the Better Auth server files for the server `import()`s). This is equivalent for today's S1–S4, but the mapping must be redone by hand when a block changes. |

Pitfalls met with GritQL in Biome 2.6.9 (observed):

- A regex with a capturing group fails at runtime: "regex pattern matched 1 variables, but expected 0". Use `(?:…)`.
- `JsDefaultImportSpecifier()` matched named and namespace specifiers too. The workaround matches
  `JsImportDefaultClause` and `JsImportCombinedClause`.
- An escaped `\"` inside a `register_diagnostic` message corrupted the rest of the message: later `r`, `n` and `t`
  became control characters.
- The [GritQL reference](https://biomejs.dev/reference/gritql/) says "bugs are still expected and some features are
  still outright missing".

### Per-block verdict

"Exact" means the same files and the same specifiers refused and allowed, except where noted under case and
`import()`.

| Block | Files (ignores) | oxlint | Biome |
|---|---|---|---|
| S1 router refresh, zod, Clerk/Better Auth/auth-client `import()`, testUtils | `src/**/*.{ts,tsx}` (refresh owners) | exact (JS plugin) | approximate (GritQL), regrouped |
| S2 the same minus refresh and zod | refresh owners | exact (JS plugin) | approximate, regrouped |
| S3 the same minus the Better Auth server `import()`s | Better Auth server files | exact (JS plugin) | approximate, regrouped |
| S4 app directory, all selectors | `src/app/**` (tests, Better Auth server files) | exact (JS plugin) | approximate, regrouped (same set as S1) |
| I1 server, client, Clerk patterns | `src/**/*.{ts,tsx}` | exact after the regex rewrite; case-sensitive | exact with groups; case-sensitive |
| I2 + Arc dialogs, `next/link` | `src/**` (popup, arc, palette, search results, tests) | same | same |
| I3 `next/link` + patterns | popup, palette, search results (tests) | same | same |
| I4 session seam may import the session read | `src/lib/session.ts` | same | same |
| I5 browser auth client users | auth screens, session-keeper, account-calls (tests) | same | same |
| I6 auth screens' tests | `src/components/auth/better-auth/**/*.test.ts` | same | same |
| I7 app tests | `src/app/**/*.test.ts` | same | same |
| I8 Better Auth server files | 3 globs | same | same |
| I9 app directory | `src/app/**` (tests, server files) | same | same |
| I10 auth screen mounts | `src/app/(auth)/**` (tests) | same | same |
| I11 the door (`allowImportNames`) | 6 files | exact | exact via `importNamePattern` + invert |

### Proof run: the fence test against each candidate (observed)

`src/test/auth-fences.test.ts` was copied with only `refusals()` swapped out. The replacement writes the one-line
file at its path in a temp directory holding the generated config, then runs the CLI with JSON output. The configs
were generated from `eslint.config.mjs` by a script, so the files, ignores and messages are the repo's own.

| Linter | Result |
|---|---|
| ESLint (as committed) | 98/98 |
| oxlint, native `no-restricted-imports` + JS plugin `no-restricted-syntax` | **98/98** |
| oxlint, native only | 84/98: 12 testUtils cases, plus the session seam's and the door action's `import()` checks |
| Biome, native `noRestrictedImports` + 6 GritQL plugins | **98/98** |
| Biome, native only | 85/98 |

On the whole repository, the fences alone (presets off) give:

- **ESLint**: 0 findings.
- **oxlint**: 0 findings. It honours the `eslint-disable-next-line no-restricted-imports` in `src/components/link.tsx`.
- **Biome**: 1 finding, that same line: Biome reads only `biome-ignore` comments.

Lane has six `eslint-disable-next-line` comments (`git grep`), which Biome would need rewritten.

## 3. Driving the linter like `eslint.lintText`

- **oxlint**:
  - There is no stdin flag in `oxlint --help`, and no issue tracks one; only `oxfmt` has `--stdin-filepath`.
  - The `oxlint` package exports only `defineConfig` and types. `oxlint/plugins-dev`'s `RuleTester` tests JS-plugin
    rules only.
  - So a test writes temp files and runs `oxlint -c <config> -f json <path>`.
  - Overrides match paths relative to the config's directory, so each file must sit at its virtual path under a copy
    of the config.
  - This is what the 98/98 run did, at about 65–75 ms per case under load.
- **Biome**:
  - `biome lint --stdin-file-path=<path>` is documented to "use PATH to select settings", with virtual paths allowed.
    In 2.6.9 it echoes the code and prints "The contents aren't fixed", with no lint diagnostics (observed). This is
    open issue [biomejs/biome#10077](https://github.com/biomejs/biome/issues/10077).
  - `@biomejs/js-api` 6.1.0 ("currently in alpha. It is not yet ready for production use") has
    `lintContent(projectKey, content, { filePath })`. It applied the overrides by virtual path (observed, e.g.
    `src/lib/session.ts` may import the session read and `src/lib/auth-guard.ts` may not).
  - But it runs on WASM and could not load the GritQL plugin files, by relative or absolute path: "Biome couldn't find
    the plugin file" (observed).
  - So a test that covers the syntax fences writes temp files and runs `biome lint --reporter=json <path>`, as the
    98/98 run did. The JSON reporter is labelled experimental.
- Both temp-file harnesses run one process per case. Measured once each, at a 1-minute load average of about 20–40: the 98-case file took 1.4 s with ESLint's `lintText`, 43.9 s with the oxlint harness and 23.4 s with the Biome harness. The harnesses are not batched: one process per `refusals()` call. Batching many cases into one run was not tried.

## 4. Speed

Machine: Apple M5, 10 cores, macOS 26.5.2, Node 24.22.0. The machine was heavily loaded by other apps throughout.
Load averages (1/5/15 min): pass 1 started at 8.72 / 10.01 / 9.70 and ended at 84.52 / 51.93 / 32.30. Pass 2 went from 83.42 / 52.81 / 32.84 to 44.21 / 48.85 / 33.21. Min is the better guide to cost, and median to what a commit would feel like on this machine today.

Method:

- A scratch Node script (not committed) spawns each command and measures wall time, interleaving tools and inputs round by round.
  Pass 1: 7 rounds, staged and repo. Pass 2: 9 rounds, staged only.
- No caches: ESLint without `--cache`.
- "Staged" is the ticket's 6 files: `src/lib/same-problem.ts`, `src/lib/billing-plan-rules.ts`,
  `src/app/(app)/intake/limited-text.tsx`, `src/lib/name-rules.ts`, `src/lib/name-rules.test.ts` and
  `src/components/shell/session-keeper.ts`.
- "Repo" is each tool's whole-repository run, about 1,185 files.

Configurations timed:

- **eslint**: the committed `eslint.config.mjs` (88 rules incl. fences, type-unaware).
- **oxlint-native**: 80 preset rules mapped as in §1, plus the 11 import-fence overrides. No syntax fences.
- **oxlint+jsPlugin**: the same, plus ESLint's `no-restricted-syntax` as a JS plugin in the 4 S-block overrides. This
  is full fence parity.
- **biome**: the rules `biome migrate eslint --include-inspired` produced (57 rule settings), plus the 11 import-fence
  overrides and 3 overrides carrying the 6 GritQL plugins. This is full fence parity. The formatter and assist are off.
- **biome+compiler**: the same, plus nursery `useReactCompiler`. Only this way does Biome check the React Compiler
  rules that ESLint and oxlint check.

| Input | Linter | Pass 1 min | Pass 1 median | Pass 2 min | Pass 2 median |
|---|---|---|---|---|---|
| 6 staged files | eslint | 2.36 s | 5.31 s | 2.24 s | 3.62 s |
| 6 staged files | oxlint-native | 0.13 s | 0.39 s | 0.15 s | 0.20 s |
| 6 staged files | oxlint+jsPlugin | 0.41 s | 0.56 s | 0.44 s | 0.65 s |
| 6 staged files | biome | 0.17 s | 0.28 s | 0.18 s | 0.43 s |
| 6 staged files | biome+compiler | 0.18 s | 0.26 s | 0.18 s | 0.26 s |
| whole repo | eslint | 46.80 s | 86.46 s | | |
| whole repo | oxlint-native | 1.52 s | 3.62 s | | |
| whole repo | oxlint+jsPlugin | 2.37 s | 4.34 s | | |
| whole repo | biome | 1.70 s | 2.33 s | | |
| whole repo | biome+compiler | 2.40 s | 4.18 s | | |

All runs, in seconds:

- Pass 1, staged:
  - eslint: 2.36 4.42 5.16 5.31 5.64 6.92 17.58
  - oxlint-native: 0.13 0.23 0.26 0.39 0.43 0.72 0.73
  - oxlint+jsPlugin: 0.41 0.53 0.54 0.56 0.78 1.14 1.89
  - biome: 0.17 0.18 0.21 0.28 0.29 0.35 0.39
  - biome+compiler: 0.18 0.19 0.24 0.26 0.28 0.30 0.36
- Pass 1, repo:
  - eslint: 46.80 48.56 76.90 86.46 137.13 197.69 218.18
  - oxlint-native: 1.52 1.97 2.68 3.62 4.93 5.98 10.86
  - oxlint+jsPlugin: 2.37 2.88 3.62 4.34 4.61 6.19 8.60
  - biome: 1.70 1.81 2.05 2.33 4.73 7.68 9.44
  - biome+compiler: 2.40 2.99 3.10 4.18 8.17 10.49 19.22
- Pass 2, staged:
  - eslint: 2.24 2.87 3.14 3.59 3.62 4.13 9.85 11.62 13.99
  - oxlint-native: 0.15 0.16 0.16 0.19 0.20 0.20 0.24 0.55 0.61
  - oxlint+jsPlugin: 0.44 0.45 0.48 0.58 0.65 0.71 1.07 2.09 2.91
  - biome: 0.18 0.21 0.21 0.24 0.43 0.60 0.65 1.02 5.13
  - biome+compiler: 0.18 0.19 0.21 0.21 0.26 0.41 0.47 0.50 0.69

What the numbers show:

- On the staged set, the fixed start-up cost dominates for both candidates. Neither the GritQL plugins nor
  `useReactCompiler` moved Biome's minimum.
- oxlint's JS plugin adds about 0.3 s, most likely Node start-up plus loading `eslint` (not profiled).
- An earlier untimed single run of ESLint on the whole repository, at lower load, took 24.8 s wall (40 s user).
- The ticket's 1.4 s for ESLint on 6 files (2026-12-02) was not reproduced. This session's minimum was 2.24 s, at
  higher load.

## Appendix: the pieces a port would reuse

The scratch configs, generators and harnesses were not committed. These three pieces are the non-obvious ones.

oxlint JS plugin that runs ESLint's own `no-restricted-syntax` (used in `jsPlugins`, with the rule named
`lane/no-restricted-syntax`):

```js
// Wraps ESLint's own no-restricted-syntax so oxlint can run it as a JS plugin.
import { builtinRules } from "eslint/use-at-your-own-risk";
export default { meta: { name: "lane" }, rules: { "no-restricted-syntax": builtinRules.get("no-restricted-syntax") } };
```

`BETTER_AUTH_PACKAGE` without look-ahead, for oxlint. It agreed with the original (`iu` flags) on 500,000 fuzzed
specifiers:

```text
^better-auth(?:/(?:|[^/crvs][^/]*|c(?:|[^/l][^/]*|l(?:|[^/i][^/]*|i(?:|[^/e][^/]*|e(?:|[^/n][^/]*|n(?:|[^/t][^/]*|t(?:[^/]+))))))|r(?:|[^/e][^/]*|e(?:|[^/a][^/]*|a(?:|[^/c][^/]*|c(?:|[^/t][^/]*|t(?:[^/]+)))))|v(?:|[^/u][^/]*|u(?:|[^/e][^/]*|e(?:[^/]+)))|s(?:|[^/vo][^/]*|v(?:|[^/e][^/]*|e(?:|[^/l][^/]*|l(?:|[^/t][^/]*|t(?:|[^/e][^/]*|e(?:[^/]+)))))|o(?:|[^/l][^/]*|l(?:|[^/i][^/]*|i(?:|[^/d][^/]*|d(?:[^/]+))))))(?:/.*)?)?$
```

One GritQL port (Biome), `testUtils`:

```grit
language js

// Identifier[name='testUtils'], Literal[value='testUtils']
or {
  or { JsReferenceIdentifier(), JsIdentifierBinding(), JsName(), JsLiteralMemberName(), JsLiteralExportName(), JsIdentifierAssignment() } as $id where {
    $id <: r"^[\"']?testUtils[\"']?$",
    register_diagnostic(span = $id, message = "Better Auth's testUtils holds test powers that never reach production: it lives only in e2e/helpers/better-auth.ts (#399).", severity = "error")
  },
  JsStringLiteralExpression() as $s where {
    $s <: r"^[\"']testUtils[\"']$",
    register_diagnostic(span = $s, message = "Better Auth's testUtils holds test powers that never reach production: it lives only in e2e/helpers/better-auth.ts (#399).", severity = "error")
  }
}
```

## Uncertain or unverified

- Whether the GritQL ports match ESLint beyond the 98 test cases. They were checked on those cases and on the whole
  repository (no false findings), not proven equal on all syntax.
- Whether `jsx-uses-vars`/`jsx-uses-react` need a counterpart (see §1).
- oxlint `!` negation inside `files` (Lane's port used `excludeFiles` instead).
- Whether oxlint's `caseSensitive: false` or a `(?i)` flag restores ESLint's case-insensitive matching.
- Loading `@next/eslint-plugin-next` as an oxlint JS plugin was not tried. Loading `eslint-plugin-react-hooks` 7.1.1
  under an alias was tried, on a scratch config, and it ran.
- Some oxc.rs quotes were read through a summarising fetcher; source files at the release tags back each claim used
  here.
- The pre-commit hook described in #426 is not on `main` at `ed96a197` (no Husky, no `biome.json`). Hook timings
  were therefore not measured in a hook, only per command.

## Sources

Biome (tag `@biomejs/biome@2.6.9`):

- noRestrictedImports: <https://biomejs.dev/linter/rules/no-restricted-imports/>; `crates/biome_js_analyze/src/lint/style/no_restricted_imports.rs`; `crates/biome_rule_options/src/no_restricted_imports.rs`; `crates/biome_rule_options/src/restricted_regex.rs` (anchors implicit).
- Plugins (GritQL, per-path `includes`, override plugins are additive, JS plugins "Developer Preview"): <https://biomejs.dev/linter/plugins/>; <https://biomejs.dev/reference/gritql/>.
- Overrides and globs: <https://biomejs.dev/reference/configuration/#overrides>, <https://biomejs.dev/reference/configuration/#overridesitemplugins>, <https://biomejs.dev/reference/configuration/#glob-syntax-reference>; `crates/biome_service/src/configuration.rs`.
- CLI `--stdin-file-path`: <https://biomejs.dev/reference/cli/>; bug <https://github.com/biomejs/biome/issues/10077>.
- JS API: <https://github.com/biomejs/biome/tree/main/packages/%40biomejs/js-api> (README, alpha).
- Domains (`next`, `react`): <https://biomejs.dev/linter/domains/>; React Compiler: `crates/biome_js_analyze/src/lint/nursery/use_react_compiler.rs`.
- Rule sources: <https://biomejs.dev/linter/rules-sources/> (stale against 2.6.9); `sources:` in each `declare_lint_rule!` under `crates/biome_js_analyze/src/lint/`.
- Speed claims: <https://github.com/biomejs/benchmark>.

oxlint (tag `oxlint_v1.96.0`):

- no-restricted-imports: <https://oxc.rs/docs/guide/usage/linter/rules/eslint/no-restricted-imports.html>; `crates/oxc_linter/src/rules/eslint/no_restricted_imports.rs`.
- JS plugins: <https://oxc.rs/docs/guide/usage/linter/js-plugins>; <https://oxc.rs/blog/2026-03-11-oxlint-js-plugins-alpha>; `apps/oxlint/src-js/plugins/selector.ts`; `node_modules/oxlint/configuration_schema.json` ("JS plugins are in alpha and not subject to semver").
- Config, overrides, `excludeFiles`: <https://oxc.rs/docs/guide/usage/linter/config-file-reference>; `crates/oxc_linter/src/config/config_store.rs`; `crates/oxc_config/src/glob_set.rs`.
- Rule list: `oxlint --rules` (886 rules); React Compiler rules: `oxc_react_compiler` crate, CHANGELOG 1.79.0 (#25500).
- Speed claims: <https://oxc.rs/docs/guide/usage/linter>.

ESLint: `node_modules/eslint/lib/rules/no-restricted-imports.js` lines 302–321 (`regex` compiled with `iu` unless
`caseSensitive`); <https://eslint.org/docs/latest/rules/no-restricted-imports>;
<https://eslint.org/docs/latest/rules/no-restricted-syntax>.

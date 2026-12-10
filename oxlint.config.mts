import { defineConfig } from "oxlint";
import nextPresets from "./scripts/lint/oxlint-next-presets.mts";

// Ported from Lane's ESLint config (#430), which #463 removed. Its blocks, messages and comments carried over word
// for word; where oxlint needs something different, a comment says why.

// ESLint matches import patterns case-insensitively (it compiles `regex` with the `iu` flags). Rust regex takes
// `(?i)`; oxlint 1.96's `caseSensitive: false` doesn't reach `regex` patterns.
const caseless = (regex: string) => `(?i)${regex}`;

const NEXT_LINK = {
  name: "next/link",
  message: "Use Link from @/components/link: it waits for the page's load before reading ahead (Build 3).",
};
const ARC_DIALOGS = ["dialog/dialog", "drawer/drawer", "bottom-sheet/bottom-sheet"].map((path) => ({
  name: `@/components/arc/${path}`,
  message: "Use Dialog from @/components/popup/adaptive-dialog (#263).",
}));
// #398: Clerk is out of the app. Increment 7 (#516) removed its packages; this fence stays so that nothing under src/
// loads one again, statically or with import(), and src/test/clerk-retired.test.ts keeps them out of the lockfile.
const CLERK_MESSAGE =
  "Clerk is out of the app: Better Auth owns accounts, sessions and workspaces, read through src/lib/session.ts (#398).";
const CLERK = { regex: caseless("^@clerk(/|$)"), message: CLERK_MESSAGE };
const CLERK_DYNAMIC = { selector: "ImportExpression[source.value=/^@clerk/]", message: CLERK_MESSAGE };
// #399: Better Auth's testUtils signs anyone in and writes any row, so the instance that has it lives in e2e/ only
// (e2e/helpers/better-auth.ts). Nothing under src/, tests included, names it.
const TEST_UTILS_MESSAGE =
  "Better Auth's testUtils holds test powers that never reach production: it lives only in e2e/helpers/better-auth.ts (#399).";
const TEST_UTILS = ["Identifier[name='testUtils']", "Literal[value='testUtils']"].map((selector) => ({
  selector,
  message: TEST_UTILS_MESSAGE,
}));
// #371: only the server module (and, #540, its parts), the auth route, the session read (#374) and their tests load Better Auth's server
// entry points, Lane's server instance or the session read. The browser client entries (better-auth/client,
// better-auth/react) stay open for the screens. #389: Lane's Server Actions reach the instance through its one door,
// `askAuthServer`, and only those named here may import it.
const AUTH_SERVER_DOOR_FILES = [
  "src/app/(app)/workspace-actions.ts",
  "src/app/(app)/settings/members/actions.ts",
  "src/app/(auth)/onboarding/actions.ts",
  "src/app/(app)/settings/workspace-actions.ts",
  "src/app/(app)/settings/profile/account-actions.ts",
  // The route tests' browser, for the calls the route doesn't take from a browser (auth-routes.test.ts).
  "src/test/auth-route-browser.ts",
];
const BETTER_AUTH_SESSION_MESSAGE =
  "Only the session seam (src/lib/session.ts) imports the Better Auth session read; read the session through it (#387).";
const BETTER_AUTH_SESSION = { regex: caseless("(^|/)better-auth-session$"), message: BETTER_AUTH_SESSION_MESSAGE };
// ESLint's pattern is `^better-auth(?!/(client|react|vue|svelte|solid)(/|$))(/.*)?$`. Rust regex has no look-ahead,
// so this spells out its complement: the segment after `better-auth/` is refused unless it is exactly one of the
// words, walked as a trie. The result equals the research appendix's regex, which agreed with ESLint's on 500,000
// fuzzed specifiers (#429: docs/research/2026-12-03-lint-rule-coverage.md, branch research/lint-rule-coverage).
function segmentOtherThan(words: string[], prefix = ""): string {
  const next = [...new Set(words.filter((w) => w.startsWith(prefix) && w !== prefix).map((w) => w[prefix.length]))];
  const branches = [
    ...(words.includes(prefix) ? [] : [""]),
    next.length ? `[^/${next.join("")}][^/]*` : "[^/]+",
    ...next.map((letter) => letter + segmentOtherThan(words, prefix + letter)),
  ];
  return `(?:${branches.join("|")})`;
}
const BETTER_AUTH_PACKAGE_REGEX = `^better-auth(?:/${segmentOtherThan(["client", "react", "vue", "svelte", "solid"])}(?:/.*)?)?$`;
const BETTER_AUTH_PACKAGE = {
  regex: caseless(BETTER_AUTH_PACKAGE_REGEX),
  message:
    "Only src/lib/auth-server.ts and its parts (src/lib/auth-server-*.ts), the auth route and the session read (src/lib/better-auth-session.ts) load Better Auth's server (#371, #374, #540).",
};
const AUTH_SERVER_MESSAGE =
  "Only the auth route, and the Server Actions AUTH_SERVER_DOOR_FILES names (its door, askAuthServer), import Better Auth's server instance (#371, #389).";
// #540: the server module's parts (auth-server-checks, auth-server-paths, …) are fenced as the module is.
const AUTH_SERVER = { regex: caseless("(^|/)auth-server(-[a-z-]+)?$"), message: AUTH_SERVER_MESSAGE };
// oxlint doesn't flag import("…/auth-server") under a pattern with allowImportNames; the syntax fences cover it.
const AUTH_SERVER_DOOR = { ...AUTH_SERVER, allowImportNames: ["askAuthServer"] };
const BETTER_AUTH_INSTANCE = [BETTER_AUTH_PACKAGE, AUTH_SERVER];
const BETTER_AUTH_SERVER = [...BETTER_AUTH_INSTANCE, BETTER_AUTH_SESSION];
const BETTER_AUTH_SERVER_DYNAMIC = [
  {
    selector: "ImportExpression[source.value=/^better-auth/]",
    message:
      "Only src/lib/auth-server.ts and its parts (src/lib/auth-server-*.ts), the auth route and the session read (src/lib/better-auth-session.ts) load Better Auth's server (#371, #374, #540).",
  },
  { selector: "ImportExpression[source.value=/auth-server(-[a-z-]+)?$/]", message: AUTH_SERVER_MESSAGE },
  { selector: "ImportExpression[source.value=/better-auth-session$/]", message: BETTER_AUTH_SESSION_MESSAGE },
];
// #374: the session read joins them. #387: only the session seam imports it (its own block below).
const BETTER_AUTH_SERVER_FILES = [
  "src/lib/auth-server.ts",
  "src/lib/auth-server-*.ts",
  "src/app/api/auth/**/*.ts",
  "src/lib/better-auth-session.ts",
];
// #377: only the auth screens, their tests and (#388) the files that mount them, (#389) the app frame's session
// request and (#394) Settings → Profile's account calls import Lane's browser auth client.
const BROWSER_AUTH_CLIENT_MESSAGE =
  "Only the auth screens in src/components/auth/better-auth and the files that mount them, the app frame's session request and Settings → Profile's account calls import Lane's browser auth client (#377, #388, #389, #394).";
const BROWSER_AUTH_CLIENT = { regex: caseless("(^|/)auth-client$"), message: BROWSER_AUTH_CLIENT_MESSAGE };
const BROWSER_AUTH_CLIENT_DYNAMIC = {
  selector: "ImportExpression[source.value=/auth-client$/]",
  message: BROWSER_AUTH_CLIENT_MESSAGE,
};
const BROWSER_AUTH_CLIENT_USERS = [
  "src/components/auth/better-auth/**/*.{ts,tsx}",
  "src/components/shell/session-keeper.ts",
  "src/components/settings/account-calls.ts",
];
const AUTH_SCREEN_MOUNTS = ["src/app/(auth)/**/*.{ts,tsx}"];
const ROUTER_REFRESH = {
  selector: "CallExpression[callee.type='MemberExpression'][callee.property.name='refresh']",
  message:
    "Do not call router.refresh() directly. Run Request mutations through useOptimisticAction, and use useServerRefresh from src/components/requests/use-optimistic-action.ts for an explicit re-sync.",
};
// #256 Build 3: the named (or default) `z` is zod's whole namespace object, every schema type and locale,
// which keeps all of zod (about 34 KB gzip) in any page whose code validates in the browser. The namespace
// import lets the build keep only what is used, with the same schemas and messages.
const ZOD_NAMESPACE = {
  selector:
    "ImportDeclaration[source.value='zod'] > ImportSpecifier[imported.name='z'], ImportDeclaration[source.value='zod'] > ImportDefaultSpecifier",
  message: 'Import zod as `import * as z from "zod"`, so a page carries only the zod it uses (#256 Build 3).',
};
const REFRESH_OWNERS = [
  "src/components/requests/use-optimistic-action.ts",
  // #296: the provider that holds the router for useServerRefresh; nothing else reaches its refresh.
  "src/components/shell/stable-router.tsx",
];
// #552: specs take `test` from e2e/helpers/test.ts, whose tripwire fails a test with the workspace's crash itself.
const PLAYWRIGHT_TEST = {
  selector:
    "ImportDeclaration[source.value='@playwright/test'][importKind!='type'] > ImportSpecifier[imported.name='test'][importKind!='type']",
  message:
    "Import test from ./helpers/test, not @playwright/test: it fails the test when the workspace crashes (#552).",
};
// oxlint has no no-restricted-syntax, so the syntax fences run ESLint's own through this plugin, as
// lane/no-restricted-syntax, with the same selectors and messages.
const LANE = ["./scripts/lint/oxlint-lane-plugin.mjs"];

export default defineConfig({
  extends: [nextPresets],
  overrides: [
    // Plan items 1.3 and 1.5: a successful Request action already revalidates,
    // so a client refresh renders the page twice, and a refresh on any path
    // outside the overlay helper can drop a pending mutation's payload.
    {
      files: ["src/**/*.{ts,tsx}"],
      excludeFiles: REFRESH_OWNERS,
      jsPlugins: LANE,
      rules: {
        "lane/no-restricted-syntax": [
          "error",
          ROUTER_REFRESH,
          ZOD_NAMESPACE,
          CLERK_DYNAMIC,
          ...TEST_UTILS,
          ...BETTER_AUTH_SERVER_DYNAMIC,
          BROWSER_AUTH_CLIENT_DYNAMIC,
        ],
      },
    },
    // The files above that own the router refresh keep the other rules.
    {
      files: REFRESH_OWNERS,
      jsPlugins: LANE,
      rules: {
        "lane/no-restricted-syntax": [
          "error",
          CLERK_DYNAMIC,
          ...TEST_UTILS,
          ...BETTER_AUTH_SERVER_DYNAMIC,
          BROWSER_AUTH_CLIENT_DYNAMIC,
        ],
      },
    },
    // #371: the Better Auth server's own files may load it dynamically; the other rules still apply.
    {
      files: BETTER_AUTH_SERVER_FILES,
      jsPlugins: LANE,
      rules: {
        "lane/no-restricted-syntax": [
          "error",
          ROUTER_REFRESH,
          ZOD_NAMESPACE,
          CLERK_DYNAMIC,
          ...TEST_UTILS,
          BROWSER_AUTH_CLIENT_DYNAMIC,
        ],
      },
    },
    // All of src, tests and Arc included. Flat config keeps only the last matching block's options for a rule, so every
    // block below repeats CLERK, BETTER_AUTH_SERVER and (#377) BROWSER_AUTH_CLIENT; the blocks for the auth screens and
    // the app directory come after them.
    {
      files: ["src/**/*.{ts,tsx}"],
      rules: { "no-restricted-imports": ["error", { patterns: [...BETTER_AUTH_SERVER, BROWSER_AUTH_CLIENT, CLERK] }] },
    },
    // #263: Lane's dialogs go through the adaptive popup (a bottom panel on phones, focus return, the typed-text
    // guard). Only the popup itself and the pickers and menus that stay centred import Arc's dialog directly.
    {
      files: ["src/**/*.{ts,tsx}"],
      excludeFiles: [
        "src/components/popup/**",
        "src/components/arc/**",
        // Build 4 owns ⌘K and workspace search, so the command palette and the search results stay on Arc's own dialog until then.
        "src/components/shell/command-palette.tsx",
        "src/components/shell/workspace-search-results.tsx",
        "src/**/*.test.ts",
      ],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            paths: [...ARC_DIALOGS, NEXT_LINK],
            patterns: [...BETTER_AUTH_SERVER, BROWSER_AUTH_CLIENT, CLERK],
          },
        ],
      },
    },
    // Build 3: Lane's links read their pages ahead only once the page has loaded (src/components/link.tsx). The files
    // the block above leaves out get the same rule; Arc's own files keep Next's Link (Lane passes its own to them).
    {
      files: [
        "src/components/popup/**/*.{ts,tsx}",
        "src/components/shell/command-palette.tsx",
        "src/components/shell/workspace-search-results.tsx",
      ],
      excludeFiles: ["src/**/*.test.ts"],
      rules: {
        "no-restricted-imports": [
          "error",
          { paths: [NEXT_LINK], patterns: [...BETTER_AUTH_SERVER, BROWSER_AUTH_CLIENT, CLERK] },
        ],
      },
    },
    // #387: the seam, by name, imports the Better Auth session read. Every other rule still applies to it.
    {
      files: ["src/lib/session.ts"],
      rules: {
        "no-restricted-imports": [
          "error",
          { paths: [...ARC_DIALOGS, NEXT_LINK], patterns: [...BETTER_AUTH_INSTANCE, BROWSER_AUTH_CLIENT, CLERK] },
        ],
      },
    },
    // #377: the auth screens and their tests, the app frame's session request (#389) and Settings → Profile's account calls (#394) may import the browser auth client; every other rule still applies.
    {
      files: BROWSER_AUTH_CLIENT_USERS,
      excludeFiles: ["src/**/*.test.ts"],
      rules: {
        "no-restricted-imports": [
          "error",
          { paths: [...ARC_DIALOGS, NEXT_LINK], patterns: [...BETTER_AUTH_SERVER, CLERK] },
        ],
      },
    },
    {
      files: ["src/components/auth/better-auth/**/*.test.ts"],
      rules: { "no-restricted-imports": ["error", { patterns: [...BETTER_AUTH_SERVER, CLERK] }] },
    },
    // #377: the app directory's tests don't import the browser auth client either.
    {
      files: ["src/app/**/*.test.ts"],
      rules: { "no-restricted-imports": ["error", { patterns: [...BETTER_AUTH_SERVER, BROWSER_AUTH_CLIENT, CLERK] }] },
    },
    // #371: only the Better Auth server module, the auth route, the session read (#374) and their tests load Better
    // Auth's server. #377: the auth route is under the app directory, so it keeps the route rule's fences.
    {
      files: BETTER_AUTH_SERVER_FILES,
      rules: {
        "no-restricted-imports": [
          "error",
          { paths: [...ARC_DIALOGS, NEXT_LINK], patterns: [BROWSER_AUTH_CLIENT, CLERK] },
        ],
      },
    },
    // #381, #377: the route rule. The app directory keeps every rule the blocks above give it, plus the browser auth
    // client's fence. The Better Auth server's files keep their own allowance above.
    {
      files: ["src/app/**/*.{ts,tsx}"],
      excludeFiles: ["src/**/*.test.ts", ...BETTER_AUTH_SERVER_FILES],
      jsPlugins: LANE,
      rules: {
        "lane/no-restricted-syntax": [
          "error",
          ROUTER_REFRESH,
          ZOD_NAMESPACE,
          CLERK_DYNAMIC,
          ...TEST_UTILS,
          ...BETTER_AUTH_SERVER_DYNAMIC,
          BROWSER_AUTH_CLIENT_DYNAMIC,
        ],
        "no-restricted-imports": [
          "error",
          { paths: [...ARC_DIALOGS, NEXT_LINK], patterns: [...BETTER_AUTH_SERVER, BROWSER_AUTH_CLIENT, CLERK] },
        ],
      },
    },
    // #388: the files that mount the auth screens may import the browser auth client; every other rule of the app
    // directory's still applies.
    {
      files: AUTH_SCREEN_MOUNTS,
      excludeFiles: ["src/**/*.test.ts"],
      rules: {
        "no-restricted-imports": [
          "error",
          { paths: [...ARC_DIALOGS, NEXT_LINK], patterns: [...BETTER_AUTH_SERVER, CLERK] },
        ],
      },
    },
    // #389: the Server Actions that need Lane's door to Better Auth import it, and nothing else of the server module.
    // Every other rule of the app directory stays. Last, so it decides for them.
    {
      files: AUTH_SERVER_DOOR_FILES,
      rules: {
        "no-restricted-imports": [
          "error",
          {
            paths: [...ARC_DIALOGS, NEXT_LINK],
            patterns: [BETTER_AUTH_PACKAGE, AUTH_SERVER_DOOR, BETTER_AUTH_SESSION, BROWSER_AUTH_CLIENT, CLERK],
          },
        ],
      },
    },
    {
      files: ["e2e/**/*.spec.ts"],
      jsPlugins: LANE,
      rules: { "lane/no-restricted-syntax": ["error", PLAYWRIGHT_TEST] },
    },
  ],
  // Override default ignores of eslint-config-next.
  ignorePatterns: [
    // Default ignores of eslint-config-next:
    ".next/**",
    ".next-e2e/**",
    ".next-audit/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Local research captures (gitignored); never lint them.
    "artifacts/**",
    // Local database exports and agent worktrees (gitignored): not Lane's source.
    "backups/**",
    ".claude/**",
  ],
});

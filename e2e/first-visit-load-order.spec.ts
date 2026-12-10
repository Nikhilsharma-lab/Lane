import { expect, test, type Page } from "./helpers/test";

import { cleanupTestWorkspace, seedTestRequest } from "./helpers/cleanup";
import { provisionAndSignIn } from "./helpers/auth";
import { skipUnlessProductionBuild } from "./helpers/production-build";
import { createTestUser, deleteTestUser } from "./helpers/test-user";

// Build 2 speed fix: the parts Build 2 loads lazily (the pressed state and fade, the popup's phone behaviour, the
// offline line, the discard prompt) wait for the page's `load` event and the first idle moment after it
// (src/lib/after-page-load.ts). Fetched earlier, they held `load` back on a slow phone until Next.js had started
// reading Request pages ahead, and those reads' code files held it back further (+2s on Impact).

/** Text that only each lazy part's script carries. */
const LAZY_PARTS = {
  "pressed state and fade": "loadingFeel",
  "popup phone behaviour": '"AdaptiveForm"',
  "offline line": "offline-guard-module",
  "discard prompt": "Discard what you typed",
} as const;

const PAGES = ["/", "/intake", "/impact", "/settings/profile?section=billing"];

// Slow 4G and a 4x slower processor, as the staging speed check's phone.
const PHONE_NET = {
  offline: false,
  latency: 150,
  downloadThroughput: (1.6 * 1024 * 1024) / 8,
  uploadThroughput: (750 * 1024) / 8,
};

// #545: on that link `next dev`'s code, compiled on first request and far larger, hasn't brought the lazy parts by the
// time a visit is read, so whether they waited for load is answered only on a production build.
const DEV_CODE = "`next dev`'s code is too large and too late on the phone's link to show the lazy parts";

type Timing = { load: number; idle: number; scripts: { name: string; start: number }[] };

/**
 * A cold visit to `path`: when `load` fired, when the page was first idle after it, and when each script started.
 * `arrived`, when given, is read again until it holds (or 30 s): the browser lists a script only once it has all of
 * it, which on the phone's link can take longer than the wait.
 */
async function coldVisit(page: Page, path: string, arrived?: (timing: Timing) => Promise<boolean>): Promise<Timing> {
  await page.goto(path, { waitUntil: "load", timeout: 60_000 });
  await expect
    .poll(
      () => page.evaluate(() => (window as unknown as { __loadOrder?: { idle?: number } }).__loadOrder?.idle ?? null),
      { timeout: 30_000 },
    )
    .not.toBeNull();
  // Whatever waits for idle has started by now.
  await page.waitForTimeout(1_500);
  let timing = await readTiming(page);
  if (arrived)
    await expect
      .poll(async () => arrived((timing = await readTiming(page))), { timeout: 30_000 })
      .toBe(true)
      .catch(() => undefined);
  return timing;
}

function readTiming(page: Page): Promise<Timing> {
  return page.evaluate(() => {
    const order = (window as unknown as { __loadOrder: { load: number; idle: number } }).__loadOrder;
    const scripts = performance
      .getEntriesByType("resource")
      .filter((entry) => /\.js(\?|$)/.test(entry.name))
      .map((entry) => ({ name: new URL(entry.name).pathname, start: entry.startTime }));
    return { load: order.load, idle: order.idle, scripts };
  });
}

/** Watches a cold visit from before Lane's first script: `load`, the first idle after it, and every script's body. */
async function watchColdVisits(page: Page) {
  // Registered before any of Lane's scripts, so this idle callback is the first one queued after `load`.
  await page.addInitScript(() => {
    const order: { load?: number; idle?: number } = {};
    (window as unknown as { __loadOrder: typeof order }).__loadOrder = order;
    addEventListener(
      "load",
      () => {
        order.load = performance.now();
        const idle = () => {
          order.idle = performance.now();
        };
        if (typeof window.requestIdleCallback === "function") requestIdleCallback(idle);
        else setTimeout(idle, 1);
      },
      { once: true },
    );
  });
  const bodies = new Map<string, Promise<string>>();
  page.on("response", (response) => {
    const url = new URL(response.url());
    if (/\/_next\/static\/.+\.js$/.test(url.pathname) && !bodies.has(url.pathname))
      bodies.set(
        url.pathname,
        response.text().catch(() => ""),
      );
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await cdp.send("Network.emulateNetworkConditions", PHONE_NET);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  return { bodies, done: () => cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 }) };
}

/** Each lazy part (by `markers`) whose script started on this visit, and those that started before the first idle after `load`. */
async function lazyStarts(
  path: string,
  timing: Timing,
  bodies: Map<string, Promise<string>>,
  markers: Record<string, string>,
) {
  const seen = new Set<string>(),
    early: string[] = [];
  for (const script of timing.scripts) {
    const body = await (bodies.get(script.name) ?? Promise.resolve(""));
    for (const [part, marker] of Object.entries(markers)) {
      if (!body.includes(marker)) continue;
      seen.add(part);
      if (script.start < timing.idle)
        early.push(
          `${path}: ${part} started ${Math.round(script.start - timing.load)}ms after load, before the first idle (${Math.round(timing.idle - timing.load)}ms after load)`,
        );
    }
  }
  return { seen, early };
}

test("on a cold first visit, Build 2's lazy parts wait for the page's load and the first idle moment after it", async ({
  page,
}) => {
  skipUnlessProductionBuild(DEV_CODE);
  test.setTimeout(420_000);
  const user = await createTestUser("load-order");
  try {
    await provisionAndSignIn(page, user, { name: "Load Order PM", workspaceName: "Lane E2E Load order", role: "pm" });
    for (let i = 0; i < 4; i++) await seedTestRequest(user.id, `Load order Request ${i + 1}`);

    const { bodies, done } = await watchColdVisits(page);
    const early: string[] = [];
    const seen = new Set<string>();
    for (const path of PAGES) {
      const result = await lazyStarts(path, await coldVisit(page, path), bodies, LAZY_PARTS);
      result.seen.forEach((part) => seen.add(part));
      early.push(...result.early);
    }
    await done();

    // The check means something only if the lazy parts did load on these visits.
    expect([...seen]).toEqual(
      expect.arrayContaining(["pressed state and fade", "popup phone behaviour", "offline line"]),
    );
    expect(early).toEqual([]);
  } finally {
    await cleanupTestWorkspace(user.id);
    await deleteTestUser(user.id);
  }
});

// The three tests below recreate a page drawn and usable while the browser still waits for something before `load`. It
// was Clerk's script when they were written, which came late on 2 in 5 of main's staging phone loads; Lane loads nothing
// from another site now (#400), so its own font is held instead. The page draws without it, and `load` waits for it.
const FONT = /\/_next\/static\/media\/[^/]+\.woff2$/;
async function holdFont(page: Page, ms: number) {
  await page.route(
    (url) => FONT.test(url.pathname),
    async (route) => {
      await new Promise((resolve) => setTimeout(resolve, ms));
      await route.continue();
    },
  );
}

// Build 3: on the Request page the "Iterations of this problem" list's code came in during hydration. When the page was
// drawn well before `load`, that held `load` back, so the popups' loads ahead came before it too: usable at 6.1-6.5s
// instead of about 4.2s.
const REQUEST_PAGE_LAZY_PARTS = { ...LAZY_PARTS, "Iterations list": "Not linked as Same problem now." } as const;

test("on a cold first visit to a Request drawn well before load, its lazy parts still wait for load and the first idle moment after it", async ({
  page,
}) => {
  skipUnlessProductionBuild(DEV_CODE);
  test.setTimeout(300_000);
  const user = await createTestUser("load-order-request");
  try {
    await provisionAndSignIn(page, user, {
      name: "Load Order PM",
      workspaceName: "Lane E2E Load order request",
      role: "pm",
    });
    const { id } = await seedTestRequest(user.id, "Load order Request page");
    const { bodies, done } = await watchColdVisits(page);
    await holdFont(page, 3_000);

    const path = `/requests/${id}`;
    const timing = await coldVisit(page, path);
    const { seen, early } = await lazyStarts(path, timing, bodies, REQUEST_PAGE_LAZY_PARTS);
    await done();
    expect(timing.load, "load waited for the held font").toBeGreaterThan(3_000);

    // The check means something only if the Iterations list's code did load on this visit.
    expect([...seen]).toContain("Iterations list");
    expect(early).toEqual([]);
  } finally {
    await cleanupTestWorkspace(user.id);
    await deleteTestUser(user.id);
  }
});

// Build 3: Next's links read the pages they point at ahead (viewport prefetch) as soon as they are on screen. When the
// Requests list was drawn well before `load` (about 1 in 15 staging phone loads), those reads, and the Request page code
// their answers bring, came before it and held it back. Lane's links now wait for load and the first idle moment after
// it (src/components/link.tsx).
test("on a cold first visit to the Requests list drawn well before load, its links read their pages ahead only after load and the first idle moment after it", async ({
  page,
}) => {
  skipUnlessProductionBuild("`next dev` reads no page ahead");
  test.setTimeout(300_000);
  const user = await createTestUser("load-order-links");
  try {
    await provisionAndSignIn(page, user, {
      name: "Load Order PM",
      workspaceName: "Lane E2E Load order links",
      role: "pm",
    });
    for (let i = 0; i < 3; i++) await seedTestRequest(user.id, `Load order link Request ${i + 1}`);
    const { done } = await watchColdVisits(page);
    await holdFont(page, 3_000);

    const timing = await coldVisit(page, "/");
    const reads = await page.evaluate(() =>
      performance
        .getEntriesByType("resource")
        .filter((entry) => /[?&]_rsc=/.test(entry.name))
        .map((entry) => ({ path: new URL(entry.name).pathname, start: entry.startTime })),
    );
    await done();
    expect(timing.load, "load waited for the held font").toBeGreaterThan(3_000);

    // The check means something only if the links did read ahead on this visit (a Request row's page among them).
    expect(reads.map((read) => read.path)).toEqual(expect.arrayContaining([expect.stringMatching(/^\/requests\//)]));
    const early = reads
      .filter((read) => read.start < timing.idle)
      .map(
        (read) =>
          `${read.path} read ahead ${Math.round(read.start - timing.load)}ms after load, before the first idle (${Math.round(timing.idle - timing.load)}ms after load)`,
      );
    expect(early).toEqual([]);
  } finally {
    await cleanupTestWorkspace(user.id);
    await deleteTestUser(user.id);
  }
});

// Build 3 leftovers: the search pane with the ⌘K palette, and the New Request form, were loaded ahead on an idle
// callback with a 3-4 s deadline. Idle comes early while a page waits on the network, and the deadline fires anyway,
// so when `load` was slow to come both came before it: about 160 KB on the phone's link, and the page usable about
// 1 s later (5 of 8 live phone loads of Settings → Profile). They now wait for load and the first idle after it, as
// every other lazy part does. The font is held past both deadlines here, so `load` comes late every time.
const SHELL_LAZY_PARTS = {
  "search pane and ⌘K palette": "Find an action or place",
  "New Request form": "Your Request is ready to review.",
} as const;

test("on a cold first visit drawn long before load, search, the palette and the New Request form load ahead only after load and the first idle moment after it", async ({
  page,
}) => {
  test.setTimeout(300_000);
  const user = await createTestUser("load-order-shell");
  try {
    await provisionAndSignIn(page, user, {
      name: "Load Order PM",
      workspaceName: "Lane E2E Load order shell",
      role: "pm",
    });
    await seedTestRequest(user.id, "Load order shell Request");
    const { bodies, done } = await watchColdVisits(page);
    await holdFont(page, 6_000);

    const early: string[] = [];
    const seen = new Set<string>();
    const expected: Record<string, string[]> = {
      "/": Object.keys(SHELL_LAZY_PARTS),
      "/settings/profile": ["search pane and ⌘K palette"],
    };
    for (const path of ["/", "/settings/profile"]) {
      const arrived = async (timing: Timing) => {
        const { seen } = await lazyStarts(path, timing, bodies, SHELL_LAZY_PARTS);
        return expected[path].every((part) => seen.has(part));
      };
      const timing = await coldVisit(page, path, arrived);
      expect(timing.load, `${path}: load waited for the held font`).toBeGreaterThan(6_000);
      const result = await lazyStarts(path, timing, bodies, SHELL_LAZY_PARTS);
      result.seen.forEach((part) => seen.add(`${path}: ${part}`));
      early.push(...result.early);
    }
    await done();

    // The check means something only if they were loaded ahead on these visits.
    expect([...seen]).toEqual(
      expect.arrayContaining([
        "/: search pane and ⌘K palette",
        "/: New Request form",
        "/settings/profile: search pane and ⌘K palette",
      ]),
    );
    expect(early).toEqual([]);
  } finally {
    await cleanupTestWorkspace(user.id);
    await deleteTestUser(user.id);
  }
});

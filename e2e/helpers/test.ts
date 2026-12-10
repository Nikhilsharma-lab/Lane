import { test as base, type BrowserContext, type Page } from "@playwright/test";

export { expect } from "@playwright/test";
export type { Browser, BrowserContext, Locator, Page, Request, Route, TestInfo } from "@playwright/test";

/**
 * #552: a render loop threw React's "Maximum update depth exceeded", the root error screen took the workspace, and
 * the spec failed later on an unrelated timeout. These lines mean the workspace crashed; a production build's React
 * names the loop by number.
 */
const CRASH = /Maximum update depth exceeded|Minified React error #185\b|Lane could not render the workspace/;

/**
 * Lane's `test`, which every spec imports instead of Playwright's (lint enforces it). It watches each browser context
 * the test uses, the ones it makes with `browser.newContext()` included, and fails the test with the crash itself when
 * a page logs or throws one of the lines above. That page closes at once, so a step waiting on it fails with the crash
 * as its reason instead of a timeout.
 */
export const test = base.extend<{ workspaceCrashAllowed: boolean; crashTripwire: (context: BrowserContext) => void }>({
  // For a spec that shows the root error screen on purpose.
  workspaceCrashAllowed: [false, { option: true }],
  crashTripwire: [
    async ({ browser, workspaceCrashAllowed }, provide) => {
      const crashes = new Set<string>();
      const watched = new WeakSet<BrowserContext>();
      const crashed = (page: Page | null, text: string) => {
        if (workspaceCrashAllowed || !CRASH.test(text)) return;
        const line = (text.split("\n").find((part) => CRASH.test(part)) ?? text).trim().slice(0, 400);
        const report = `The workspace crashed on ${page?.url() ?? "a page"}: "${line}"`;
        if (crashes.has(report)) return;
        crashes.add(report);
        void page?.close({ reason: report }).catch(() => {});
      };
      const watch = (context: BrowserContext) => {
        if (watched.has(context)) return;
        watched.add(context);
        context.on("console", (message) => crashed(message.page(), message.text()));
        context.on("weberror", (error) => crashed(error.page(), error.error().message));
      };
      // The browser outlives the test, so its newContext is wrapped only while the test runs.
      const newContext = browser.newContext;
      browser.newContext = async (...options) => {
        const context = await newContext.apply(browser, options);
        watch(context);
        return context;
      };
      try {
        await provide(watch);
      } finally {
        browser.newContext = newContext;
      }
      if (crashes.size) throw new Error([...crashes].join("\n"));
    },
    { auto: true },
  ],
  // The default context comes through browser.newContext too; watching it here doesn't rely on that.
  context: async ({ context, crashTripwire }, provide) => {
    crashTripwire(context);
    await provide(context);
  },
});

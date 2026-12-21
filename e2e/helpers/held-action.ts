import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { runningActionManifestPath } from "./server-action-identity";

/** The compiled id of one server action in the app this checkout's Playwright config launched. */
export async function compiledActionId(filename: string, exportedName: string) {
  const manifest: { node: Record<string, { filename?: string; exportedName?: string }> } = JSON.parse(
    await readFile(runningActionManifestPath(), "utf8"),
  );
  const [id] =
    Object.entries(manifest.node).find(
      ([, item]) => item.filename === filename && item.exportedName === exportedName,
    ) ?? [];
  if (!id) throw new Error(`No compiled ${exportedName} in ${filename}`);
  return id;
}

/**
 * The id of a server action the page has loaded, read from the page's own scripts, where the build names each action
 * by its export: `createServerReference("<id>", …, "pickUpRequest")`. Each build salts its ids, so a local manifest's
 * never match a hosted app's; this reads no build file, so it finds Lane Staging's too. Fails unless exactly one
 * loaded action has that name.
 */
export async function loadedActionId(page: Page, exportedName: string) {
  const ids = await page.evaluate(async (name) => {
    const scripts = new Set([...document.scripts].map((script) => script.src).filter(Boolean));
    for (const entry of performance.getEntriesByType("resource"))
      if (new URL(entry.name).pathname.endsWith(".js")) scripts.add(entry.name);
    const reference = new RegExp(`createServerReference[^(]*\\(\\s*"([0-9a-f]+)"[^)]*?"${name}"\\s*\\)`, "g");
    const found = new Set<string>();
    for (const script of scripts) {
      if (new URL(script).origin !== location.origin) continue;
      for (const match of (await (await fetch(script)).text()).matchAll(reference)) found.add(match[1]);
    }
    return [...found];
  }, exportedName);
  if (ids.length !== 1) throw new Error(`Expected one loaded server action named ${exportedName}, found ${ids.length}`);
  return ids[0];
}

/**
 * #279: holds the page's next call of one server action until `release`, then sends it on unchanged, so a check can
 * see what the page shows before the server has answered. Only that action is held; the page's reads go through.
 */
export async function holdNextAction(page: Page, filename: string, exportedName: string, path = "**/requests/**") {
  const action = await compiledActionId(filename, exportedName);
  const released = Promise.withResolvers<void>();
  const seen = Promise.withResolvers<void>();
  const sent = Promise.withResolvers<void>();
  let claimed = false;
  const handler: Parameters<Page["route"]>[1] = async (route) => {
    if (claimed || route.request().method() !== "POST" || route.request().headers()["next-action"] !== action)
      return route.fallback();
    claimed = true;
    seen.resolve();
    await released.promise;
    await route.continue().finally(() => sent.resolve());
  };
  // Only the Request page's own posts.
  await page.route(path, handler);
  return {
    seen: seen.promise,
    // Its route stays, passing everything on: taking a route off can lose a request the page sends that moment (helpers/action-response.ts).
    async release() {
      released.resolve();
      await sent.promise;
    },
  };
}

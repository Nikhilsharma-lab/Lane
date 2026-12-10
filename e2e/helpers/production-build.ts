import { servesProductionBuild } from "./safety";
import { test } from "./test";

/**
 * #545: some checks mean something only on a production build. `next dev` reads no page ahead (Next prefetches only
 * in production), so no loading boundary arrives early either; it compiles each file on its first request, sends
 * larger code split differently, names a lazy part's file differently on the server and in the browser, and keeps
 * only the sRGB fallback of a wide-gamut colour in its CSS. A check of loading ahead, load order, layout shift or a
 * painted colour fails there however Lane behaves. It runs against `next start` (LANE_E2E_START=1) or Lane Staging,
 * and `next dev` skips it, saying why. docs/agents/local-browser-checks.md §7.
 */
export { servesProductionBuild };

const skipReason = (why: string) => `needs a production build (LANE_E2E_START=1): ${why}`;

/** Call first in a test whose every check needs a production build. */
export function skipUnlessProductionBuild(why: string) {
  test.skip(!servesProductionBuild(), skipReason(why));
}

/** A step that needs a production build: it runs there, and shows as skipped under `next dev`. */
export function productionBuildStep(title: string, why: string, body: () => Promise<void>): Promise<void> {
  return servesProductionBuild() ? test.step(title, body) : test.step.skip(`${title} (${skipReason(why)})`, body);
}

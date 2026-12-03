import { expect, type APIResponse, type Locator, type Page, type Request, type Route } from "@playwright/test";
import { nextActionResponse } from "./action-response";
import { chooseJourneyMore, journey, journeyPopup } from "./journey";

function hasJourneyArguments(request: Request, requestId: string, orgId: string) {
  if (request.method() !== "POST" || !request.headers()["next-action"]) return false;
  try {
    const args: unknown = JSON.parse(request.postData() ?? "null");
    return (
      Array.isArray(args) &&
      args.length === 2 &&
      args[0] === requestId &&
      typeof args[1] === "object" &&
      args[1] !== null &&
      args[1].orgId === orgId
    );
  } catch {
    return false;
  }
}

/** Discover the compiled read from a real response, never a checked-in action ID. */
export async function observeJourneyReads(page: Page, requestId: string, orgId: string) {
  // Finish leaving the previous document before listening: a same-URL reload
  // can otherwise capture its in-flight read, whose CDP response body is gone.
  await page.goto("about:blank");
  const initial = await nextActionResponse(page, (request) => hasJourneyArguments(request, requestId, orgId));
  await page.goto(`/requests/${requestId}`);
  const response = await initial.delivered();
  expect(response.ok).toBe(true);
  const body = response.body;
  // The two standalone reads have the same arguments. Only the combined action
  // returns both projections and the shared roster state in one Flight response.
  expect(body).toContain('"release":');
  expect(body).toContain('"outcome":');
  expect(body).toContain('"rosterUnavailable":');
  // The read is on the page: the outline's loading line has gone.
  await expect(journey(page).getByText("Loading journey…", { exact: true })).toHaveCount(0);
  const actionId = response.request.headers()["next-action"];
  const matches = (request: Request) =>
    request.headers()["next-action"] === actionId && hasJourneyArguments(request, requestId, orgId);
  let count = 0;
  const record = (request: Request) => {
    if (matches(request)) count++;
  };
  page.on("request", record);
  return {
    matches,
    count: () => count,
    stop: () => page.off("request", record),
    async focusRefresh() {
      const before = count;
      const next = await nextActionResponse(page, matches);
      await dispatchWindowReturn(page);
      expect((await next.delivered()).ok).toBe(true);
      await page.waitForTimeout(300);
      expect(count).toBe(before + 1);
    },
  };
}
export type JourneyReads = Awaited<ReturnType<typeof observeJourneyReads>>;

/** Exercise the window-return handler; this does not impersonate an OS focus event. */
export async function dispatchWindowReturn(page: Page) {
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
}

export async function expectOpenFormSurvivesReturn(page: Page, reads: JourneyReads, field: Locator, value: string) {
  await field.focus();
  const before = reads.count();
  await dispatchWindowReturn(page);
  // A bounded observation window catches accidental reads; the callers first
  // establish a successful closed-form refresh as the positive control.
  await page.waitForTimeout(300);
  expect(reads.count()).toBe(before);
  await expect(field).toHaveValue(value);
  await expect(field).toBeFocused();
  // A modal Journey popup hides the Journey from the accessibility tree; read it by its id.
  await expect(page.locator("#journey [role=alert]")).toHaveCount(0);
}

/** Delay delivery, not execution: the response and saved facts remain real. */
export async function holdNextJourneyRead(page: Page, reads: JourneyReads) {
  let claimed = false;
  let response: APIResponse | undefined;
  let failure: unknown;
  let finished = false;
  const delivery = Promise.withResolvers<void>();
  const handler = async (route: Route) => {
    if (claimed || !reads.matches(route.request())) return route.continue();
    claimed = true;
    try {
      response = await route.fetch();
      await delivery.promise;
      await route.fulfill({ response });
    } catch (error) {
      failure = error;
    } finally {
      finished = true;
    }
  };
  await page.route("**/requests/**", handler);
  return {
    async received() {
      await expect.poll(() => Boolean(response) || Boolean(failure), { timeout: 30_000 }).toBe(true);
      if (failure) throw failure;
      if (!response) throw new Error("The held Journey read did not return a response.");
      expect(response.ok()).toBe(true);
      return response.text();
    },
    async deliver() {
      delivery.resolve();
      // Fulfilled means the page was handed the whole held response (nextActionResponse explains why the browser's
      // own record of it isn't read).
      await expect.poll(() => finished, { timeout: 30_000 }).toBe(true);
      if (failure) throw failure;
      // Give React a turn to apply (or reject) the actual delivered response.
      await page.waitForTimeout(300);
    },
    async stop() {
      delivery.resolve();
      await page.unroute("**/requests/**", handler);
    },
  };
}

export async function saveReleaseCorrection(page: Page, evidence: string) {
  const panel = journey(page);
  await chooseJourneyMore(page, "Correct release");
  // #277: the form opens in its Journey popup.
  const form = journeyPopup(page, "Correct release");
  await form.getByLabel("Release evidence", { exact: true }).fill(evidence);
  await form.getByLabel("Correction reason").fill("Acceptance: corrected exposure evidence in another tab");
  await form.getByRole("checkbox", { name: "The agreed audience received this work" }).check();
  await form.getByRole("button", { name: "Save correction", exact: true }).press("Enter");
  await expect(panel.getByText(`Evidence: ${evidence}`, { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(panel.getByRole("heading", { name: "Journey", exact: true })).toBeFocused();
}

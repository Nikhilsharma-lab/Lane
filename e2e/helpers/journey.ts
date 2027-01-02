import { expect, type Locator, type Page } from "@playwright/test";
import { IS_IT_LIVE_COPY } from "../../src/components/requests/is-it-live";

// #127 journey helpers: the "Is it live?" prompt after Mark Done (#135), the
// Request page's Activity stream and the reader's step after it (#134, #721).

/** The "Is it live?" question, asked after a successful single-Request Mark Done. */
export const isItLivePrompt = (page: Page) => page.getByRole("dialog", { name: IS_IT_LIVE_COPY.title, exact: true });

/** The prompt's release step, after "Yes, record release". */
export const isItLiveRelease = (page: Page) =>
  page.getByRole("dialog", { name: IS_IT_LIVE_COPY.releaseTitle, exact: true });

/** A Journey action's popup (#277), titled with the action's name. */
export const journeyPopup = (page: Page, title: string) => page.getByRole("dialog", { name: title, exact: true });

/** #721: the Request's Activity section: the stream, oldest first, then the reader's step's actions and its forms. */
export const activitySection = (page: Page | Locator) => page.getByRole("region", { name: "Activity", exact: true });

/** The stream's rows (what happened and the comments), oldest first. */
export const streamRows = (page: Page | Locator) =>
  activitySection(page)
    .getByRole("list", { name: "What happened and what was said", exact: true })
    .getByRole("listitem");

/** The stream's row that says `text` ("picked it up", "Release recorded"), the newest first if several do. */
export const streamRow = (page: Page | Locator, text: string | RegExp) =>
  streamRows(page).filter({ hasText: text }).last();

/** The reader's step's actions after the stream: only what they can take now, the rarer ones behind More. */
export const stepActions = (page: Page | Locator) => activitySection(page).locator("[data-activity-step]");

/** The stage's words, as the meta line under the title starts ("Measuring until 1 Nov …", "Closed without a result"). */
export type StageWords = "Open" | "In progress" | "Done" | "Measuring" | "Closed";
/** Where the Request is on its journey, as the meta line under the title says it in words. */
export const expectStage = (scope: Page | Locator, stage: StageWords, timeout = 20_000) =>
  expect(scope.locator('[data-detail-meta="stage"]').first()).toHaveText(new RegExp(`^${stage}( |$)`), { timeout });

/** Asserts the question and its copy, then answers it. */
export async function answerIsItLive(page: Page, answer: "not yet" | "yes") {
  const prompt = isItLivePrompt(page);
  await expect(prompt).toBeVisible({ timeout: 20_000 });
  await expect(prompt).toContainText(/ is Done\. Has the agreed audience received it\?/);
  await expect(prompt.getByText(IS_IT_LIVE_COPY.endsUndo, { exact: true })).toBeVisible();
  const button = answer === "yes" ? IS_IT_LIVE_COPY.yes : IS_IT_LIVE_COPY.notYet;
  await prompt.getByRole("button", { name: button, exact: true }).click();
  if (answer === "not yet") await expect(prompt).toHaveCount(0);
}

/** Records today's release in the prompt's release step and waits for its confirmation. */
export async function recordReleaseInPrompt(page: Page, evidence: string) {
  const form = isItLiveRelease(page);
  // #277: the release date starts as today, in the browser's own zone.
  const today = await page.evaluate(() =>
    new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date()),
  );
  await expect(form.getByRole("button", { name: "Release date", exact: true })).toContainText(today);
  await expect(form.getByText(IS_IT_LIVE_COPY.endsUndo, { exact: true })).toBeVisible();
  // The helper's measured plan (current 62%) requires the value before release, in its unit; it starts there.
  await expect(form.getByLabel("Value before release (%)", { exact: true })).toHaveValue("62");
  await form.getByLabel("Release evidence", { exact: true }).fill(evidence);
  await form.getByRole("checkbox", { name: "The agreed audience received this work" }).check();
  await form.getByRole("button", { name: "Mark as released", exact: true }).click();
  await expect(form).toHaveCount(0);
  await expect(page.getByRole("region", { name: /^Messages/ })).toContainText("Release recorded");
}

/** #278: a step's less common actions sit behind its "More" button. Opens the menu and chooses one. */
export async function chooseJourneyMore(page: Page, name: string) {
  await stepActions(page).getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menu", { name: "More", exact: true }).getByRole("menuitem", { name, exact: true }).click();
}

/**
 * #277: picks the earliest day the release date picker offers (the pickup day in the viewer's zone): opens its calendar,
 * pages back past it (the calendar stops at its earliest day) and chooses that day.
 */
export async function pickEarliestReleaseDay(page: Page, form: Locator) {
  await form.getByRole("button", { name: "Release date", exact: true }).click();
  const calendar = form.getByRole("dialog", { name: "Release date calendar", exact: true });
  await expect(calendar).toBeVisible();
  for (let i = 0; i < 4; i++) await page.keyboard.press("PageUp");
  await page.keyboard.press("Enter");
  await expect(calendar).toHaveCount(0);
}

/**
 * #625 UI (spec #620, "Unsubscribing"): every state of the page an email's turn-off link opens, in #620's words,
 * with the Slack clause only while Slack is connected, and Turn off notifications pressed through the page's own
 * controller. Static markup, no DOM; the server's answers are stand-ins (seam 1 covers them for real).
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MotionFeatures } from "@/components/motion/motion-features";
import { OfflineError } from "@/lib/offline-error";
import type { UnsubscribeScreen } from "@/lib/unsubscribe";
import { buttonsIn, markupWords, withoutHidden } from "@/test/exposed-markup";
import type { UnsubscribeFlow } from "./unsubscribe-flow";
import { UnsubscribeView } from "./unsubscribe-view";

const held = vi.hoisted(() => ({ flow: null as UnsubscribeFlow | null }));
vi.mock("./unsubscribe-flow", async (importActual) => {
  const actual = await importActual<typeof import("./unsubscribe-flow")>();
  return {
    ...actual,
    createUnsubscribeFlow: (...args: Parameters<typeof actual.createUnsubscribeFlow>) =>
      (held.flow ??= actual.createUnsubscribeFlow(...args)),
  };
});

// The longest a name and an address are likely to get (the #616 prototype's worst case).
const EMAIL = "priyanka.raghunathan-oconnell@acme-design-studio.co.uk";
const WORKSPACE = "Acme Design Systems & Research (EMEA)";
const SETTINGS = "/settings/profile?section=notifications";
const STILL_SENDS = "Your Inbox in Lane still shows everything, and sign-in codes and invitations still come by email.";
const confirm = (slack: boolean): UnsubscribeScreen => ({
  screen: "confirm",
  token: "signed.token",
  workspace: WORKSPACE,
  address: EMAIL,
  slack,
});
const done = (slack: boolean): UnsubscribeScreen => ({ screen: "done", workspace: WORKSPACE, address: EMAIL, slack });

beforeEach(() => {
  held.flow = null;
});

function draw(opened: UnsubscribeScreen, send: (token: string) => Promise<UnsubscribeScreen> = vi.fn()) {
  const html = withoutHidden(
    renderToStaticMarkup(
      createElement(MotionFeatures, null, createElement(UnsubscribeView, { opened, turnOff: send })),
    ),
  ).replace(/<!--.*?-->/g, "");
  const card = /<section\b[^>]*>([\s\S]*)<\/section>/.exec(html)?.[1] ?? "";
  return {
    title: markupWords(/<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(card)?.[1] ?? ""),
    words: markupWords(card),
    buttons: buttonsIn(card).map((button) => button.name),
    links: [...card.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)].map(([, href, inner]) => [
      markupWords(inner),
      href.replaceAll("&amp;", "&"),
    ]),
  };
}
const text = (words: string) => words.replaceAll("&", "&amp;");

describe("the confirm page", () => {
  it("asks first, naming the address, the workspace and what still comes, without Slack", () => {
    const page = draw(confirm(false));
    expect(page.title).toBe(text(`Turn off notifications from ${WORKSPACE}?`));
    expect(page.words).toBe(
      text(
        `Turn off notifications from ${WORKSPACE}? Lane will stop emailing ${EMAIL} about Requests in ${WORKSPACE}. ${STILL_SENDS} Turn off notifications Choose what to get instead`,
      ),
    );
    expect(page.buttons).toEqual(["Turn off notifications"]);
    expect(page.links).toEqual([["Choose what to get instead", SETTINGS]]);
  });

  it("adds the Slack clause while Slack is connected", () => {
    expect(draw(confirm(true)).words).toContain(
      text(
        `Lane will stop emailing ${EMAIL} about Requests in ${WORKSPACE}, and stop sending you Slack messages about them. ${STILL_SENDS}`,
      ),
    );
  });
});

describe("the other states", () => {
  it.each([
    [
      "done, without Slack",
      done(false),
      `Notifications from ${WORKSPACE} are off Lane has stopped emailing ${EMAIL} about Requests in ${WORKSPACE}. ${STILL_SENDS} Change this in Settings`,
    ],
    [
      "done, with Slack",
      done(true),
      `Notifications from ${WORKSPACE} are off Lane has stopped emailing ${EMAIL} about Requests in ${WORKSPACE}, and stopped sending you Slack messages about them. ${STILL_SENDS} Change this in Settings`,
    ],
    [
      "a link that doesn't work",
      { screen: "broken" } as const,
      "This link doesn’t work Sign in to Lane to change your notifications in Settings.",
    ],
    [
      "no longer in the workspace",
      { screen: "left", workspace: WORKSPACE } as const,
      `You’re no longer in ${WORKSPACE} Lane sends you nothing about its Requests.`,
    ],
  ])("%s", (_, screen, words) => {
    const page = draw(screen);
    expect(page.words).toBe(text(words));
    expect(page.buttons).toEqual([]);
  });

  it("leads from done to Settings → Notifications", () => {
    expect(draw(done(false)).links).toEqual([["Change this in Settings", SETTINGS]]);
  });
});

describe("Turn off notifications", () => {
  it("sends the link's token and shows the server's answer", async () => {
    const send = vi.fn(async () => done(true));
    draw(confirm(true), send);
    await held.flow!.turnOff();
    expect(send).toHaveBeenCalledExactlyOnceWith("signed.token");
    expect(draw(confirm(true), send).title).toBe(text(`Notifications from ${WORKSPACE} are off`));
  });

  it.each([
    ["a call that never answers", new Error("Failed to fetch"), "Couldn’t save your choice. Try again."],
    ["an offline browser", new OfflineError(), "You’re offline. Try again once you’re back online."],
  ])("keeps the question and says why, after %s", async (_, thrown, line) => {
    const send = vi.fn(async () => {
      throw thrown;
    });
    draw(confirm(false), send);
    await held.flow!.turnOff();
    const page = draw(confirm(false), send);
    expect(page.title).toBe(text(`Turn off notifications from ${WORKSPACE}?`));
    expect(page.words).toContain(line);
    expect(page.buttons).toEqual(["Turn off notifications"]);
  });
});

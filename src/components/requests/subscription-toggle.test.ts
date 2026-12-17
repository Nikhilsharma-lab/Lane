import { describe, expect, it } from "vitest";
import { runOptimistic, type OptimisticDeps } from "./use-optimistic-action";
import { subscriptionToggle } from "./subscription-toggle";

/** #621: Subscribe and Unsubscribe change at once, and go back with a message when the server refuses. */
function app(initial: boolean, answer: (subscribed: boolean) => Promise<unknown>) {
  const shown: boolean[] = [];
  const messages: string[] = [];
  const deps: OptimisticDeps = {
    overlay: null,
    refresh: () => {},
    notifyError: (message) => messages.push(message),
    offline: () => false,
  };
  const toggle = subscriptionToggle(initial, {
    show: (subscribed) => shown.push(subscribed),
    send: (subscribed) =>
      runOptimistic(deps, { id: "subscription", run: () => answer(subscribed), refreshOnError: false }),
  });
  return { toggle, shown, messages };
}

describe("the Subscribe button", () => {
  it("shows the new state at once and keeps it once saved", async () => {
    const a = app(false, async (subscribed) => ({ success: true, subscribed }));
    const saving = a.toggle.toggle();
    expect(a.shown).toEqual([true]);
    await saving;
    expect(a.shown).toEqual([true]);
    expect(a.toggle.subscribed()).toBe(true);
    expect(a.messages).toEqual([]);
  });

  it("goes back, with the server's reason, when the save is refused", async () => {
    const a = app(true, async () => ({ error: "Request not found." }));
    await a.toggle.toggle();
    expect(a.shown).toEqual([false, true]);
    expect(a.toggle.subscribed()).toBe(true);
    expect(a.messages).toEqual(["Request not found."]);
  });

  it("goes back when the call fails outright", async () => {
    const a = app(false, async () => {
      throw new Error("network");
    });
    await a.toggle.toggle();
    expect(a.shown).toEqual([true, false]);
    expect(a.messages).toHaveLength(1);
  });

  it("lets the latest press own the button", async () => {
    const answers: ((value: unknown) => void)[] = [];
    const a = app(false, () => new Promise((resolve) => answers.push(resolve)));
    const first = a.toggle.toggle();
    const second = a.toggle.toggle();
    await new Promise((resolve) => setTimeout(resolve, 0));
    answers[0]({ error: "Couldn’t save. Try again." });
    answers[1]({ success: true, subscribed: false });
    await Promise.all([first, second]);
    expect(a.toggle.subscribed()).toBe(false);
    expect(a.shown.at(-1)).toBe(false);
  });

  it("follows the saved state when the page reads it again", () => {
    const a = app(false, async () => ({ success: true }));
    a.toggle.sync(true);
    expect(a.toggle.subscribed()).toBe(true);
    expect(a.shown).toEqual([true]);
  });
});

/**
 * #621: the Subscribe button's state, apart from React so its rules can be checked on their own. A press shows the
 * new state at once and sends it; a refusal or a failed call puts back the last saved state (the sender shows the
 * reason). The latest press owns the button, and a fresh read of the page moves it to the saved state.
 */
export function subscriptionToggle(
  initial: boolean,
  deps: {
    show: (subscribed: boolean) => void;
    send: (subscribed: boolean) => Promise<{ status: "success" | "error" | "skipped" }>;
  },
) {
  let confirmed = initial;
  let shown = initial;
  let turn = 0;
  const show = (subscribed: boolean) => {
    shown = subscribed;
    deps.show(subscribed);
  };
  return {
    subscribed: () => shown,
    async toggle() {
      const mine = ++turn;
      const next = !shown;
      show(next);
      const outcome = await deps.send(next);
      if (mine !== turn) return;
      if (outcome.status === "success") confirmed = next;
      else show(confirmed);
    },
    sync(saved: boolean) {
      confirmed = saved;
      if (shown !== saved) show(saved);
    },
  };
}

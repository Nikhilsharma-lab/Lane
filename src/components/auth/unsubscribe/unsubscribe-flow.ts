import { NOTIFICATION_SAVE_FAILED } from "@/lib/delivery-preference-rules";
import { thrownMessage } from "@/lib/failure-messages";
import type { UnsubscribeScreen } from "@/lib/unsubscribe";

/** What the unsubscribe page shows: its screen, whether Turn off is on its way, and why the last one failed. */
export type UnsubscribeState = { screen: UnsubscribeScreen; pending: boolean; failure: string | null };

export type UnsubscribeFlow = {
  subscribe: (listener: () => void) => () => void;
  snapshot: () => UnsubscribeState;
  turnOff: () => Promise<void>;
};

/**
 * #625: the page's one change. Turn off notifications sends the link's token and shows the screen the server
 * answers (done, or a link that stopped working, or a workspace left since). A call that never answers keeps the
 * question with Settings' failed-save line, so the person can press again.
 */
export function createUnsubscribeFlow(
  opened: UnsubscribeScreen,
  send: (token: string) => Promise<UnsubscribeScreen>,
): UnsubscribeFlow {
  let state: UnsubscribeState = { screen: opened, pending: false, failure: null };
  const listeners = new Set<() => void>();
  const set = (next: Partial<UnsubscribeState>) => {
    state = { ...state, ...next };
    for (const listener of listeners) listener();
  };
  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    snapshot: () => state,
    turnOff: async () => {
      const { screen, pending } = state;
      if (screen.screen !== "confirm" || pending) return;
      set({ pending: true, failure: null });
      try {
        set({ screen: await send(screen.token), pending: false });
      } catch (thrown) {
        set({ pending: false, failure: thrownMessage(thrown, NOTIFICATION_SAVE_FAILED) });
      }
    },
  };
}

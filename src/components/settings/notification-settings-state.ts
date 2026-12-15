import { callAction } from "@/lib/action-call";
import type { DeliveryChoice, NotificationChannel } from "@/lib/delivery-preference-rules";
import { NOTIFICATION_SAVE_FAILED } from "@/lib/delivery-preference-rules";
import { createExternalStore } from "@/lib/external-store";
import { thrownMessage } from "@/lib/failure-messages";

/** What the page changes: Where (Off when notifications aren't allowed), where turning them on returns, All activity. */
export type NotificationChoices = { where: DeliveryChoice; returnChannel: NotificationChannel; allActivity: boolean };
type Answer = Promise<{ error?: string; success?: boolean }>;
export type NotificationSaves = {
  allow: (allowed: boolean) => Answer;
  channel: (channel: NotificationChannel) => Answer;
  allActivity: (on: boolean) => Answer;
};
/** The row a failed save is shown on. */
export type NotificationRow = "allow" | "sendTo" | "allActivity";
export type NotificationSettingsState = NotificationChoices & {
  failed: { row: NotificationRow; message: string } | null;
};

/**
 * #624: Settings → Notifications' choices, outside React so a test can flip them. Each change shows at once and is
 * saved on its own; a failure puts back what the server last confirmed and says why on its row. Allow notifications
 * and Send to both change Where, so the latest of them owns it; All activity has its own turn.
 */
export function createNotificationSettings(initial: NotificationChoices, save: NotificationSaves) {
  const store = createExternalStore<NotificationSettingsState>({ ...initial, failed: null });
  const confirmed = { ...initial };
  const turns = { where: 0, allActivity: 0 };

  async function change(
    turn: keyof typeof turns,
    row: NotificationRow,
    next: Partial<NotificationChoices>,
    run: () => Answer,
  ) {
    const mine = ++turns[turn];
    store.set({ ...store.get(), ...next, failed: null });
    let message: string | null = null;
    try {
      const result = await callAction(run);
      if (result.error || !result.success) message = result.error || NOTIFICATION_SAVE_FAILED;
    } catch (thrown) {
      message = thrownMessage(thrown, NOTIFICATION_SAVE_FAILED);
    }
    // A later change of the same setting owns the screen.
    if (mine !== turns[turn]) return;
    const keys = Object.keys(next) as (keyof NotificationChoices)[];
    if (message === null) {
      for (const key of keys) Object.assign(confirmed, { [key]: next[key] });
      return;
    }
    const back = Object.fromEntries(keys.map((key) => [key, confirmed[key]]));
    store.set({ ...store.get(), ...back, failed: { row, message } });
  }

  return {
    get: store.get,
    subscribe: store.subscribe,
    /** Allow notifications: off is Where Off; on returns to the channel they last went by. */
    allow(allowed: boolean) {
      const { returnChannel } = store.get();
      return change("where", "allow", { where: allowed ? returnChannel : "off" }, () => save.allow(allowed));
    },
    /** Send to: Email or Slack DM, which turning notifications back on will return to. */
    sendTo(channel: NotificationChannel) {
      return change("where", "sendTo", { where: channel, returnChannel: channel }, () => save.channel(channel));
    },
    allActivity(on: boolean) {
      return change("allActivity", "allActivity", { allActivity: on }, () => save.allActivity(on));
    },
  };
}
export type NotificationSettingsControl = ReturnType<typeof createNotificationSettings>;

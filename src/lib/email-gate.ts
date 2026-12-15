import type { EmailPause } from "./email-pause";
import { isResendRefusal, type Messenger, type SendResult } from "./messenger";

/** What the gate reads from a delivery run. */
type GatedRun = { now: Date; messenger: Messenger; emailPause: EmailPause };

/**
 * Whether this run's digests go. Auth email and notification email share Resend Free's sends (#333 Q7), so once Resend
 * refuses a send, notification email gives way until the pause ends. Only a real sender is held: the recording stand-in
 * records "would send" as before, and the pause is never read.
 */
export type EmailGate = {
  /** True when a digest must hold. Once one holds, the rest of the run's digests hold too. */
  held(): Promise<boolean>;
  /** Records the pause when Resend refused this send. */
  settle(result: SendResult): Promise<void>;
};

export function emailGateOf(run: GatedRun): EmailGate {
  const sending = run.messenger.outcome === "sent";
  let paused = false;
  let heldLogged = false;
  /** Holds this digest, logging the pause on the run's first hold only. */
  const holdLoggingOnce = () => {
    if (!heldLogged) console.info("[notifications] Notification email is paused for today; digests held");
    heldLogged = true;
    return true;
  };
  return {
    async held() {
      if (!sending) return false;
      if (paused) return holdLoggingOnce();
      try {
        paused = await run.emailPause.isPaused(run.now);
      } catch {
        // A pause that can't be read holds: auth email's sends come first.
        paused = true;
      }
      return paused && holdLoggingOnce();
    },
    async settle(result) {
      if (!sending || result.ok || !isResendRefusal(result.reason)) return;
      paused = true;
      await run.emailPause.pause(run.now);
    },
  };
}

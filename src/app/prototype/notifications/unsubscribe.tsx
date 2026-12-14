"use client";
// PROTOTYPE (#616), throwaway. The page an email's unsubscribe link opens, signed in or not, in two shapes.
// 1 Off already: opening the link turns notifications off; the page says so and offers to undo.
// 2 Confirm first: the page asks, and one button turns them off. Mail scanners that open every link can't
//   unsubscribe anyone, and mail apps' own Unsubscribe button still works in one click (the List-Unsubscribe header).

import { useState } from "react";
import Link from "@/components/link";
import { Button } from "@/components/arc/button/button";
import { AuthFormCard } from "@/components/auth/auth-form-card";
import { AuthShell } from "@/components/auth/auth-shell";
import type { Scenario } from "./state";
import s from "./prototype.module.css";

const SETTINGS = "/prototype/notifications?section=inbox-delivery&host=settings";

const STILL_SENDS = "Your Inbox in Lane still shows everything, and sign-in codes and invitations still come by email.";

function OffNow({ scenario, onUndo }: { scenario: Scenario; onUndo?: () => void }) {
  return (
    <AuthFormCard
      title={`Notifications from ${scenario.workspace} are off`}
      description={
        <>
          Lane won’t {scenario.slack ? "email you or send you Slack messages" : "email you"} about Requests in{" "}
          {scenario.workspace}. {STILL_SENDS}
        </>
      }
    >
      <div className={s.unsubActions}>
        <Link href={SETTINGS} className={s.unsubLink}>
          Change this in Settings
        </Link>
        {onUndo && (
          <Button variant="secondary" onClick={onUndo}>
            Turn them back on
          </Button>
        )}
      </div>
    </AuthFormCard>
  );
}

function BackOn({ scenario }: { scenario: Scenario }) {
  return (
    <AuthFormCard
      title="Notifications are back on"
      description={`You’ll get notifications from ${scenario.workspace} as before, for anything new from now on.`}
    >
      <Link href={SETTINGS} className={s.unsubLink}>
        Change this in Settings
      </Link>
    </AuthFormCard>
  );
}

export function UnsubscribeOffAlready({ scenario }: { scenario: Scenario }) {
  const [on, setOn] = useState(false);
  return (
    <AuthShell>
      {on ? <BackOn scenario={scenario} /> : <OffNow scenario={scenario} onUndo={() => setOn(true)} />}
    </AuthShell>
  );
}

export function UnsubscribeConfirm({ scenario }: { scenario: Scenario }) {
  const [state, setState] = useState<"asking" | "saving" | "off">("asking");
  if (state === "off")
    return (
      <AuthShell>
        <OffNow scenario={scenario} />
      </AuthShell>
    );
  return (
    <AuthShell>
      <AuthFormCard
        title={`Turn off notifications from ${scenario.workspace}?`}
        description={
          <>
            Lane will stop emailing {scenario.email} about Requests in {scenario.workspace}
            {scenario.slack ? ", and stop sending you Slack messages about them." : "."} {STILL_SENDS}
          </>
        }
      >
        <div className={s.unsubActions}>
          <Button
            loading={state === "saving"}
            onClick={() => {
              setState("saving");
              setTimeout(() => setState("off"), 600);
            }}
          >
            Turn off notifications
          </Button>
          <Link href={SETTINGS} className={s.unsubLink}>
            Choose what to get instead
          </Link>
        </div>
      </AuthFormCard>
    </AuthShell>
  );
}

export const UNSUBSCRIBE_VARIANTS = [
  { name: "Off already", View: UnsubscribeOffAlready },
  { name: "Confirm first", View: UnsubscribeConfirm },
];

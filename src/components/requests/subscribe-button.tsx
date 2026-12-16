"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, BellOff } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Tooltip } from "@/components/arc/tooltip/tooltip";
import { setRequestSubscription } from "@/app/(app)/requests/[id]/subscription-actions";
import { useDetailRequest } from "./detail-context";
import { subscriptionToggle } from "./subscription-toggle";
import { useOptimisticAction } from "./use-optimistic-action";
import styles from "./detail.module.css";

export type Subscription = { subscribed: boolean; toggle: () => void };

/**
 * #621: Subscribe or Unsubscribe on this Request, for anyone who can see it, Viewers included. It changes at once
 * and goes back, with the shared "Couldn’t save" toast and its reason, if the server refuses. One bar holds one, so
 * its button and the phone's More actions item (#631) share it.
 */
export function useSubscription(): Subscription {
  const { request, orgId } = useDetailRequest();
  const saved = request.subscribed ?? false;
  const optimistic = useOptimisticAction();
  const [subscribed, setSubscribed] = useState(saved);
  const toggle = useRef<ReturnType<typeof subscriptionToggle> | null>(null);
  toggle.current ??= subscriptionToggle(saved, {
    show: setSubscribed,
    send: (next) =>
      optimistic({
        id: `subscription:${request.id}`,
        refreshOnError: false,
        run: () => setRequestSubscription(request.id, next, { orgId }),
      }),
  });
  // A fresh read of the page (another tab, the preview reading again) brings the saved state.
  useEffect(() => toggle.current?.sync(saved), [saved]);
  return {
    subscribed,
    toggle: () => {
      void toggle.current?.toggle();
    },
  };
}

/** The bar's tool (#631): a bell, named for what pressing it does, as Copy link and Copy code are. */
export function SubscribeButton({ subscription }: { subscription: Subscription }) {
  const label = subscription.subscribed ? "Unsubscribe" : "Subscribe";
  return (
    <Tooltip morph="plain" side="bottom" content={label}>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        morph="plain"
        className={styles.iconButton}
        aria-label={label}
        data-subscription=""
        onClick={subscription.toggle}
      >
        {subscription.subscribed ? (
          <BellOff strokeWidth={1.75} aria-hidden="true" />
        ) : (
          <Bell strokeWidth={1.75} aria-hidden="true" />
        )}
      </Button>
    </Tooltip>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/arc/button/button";
import { setRequestSubscription } from "@/app/(app)/requests/[id]/subscription-actions";
import { useDetailRequest } from "./detail-context";
import { subscriptionToggle } from "./subscription-toggle";
import { useOptimisticAction } from "./use-optimistic-action";

/**
 * #621: Subscribe or Unsubscribe on this Request, for anyone who can see it, Viewers included. It changes at once
 * and goes back, with the shared "Couldn’t save" toast and its reason, if the server refuses.
 */
export function SubscribeButton() {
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
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      morph="plain"
      data-subscription=""
      onClick={() => {
        void toggle.current?.toggle();
      }}
    >
      {subscribed ? "Unsubscribe" : "Subscribe"}
    </Button>
  );
}

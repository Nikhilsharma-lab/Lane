"use client";

import { UnsubscribeView } from "@/components/auth/unsubscribe/unsubscribe-view";
import { callAction } from "@/lib/action-call";
import type { UnsubscribeScreen as Screen } from "@/lib/unsubscribe";
import { turnOffNotifications } from "./actions";

/** #625: the unsubscribe view with its one call, which a Server Component can't pass. */
export function UnsubscribeScreen({ opened }: { opened: Screen }) {
  return <UnsubscribeView opened={opened} turnOff={(token) => callAction(() => turnOffNotifications({ token }))} />;
}

// #284: the Inbox's empty state and its settings link, drawn on the server (page.tsx) and handed to the view, so
// their words and icon are never in the page's code.
import { Inbox as InboxIcon } from "lucide-react";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import buttonStyles from "@/components/arc/button/button.module.css";
import Link from "@/components/link";
import { NOTIFICATION_SETTINGS_HREF } from "@/lib/delivery-preference-rules";

/** C28: Settings → Notifications (#624), linked for all four roles, who each have it. */
export const notificationSettingsLink = () => (
  <Link href={NOTIFICATION_SETTINGS_HREF} className={`${buttonStyles.button} ${buttonStyles.ghost} ${buttonStyles.sm}`}>
    Choose what reaches you
  </Link>
);

/**
 * Nothing in the Inbox. C26: for someone who has Needs you, one message for both sections, with the settings link.
 * Someone never asked to act (a Viewer or a Guest) keeps For your information's own empty state, and the strip
 * carries the link.
 */
export function inboxAllClear(needsYou: boolean) {
  return needsYou ? (
    <EmptyState
      icon={<InboxIcon />}
      title="Nothing needs you, and nothing new"
      description="Reviews, Concerns, mentions and Requests handed to you show here, and so does what happens on Requests you’re subscribed to."
      action={notificationSettingsLink()}
    />
  ) : (
    <EmptyState
      icon={<InboxIcon />}
      title="You’re all caught up"
      description="Mentions of you show here until you read them, and so does what happens on Requests you’re subscribed to."
    />
  );
}

import Link from "@/components/link";
import { WelcomeIcon, WelcomeNewRequest } from "./requests-overview";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import buttonStyles from "@/components/arc/button/button.module.css";
import styles from "./requests-overview.module.css";
import { KeyCap } from "@/components/keyboard/key-caps";

/** Plan item 2.1: the body of an empty workspace's records region. The list's
 * strip above it supplies the title and the expand control, so
 * the first Request replaces only this content and nothing around it moves.
 * The C hint is CSS-gated to fine pointers, so server and client markup match;
 * on touch, `aria-keyshortcuts` on the links still exposes the shortcut. Page-quality 2.1: the region is named
 * for what it is, so a screen reader doesn't read "No Requests yet" twice. */
export function RequestsWelcome({ canInvite, readOnly = false }: { canInvite: boolean; readOnly?: boolean }) {
  // A Viewer (#210) files nothing, so the welcome only says where the team's Requests will appear.
  if (readOnly)
    return (
      <div data-requests-welcome className={styles.welcome}>
        <EmptyState
          label="Welcome"
          title="No Requests yet"
          description="Requests your team files appear here, with their goals and results."
          icon={<WelcomeIcon />}
        />
      </div>
    );
  return (
    <div data-requests-welcome className={styles.welcome}>
      <EmptyState
        label="Welcome"
        title="No Requests yet"
        description="Create a Request for your team to review and pick up."
        icon={<WelcomeIcon />}
        action={
          <>
            <WelcomeNewRequest className={`${buttonStyles.button} ${buttonStyles.primary} ${buttonStyles.md}`}>
              New Request
            </WelcomeNewRequest>
            {canInvite && (
              <Link
                href="/settings/members"
                className={`${buttonStyles.button} ${buttonStyles.secondary} ${buttonStyles.md}`}
              >
                Invite teammates
              </Link>
            )}
            {/* A span, not a p: EmptyState's `.root p` rule would restyle a paragraph. */}
            <span className={styles.shortcutHint}>
              Press <KeyCap>C</KeyCap> to create a Request.
            </span>
          </>
        }
      />
    </div>
  );
}

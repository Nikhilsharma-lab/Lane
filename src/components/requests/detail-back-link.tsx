import Link from "@/components/link";
import { ArrowLeft } from "lucide-react";
import buttonStyles from "@/components/arc/button/button.module.css";
import styles from "./detail.module.css";

/**
 * Back to Requests, at the start of Request detail's bar at every width (#635, after Inbox triage's open item), and of
 * Request unavailable's. Its own module, so the loading frame does not carry the strip's islands.
 */
export function DetailBackLink({ href }: { href: string }) {
  return (
    <Link
      href={href}
      aria-label="Back to Requests"
      className={`${buttonStyles.button} ${buttonStyles.ghost} ${buttonStyles.sm} ${styles.iconButton}`}
    >
      <ArrowLeft aria-hidden="true" />
    </Link>
  );
}

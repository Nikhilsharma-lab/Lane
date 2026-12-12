import type { ReactNode } from "react";
import { ExternalLink, Link as LinkIcon } from "lucide-react";
import { prdDomain } from "@/lib/request-prd";
import prdStyles from "./prd.module.css";
import styles from "./requests.module.css";

/**
 * A PRD link (#532): its domain, then the whole link, opening in a new tab. Nothing for a value that isn't https.
 * `action` sits beside the link, outside it: its Remove.
 */
export function PrdLink({ url, action }: { url: string; action?: ReactNode }) {
  const domain = prdDomain(url);
  if (!domain) return null;
  const link = (
    <a href={url} target="_blank" rel="noopener noreferrer" className={styles.fileRow}>
      <LinkIcon aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm">{domain}</span>
        <span className="block break-all text-xs text-muted-foreground">{url}</span>
        <span className="sr-only"> (opens in a new tab)</span>
      </span>
      <ExternalLink aria-hidden="true" />
    </a>
  );
  if (!action) return link;
  return (
    <div className={prdStyles.linkRow}>
      {link}
      {action}
    </div>
  );
}

import type { ReactNode } from "react";
import { ExternalLink, Link as LinkIcon } from "lucide-react";
import { Tooltip } from "@/components/arc/tooltip/tooltip";
import { prdDomain } from "@/lib/request-prd";
import prdStyles from "./prd.module.css";
import styles from "./requests.module.css";

/**
 * A PRD link (#532), opening in a new tab, shown by its domain only (#719, spec #715): the whole address is its name
 * and its tooltip. Nothing for a value that isn't https. `action` sits beside the link, outside it: its Remove.
 */
export function PrdLink({ url, action }: { url: string; action?: ReactNode }) {
  const domain = prdDomain(url);
  if (!domain) return null;
  const link = (
    <Tooltip content={url} morph="plain">
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className={styles.fileRow}
        aria-label={`${url} (opens in a new tab)`}
      >
        <LinkIcon aria-hidden="true" />
        <span className="min-w-0 flex-1 text-sm">{domain}</span>
        <ExternalLink aria-hidden="true" />
      </a>
    </Tooltip>
  );
  if (!action) return link;
  return (
    <div className={prdStyles.linkRow}>
      {link}
      {action}
    </div>
  );
}

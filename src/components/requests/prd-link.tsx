import { ExternalLink, Link as LinkIcon } from "lucide-react";
import { prdDomain } from "@/lib/request-prd";
import styles from "./requests.module.css";

/** A PRD link (#532): its domain, then the whole link, opening in a new tab. Nothing for a value that isn't https. */
export function PrdLink({ url }: { url: string }) {
  const domain = prdDomain(url);
  if (!domain) return null;
  return (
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
}

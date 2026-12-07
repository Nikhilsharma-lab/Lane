import type { ReactNode } from "react";
import { FileText } from "lucide-react";
import { formatAttachmentSize } from "@/lib/request-attachments";
import styles from "./requests.module.css";

/** A PRD file (#533), laid out as a PRD link is: its name, then its size once saved. `action` is its download. */
export function PrdFileName({ name, sizeBytes, action }: { name: string; sizeBytes?: number; action?: ReactNode }) {
  return (
    <div className={styles.fileRow}>
      <FileText aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block break-all text-sm">{name}</span>
        {sizeBytes !== undefined && (
          <span className="block text-xs text-muted-foreground">{formatAttachmentSize(sizeBytes)}</span>
        )}
      </span>
      {action}
    </div>
  );
}

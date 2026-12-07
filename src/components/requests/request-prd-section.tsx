import type { ReactNode } from "react";
import { PRD_LABEL, PRD_NEEDED, type PrdFile } from "@/lib/request-prd";
import detailStyles from "./detail.module.css";
import { PrdFileName } from "./prd-file-name";
import { PrdLink } from "./prd-link";
import styles from "./prd.module.css";
import { SectionHeading } from "./section-heading";

/**
 * The Request page's "PRD or brief" section (#532, #496), under the goal summary: the PRD link with its domain, or
 * the PRD file by its name with `download` (#533), or, while an Open measured Request has none, "Needed before this
 * can be picked up." `control` is the PRD button, which the page gives only the Requester or an Admin while the
 * Request is Open. A Request picked up without a PRD has no section.
 */
export function RequestPrdSection({
  prdUrl,
  file = null,
  download,
  needed,
  control,
}: {
  prdUrl: string | null;
  file?: PrdFile | null;
  download?: ReactNode;
  needed: boolean;
  control?: ReactNode;
}) {
  if (!prdUrl && !file && !needed) return null;
  return (
    <section id="prd" aria-labelledby="prd-heading" className={detailStyles.section}>
      <SectionHeading level={2} id="prd-heading">
        {PRD_LABEL}
      </SectionHeading>
      {prdUrl ? (
        <PrdLink url={prdUrl} />
      ) : file ? (
        <PrdFileName name={file.fileName} sizeBytes={file.sizeBytes} action={download} />
      ) : (
        <p className={detailStyles.secondaryText}>{PRD_NEEDED}</p>
      )}
      {control && <div className={styles.row}>{control}</div>}
    </section>
  );
}

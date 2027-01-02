import type { ReactNode } from "react";
import Link from "@/components/link";
import { PRD_LABEL, PRD_NEEDED, type PrdFile } from "@/lib/request-prd";
import detailStyles from "./detail.module.css";
import { PrdFileName } from "./prd-file-name";
import { PrdLink } from "./prd-link";
import styles from "./prd.module.css";
import { SectionHeading } from "./section-heading";

/**
 * The Request page's "PRD or brief" section (#532, #496), under the goal summary: the PRD link by its domain, or
 * the PRD file by its name with `download` (#533), or, while an Open measured Request has none, "Needed before this
 * can be picked up." `control` is the PRD button, which the page gives only the Requester or an Admin while the
 * Request is Open, and `remove` goes on the PRD's row to the same people, after a file's download. `offer` beside the
 * button is a Follow-up's "Use ‹code›’s PRD" (#535, #719). `sameAs` names the Original Request whose PRD this one
 * is, for "Same as ‹Original Request's title›’s PRD". A Request picked up without a PRD has no section.
 */
export function RequestPrdSection({
  prdUrl,
  file = null,
  download,
  needed,
  control,
  remove,
  offer,
  sameAs = null,
}: {
  prdUrl: string | null;
  file?: PrdFile | null;
  download?: ReactNode;
  needed: boolean;
  control?: ReactNode;
  remove?: ReactNode;
  offer?: ReactNode;
  sameAs?: { id: string; title: string } | null;
}) {
  if (!prdUrl && !file && !needed) return null;
  return (
    <section id="prd" aria-labelledby="prd-heading" className={detailStyles.section}>
      <SectionHeading level={2} id="prd-heading" className={detailStyles.sectionHeading}>
        {PRD_LABEL}
      </SectionHeading>
      {prdUrl ? (
        <PrdLink url={prdUrl} action={remove} />
      ) : file ? (
        <PrdFileName
          name={file.fileName}
          sizeBytes={file.sizeBytes}
          action={
            <>
              {download}
              {remove}
            </>
          }
        />
      ) : (
        <p className={detailStyles.secondaryText}>{PRD_NEEDED}</p>
      )}
      {sameAs && (
        <p className={detailStyles.secondaryText}>
          Same as <Link href={`/requests/${sameAs.id}`}>{sameAs.title}</Link>’s PRD
        </p>
      )}
      {(control || offer) && (
        <div className={styles.row}>
          {control}
          {offer}
        </div>
      )}
    </section>
  );
}

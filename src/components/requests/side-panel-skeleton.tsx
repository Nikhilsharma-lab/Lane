import { Skeleton } from "@/components/arc/skeleton/skeleton";
import detailStyles from "./detail.module.css";
import styles from "./detail-side-panel.module.css";

/** The side panel's boxes while the Request loads, in the loaded panel's order (spec #715, #720): This Request's
 * heading and four values, then after the rule the Requester's card and two of their other Requests. The follow-up
 * tree isn't held: most Requests have none. */
export function SidePanelSkeleton() {
  return (
    <div className={styles.sidePanel} data-skeleton-part="side-panel">
      <div className={styles.subject}>
        <div className={detailStyles.skeletonHeading}>
          <Skeleton lines={1} />
        </div>
        <div>
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className={detailStyles.skeletonRow}>
              <Skeleton lines={1} />
              <Skeleton lines={1} />
            </div>
          ))}
        </div>
      </div>
      <div className={styles.person}>
        <Skeleton lines={2} avatar />
        <Skeleton lines={4} />
      </div>
    </div>
  );
}

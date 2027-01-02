"use client";
import { Button } from "@/components/arc/button/button";
import styles from "./request-timeline.module.css";
import detailStyles from "./detail.module.css";
import { Placeholder } from "@/components/loading/placeholder";
import { SectionHeading } from "./section-heading";
import type { RequestReviews } from "./request-reviews";

export function RequestReviewsPlaceholder({ expected }: Pick<Parameters<typeof RequestReviews>[0], "expected">) {
  return (
    <section id="reviewers" aria-label="Reviewers" className={styles.reviews}>
      <div
        className={expected?.canAdd ? `${styles.header} ${styles.holdsButton}` : styles.header}
        data-holds-button={expected?.canAdd ? "" : undefined}
      >
        <SectionHeading level={2} className={detailStyles.sectionHeading}>
          Reviewers
        </SectionHeading>
      </div>
      {expected?.reviewers.length ? (
        <>
          <p role="status" className="sr-only">
            Loading reviewers…
          </p>
          {/* Build 2 (#262): the held rows fade in through the shared placeholder; its wrapper adds no box. */}
          <Placeholder>
            <ul className={styles.reviewerList} aria-hidden="true">
              {expected.reviewers.map((reviewer, index) => (
                <li key={index} className={styles.reviewer} data-pending="">
                  <span className={styles.heldBar} />
                  <span className={styles.heldBar} />
                  <span className={styles.heldBar} />
                  <span className={styles.controls}>
                    {(expected.canRemove || (reviewer.mine && expected.canAdd)) && (
                      <span className={styles.heldButton} data-held-button="">
                        <Button variant="ghost" disabled tabIndex={-1}>
                          Remove
                        </Button>
                      </span>
                    )}
                  </span>
                  {reviewer.note && (
                    <p className={`${styles.reason} ${styles.held}`} data-held-line="">
                      <span className={styles.heldBar} />
                    </p>
                  )}
                  {reviewer.concern && (
                    <p className={`${styles.reason} ${styles.held}`} data-held-line="">
                      <span className={styles.heldBar} />
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </Placeholder>
        </>
      ) : (
        // #719: while Open, nobody asked shows only the heading and Add reviewer; after pickup, "No reviewers." takes a line.
        <p role="status" className={expected?.open ? "sr-only" : styles.muted}>
          Loading reviewers…
        </p>
      )}
    </section>
  );
}

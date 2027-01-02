import { Skeleton } from "@/components/arc/skeleton/skeleton";
import { Placeholder } from "@/components/loading/placeholder";
import { PageStrip } from "@/components/shell/page-strip";
import { DetailBackLink } from "./detail-back-link";
import detailStyles from "./detail.module.css";

// Its own module, apart from detail-view.tsx: loading.tsx then carries only the
// strip, the back link and Arc Skeleton, not Request detail's client islands.
/** Plan item 2.5: the loaded page's boxes, so the swap to the page does not move the column or the panel (#635: the
 * reading column and the side panel docked from 1080px). No copy, sequence or action placeholders: the strip is
 * fixed-height and those controls sit at its end. */
export function RequestDetailSkeleton() {
  return (
    <section className={detailStyles.root} data-skeleton="detail" aria-busy="true">
      <PageStrip
        compactTrail
        leading={<DetailBackLink href="/" />}
        title={
          <span aria-hidden="true" className="block w-16">
            <Skeleton lines={1} />
          </span>
        }
      />
      <div className={detailStyles.frame}>
        <div className={`${detailStyles.body} ${detailStyles.pageBody}`}>
          <div className={detailStyles.main} data-detail-main="">
            <div className={detailStyles.titleBlock} data-detail-title="">
              <div className={detailStyles.skeletonLine}>
                <Skeleton label="Loading selected Request" lines={1} />
              </div>
              <div aria-hidden="true" className={detailStyles.skeletonMetaLine}>
                <Skeleton lines={1} />
              </div>
            </div>
            <div aria-hidden="true" className={detailStyles.skeletonBlocks}>
              <Skeleton lines={3} />
              <Skeleton lines={4} />
            </div>
            {/* #281 (B27): the comments part, shaped like the Conversation section: its heading, comments, the composer. */}
            <div aria-hidden="true" className={detailStyles.section} data-skeleton-part="conversation">
              <div className={detailStyles.skeletonHeading}>
                <Skeleton lines={1} />
              </div>
              {[0, 1].map((index) => (
                <div key={index} data-skeleton-part="comment">
                  <Skeleton lines={2} avatar />
                </div>
              ))}
              <div className={detailStyles.skeletonComposer} data-skeleton-part="composer" />
            </div>
          </div>
        </div>
        <div aria-hidden="true" className={detailStyles.panel} data-detail-panel="">
          <div className={detailStyles.sidePanel}>
            <div className={detailStyles.requesterCard}>
              <Skeleton lines={2} avatar />
            </div>
            <div className={detailStyles.properties}>
              <div className={detailStyles.propertyGroup}>
                <div className={detailStyles.skeletonRow}>
                  <Skeleton lines={1} />
                  <Skeleton lines={1} />
                </div>
              </div>
              <div className={detailStyles.propertyGroup}>
                {Array.from({ length: 5 }, (_, index) => (
                  <div key={index} className={detailStyles.skeletonRow}>
                    <Skeleton lines={1} />
                    <Skeleton lines={1} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/**
 * The Request page's loading frame (requests/[id]/loading.tsx), in the same wrapper as the loaded detail in
 * requests-workspace.tsx, so the frame does not move when the page replaces the skeleton (plan item 2.0). Neither sets
 * a background: detail sits on the pane's surface, like the strip and the list. Fix round 5: the phone Inbox draws it
 * too, from the server's markup, the moment a Request is tapped (inbox-screen.tsx).
 */
export function RequestDetailLoading() {
  return (
    <div data-slot="requests-workspace" className="flex min-h-0 flex-1 sm:h-full sm:overflow-hidden">
      <Placeholder>
        <RequestDetailSkeleton />
      </Placeholder>
    </div>
  );
}

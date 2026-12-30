import { Bookmark, Plus } from "lucide-react";
import { Skeleton } from "@/components/arc/skeleton/skeleton";
import { Checkbox } from "@/components/arc/checkbox/checkbox";
import buttonStyles from "@/components/arc/button/button.module.css";
import { NewRequestLink } from "@/components/requests/new-request-link";
import rowStyles from "@/components/requests/request-rows.module.css";
import triageStyles from "@/components/requests/request-triage-row.module.css";
import savedViewStyles from "@/components/requests/saved-view-menu.module.css";
import tableStyles from "@/components/requests/tasks/data-table-toolbar.module.css";
import { PageStrip } from "@/components/shell/page-strip";
import overviewStyles from "./requests-overview.module.css";
import styles from "./app-skeletons.module.css";
import { Placeholder } from "@/components/loading/placeholder";

const ROWS = Array.from({ length: 12 }, (_, index) => index);
// The toolbar's icon buttons: title filter, Add filter and Display, a divider, then the preview (#636) and the list
// summary (spec #715, #717).
const LIST_TOOLS = [0, 1, 2];
const PANE_TOOLS = [3, 4];

// The Request detail route has its own loading.tsx; this skeleton only ever stands in for the list.
// Plan item 2.0 and #275 (A225): the real page's shape, in its own layout classes: the strip with its title, Save view
// and New Request, the toolbar with its status menu and icon buttons, a group header and Inbox triage's rows (#636), so
// the first row, the status menu and Save view land where the loaded ones do. The one live region is the strip's title;
// everything below it is decorative. It imports no list code (requests-overview.tsx explains why).
export function RequestsWorkspaceLoading() {
  return (
    <Placeholder>
      <div data-slot="requests-workspace" data-skeleton="list" aria-busy="true" className={overviewStyles.overview}>
        <PageStrip
          title={
            <span className={styles.titleSkeleton}>
              <Skeleton label="Loading Requests" lines={1} />
            </span>
          }
          tools={
            <span aria-hidden="true" inert className={savedViewStyles.control}>
              <span
                data-skeleton-part="save-view"
                className={`${buttonStyles.button} ${buttonStyles.secondary} ${buttonStyles.sm}`}
              >
                <Bookmark data-icon-size="sm" strokeWidth={1.75} aria-hidden="true" />
                <span className={savedViewStyles.label}>Save view</span>
              </span>
            </span>
          }
          action={
            <NewRequestLink
              className={`${buttonStyles.button} ${buttonStyles.secondary} ${buttonStyles.sm} ${overviewStyles.newRequest}`}
            >
              <Plus aria-hidden="true" />
              New Request
            </NewRequestLink>
          }
        />
        <div aria-hidden="true" className={tableStyles.tableLayout} data-preview-table="">
          {/* #636: the list beside the preview's place, its toolbar inside it, as the loaded list holds them. */}
          <div className={tableStyles.listAndSummary} data-preview-pending="">
            <div className={tableStyles.listPane}>
              <div className={tableStyles.toolbarStack}>
                <div className={tableStyles.toolbar}>
                  <div className={tableStyles.status}>
                    {/* Spec #715 (#717): the status menu's one button. */}
                    <div data-skeleton-part="status-menu" className={tableStyles.statusMenu}>
                      <span className={styles.statusButton} />
                    </div>
                  </div>
                  <div className={tableStyles.actions}>
                    {LIST_TOOLS.map((tool) => (
                      <span key={tool} className={`${tableStyles.iconButton} ${styles.tool}`} />
                    ))}
                    <span className={tableStyles.toolbarDivider} />
                    {PANE_TOOLS.map((tool) => (
                      <span key={tool} className={`${tableStyles.iconButton} ${styles.tool}`} />
                    ))}
                  </div>
                </div>
              </div>
              <div className={tableStyles.listScroll}>
                <div className={`${rowStyles.records} ${tableStyles.recordRegion}`}>
                  {/* Plan item 2.4: the same group, header row and row boxes as the loaded treegrid, without its roles. */}
                  <div className={rowStyles.group}>
                    <div
                      data-skeleton-part="group-header"
                      className={`${rowStyles.groupRow} ${rowStyles.groupHeader} ${styles.groupHeader}`}
                    >
                      <span className={styles.groupLabel}>
                        <Skeleton lines={1} />
                      </span>
                      <span className={styles.groupCount}>
                        <Skeleton lines={1} />
                      </span>
                      <span className={rowStyles.groupAddCell} />
                    </div>
                    <div>
                      <div className={rowStyles.list}>
                        {ROWS.map((row) => (
                          // #636: Inbox triage's row, its lines held open by a space in the row's own type, so the
                          // placeholder is as tall as the loaded row.
                          <div
                            key={row}
                            data-skeleton-part="row"
                            className={`${rowStyles.row} ${triageStyles.row}`}
                            data-triage-row=""
                          >
                            <div className={`${rowStyles.selectCell} ${triageStyles.selectCell}`}>
                              <Checkbox tabIndex={-1} disabled aria-label="" />
                            </div>
                            <div className={triageStyles.content}>
                              <span className={triageStyles.titleLine}>
                                <span className={`${rowStyles.title} ${triageStyles.title} ${styles.line}`}>
                                  {" "}
                                  <Skeleton lines={1} />
                                </span>
                              </span>
                              <span className={triageStyles.meta}>
                                <span className={styles.rowMeta}>
                                  <Skeleton lines={1} />
                                </span>
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div className={tableStyles.previewPending} />
          </div>
        </div>
      </div>
    </Placeholder>
  );
}

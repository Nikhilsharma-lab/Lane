import { redirect } from "next/navigation";
import { timePage, timed } from "@/lib/request-timings";
import { canChangeThings, createsOwnMetrics } from "@/lib/role-rules";
import { membersPanel } from "../../members/members-panel";
import { MetricDefinitionList, type MetricDefinitionListItem } from "@/components/metrics/metric-definition-list";
import { SettingsBlock, SettingsGroup, SettingsRow } from "@/components/settings/settings-group";
import { SettingsCommandAdapter } from "@/components/settings/settings-command-adapter";
import { SettingsEarlySearch } from "@/components/settings/settings-early-search";
import { billingEnforced } from "@/lib/feature-switches";
import { getWorkspace, sendAwayMemberless } from "@/lib/ensure-workspace";
import { listMetricDefinitions } from "@/lib/metrics-library";
import { STANDARD_METRICS } from "@/lib/standard-metrics";
import { ProfileForm } from "../../profile/profile-form";
import { ThemePreference } from "../../profile/theme-preference";
import { sharedPanels } from "../../profile/shared-panels";
import { AddMetricDialog, AddStandardMetricDialog } from "../add-metric-dialog";
import { AddHowCountedDialog, ArchivedMetricsLink } from "../metric-controls";
import styles from "../metrics.module.css";
import { settingsMetadata } from "../../settings-metadata";

export const metadata = settingsMetadata;

/**
 * Settings → Metrics (#196), two sections (2026-12-12). "Standard metrics": the seven in code, each with its line, and
 * for Members and Admins an Add that saves it to the workspace's list (#529). "Custom metrics": the workspace's own
 * Metric definitions, each opening its page (#197). Only Admins create their own ("Add metric") and see archived ones,
 * which "Show archived" adds under the rest (`?show=archived`). Viewers read both sections; Guests are sent away.
 */
export default async function MetricsPage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string; show?: string }>;
}) {
  void timePage("Settings: Metrics");
  const workspace = await getWorkspace();
  if (!workspace) return sendAwayMemberless();
  if (workspace.role === "guest") redirect("/");

  const { section, show } = await searchParams;
  // #210: a Viewer reads the library and adds or edits nothing.
  const canEdit = canChangeThings(workspace.role);
  const isAdmin = createsOwnMetrics(workspace.role);
  const view = isAdmin && show === "archived" ? "archived" : "active";
  const [all, panels] = await Promise.all([
    timed("data", () => listMetricDefinitions(workspace, { includeArchived: view === "archived" })),
    sharedPanels(workspace),
  ]);
  const active = all.filter((definition) => !definition.archivedAt && !definition.mergedIntoId);
  const archived = all.filter((definition) => definition.archivedAt && !definition.mergedIntoId);
  const addDefinition = canEdit
    ? ({ id, name, unit, link, howCounted }: MetricDefinitionListItem) => (
        <AddHowCountedDialog orgId={workspace.orgId} definition={{ id, name, unit, link, howCounted }} />
      )
    : undefined;
  return (
    <>
      <SettingsCommandAdapter
        billingEnforced={billingEnforced()}
        page="metrics"
        membership={workspace.role}
        workspaceName={workspace.workspaceName}
        workspaceId={workspace.orgId}
        initialSection={section ?? "metrics"}
        metrics={
          <>
            <SettingsGroup
              label="Standard metrics"
              labelId="standard-metrics"
              description="Add one to use it on Requests."
            >
              {STANDARD_METRICS.map((metric) => (
                <SettingsRow
                  key={metric.key}
                  label={metric.name}
                  hint={metric.line}
                  control={canEdit && <AddStandardMetricDialog orgId={workspace.orgId} metricKey={metric.key} />}
                />
              ))}
            </SettingsGroup>
            <SettingsGroup label="Custom metrics" labelId="custom-metrics" description="Your workspace’s metrics.">
              <SettingsBlock className={styles.library}>
                {isAdmin && (
                  <div className={styles.toolbar}>
                    <AddMetricDialog orgId={workspace.orgId} />
                  </div>
                )}
                <MetricDefinitionList definitions={active} addDefinition={addDefinition} />
                {view === "archived" && (
                  <div className={styles.archived}>
                    <p className={styles.archivedLabel}>Archived</p>
                    <MetricDefinitionList definitions={archived} view="archived" addDefinition={addDefinition} />
                  </div>
                )}
                {isAdmin && <ArchivedMetricsLink show={view} />}
              </SettingsBlock>
            </SettingsGroup>
          </>
        }
        members={membersPanel(workspace)}
        role={<ProfileForm initialRole={workspace.profileRole} orgId={workspace.orgId} />}
        appearance={<ThemePreference compact />}
        {...panels}
      />
      <SettingsEarlySearch />
    </>
  );
}

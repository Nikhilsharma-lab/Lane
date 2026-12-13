// PROTOTYPE (#597), throwaway: three directions for the Requests list and its preview, behind a picker.
// Lives on the branch prototype/597-requests-list only. Never merge; never deploy. Nothing here saves.
// NOT THE FINAL UI. This settled a direction (Triage) and its behaviour, nothing more. The real screens are built from
// Arc's components (Arc Pro's Inbox triage and others), installed and adapted per docs/design-system/arc-sources.md.
// Don't copy or port any code or CSS from this folder.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getMember, getWorkspace, sendAwayMemberless } from "@/lib/ensure-workspace";
import { loadRequestList } from "@/lib/data/requests";
import { loadSavedViews } from "@/lib/data/saved-views";
import { timePage } from "@/lib/request-timings";
import { ProtoHarness } from "./harness";

export const metadata: Metadata = { title: "Requests prototype" };

export default async function RequestsListPrototype() {
  if (process.env.NODE_ENV === "production" && process.env.LANE_E2E_LOCAL_DATABASE !== "1") notFound();
  void timePage("Requests list");
  const member = await getMember();
  if (!member) return sendAwayMemberless();
  const [workspace, list, savedViews] = await Promise.all([
    getWorkspace(),
    loadRequestList(member),
    loadSavedViews(member).catch(() => []),
  ]);
  if (!workspace) return sendAwayMemberless();
  return (
    <ProtoHarness
      rows={list.rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }))}
      savedViews={savedViews}
      orgId={member.orgId}
      viewerName={workspace.fullName ?? "You"}
      role={member.role}
    />
  );
}

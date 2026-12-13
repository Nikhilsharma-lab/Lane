// PROTOTYPE (#598), throwaway: the Request page in the picked direction (Triage), in three versions behind a picker.
// Lives on the branch prototype/598-request-page only. Never merge; never deploy. Nothing in the new versions saves.
// NOT THE FINAL UI. This settles how the Request page is laid out and behaves, nothing more. The real page is built
// from Arc's components, installed and adapted per docs/design-system/arc-sources.md. Don't copy or port any code or
// CSS from this folder.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getMember, getWorkspace, sendAwayMemberless } from "@/lib/ensure-workspace";
import { loadRequestList } from "@/lib/data/requests";
import { readRequestPage } from "@/lib/data/request-page";
import { RequestDetailWorkspace } from "../../request-detail-workspace";
import { ProtoHarness } from "./harness";

export const metadata: Metadata = { title: "Request page prototype" };

export default async function RequestPagePrototype({ params }: { params: Promise<{ id: string }> }) {
  if (process.env.NODE_ENV === "production" && process.env.LANE_E2E_LOCAL_DATABASE !== "1") notFound();
  const { id } = await params;
  const member = await getMember();
  if (!member) return sendAwayMemberless();
  const [workspace, detail, list] = await Promise.all([
    getWorkspace(),
    readRequestPage(member, id),
    loadRequestList(member),
  ]);
  if (!workspace) return sendAwayMemberless();
  if (!detail) notFound();
  return (
    <ProtoHarness
      current={<RequestDetailWorkspace selectedRequestId={id} />}
      detail={detail}
      rows={list.rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }))}
      orgId={member.orgId}
      viewer={{ id: member.userId, name: workspace.fullName ?? "You", role: member.role }}
    />
  );
}

// PROTOTYPE (#599), throwaway: the Report a bug card, its popup and the Announcement bar in the real app frame, in
// three versions behind a picker. Lives on the branch prototype/599-report-bug-card only. Never merge; never deploy.
// Nothing is sent: Send waits a moment and succeeds (a note containing "fail" fails, to show that state).
// NOT THE FINAL UI. This settles where the card, popup and bar go and how they behave, nothing more. The real pieces
// are built from Arc's components, installed and adapted per docs/design-system/arc-sources.md. Don't copy or port
// any code or CSS from this folder.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getMember, getWorkspace, sendAwayMemberless } from "@/lib/ensure-workspace";
import { RequestsWorkspace } from "../requests-workspace";
import { ProtoHarness } from "./harness";

export const metadata: Metadata = { title: "Report a bug prototype" };

export default async function ReportBugPrototype() {
  if (process.env.NODE_ENV === "production" && process.env.LANE_E2E_LOCAL_DATABASE !== "1") notFound();
  const member = await getMember();
  if (!member) return sendAwayMemberless();
  const workspace = await getWorkspace();
  if (!workspace) return sendAwayMemberless();
  return (
    <>
      <RequestsWorkspace />
      <ProtoHarness
        reporter={{
          name: workspace.fullName ?? "",
          email: workspace.email ?? "",
          workspace: workspace.workspaceName,
          role: member.role,
        }}
        build={process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || "local"}
      />
    </>
  );
}

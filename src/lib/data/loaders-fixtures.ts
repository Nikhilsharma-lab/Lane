import { randomUUID } from "node:crypto";
import type { MemberAuth } from "@/lib/auth-guard";
import { DONE_PAGE_SIZE } from "./requests";

export const ORG = "org_test_a",
  OTHER_ORG = "org_test_b";
export const ADMIN = "user_test_admin_a",
  MEMBER = "user_test_member_a",
  OTHER_ADMIN = "user_test_admin_b";
export const VIEWER = "user_loaders_viewer";

export const admin: MemberAuth = { userId: ADMIN, orgId: ORG, role: "admin" };
export const member: MemberAuth = { userId: MEMBER, orgId: ORG, role: "member" };
export const viewer: MemberAuth = { userId: VIEWER, orgId: ORG, role: "viewer" };

export const memberProject = randomUUID(),
  viewerProject = randomUUID(),
  foreignProject = randomUUID();
export const memberRequest = randomUUID(),
  viewerRequest = randomUUID(),
  foreignRequest = randomUUID();
// #77: an Open Request with one concern, one Looks good and one unanswered review.
export const reviewedRequest = randomUUID();
export const reviewer = (
  userId: string,
  name: string,
  decision: { kind: "looks_good" | "concern"; reason: string } | null,
) => ({
  id: randomUUID(),
  nominee: { kind: "member" as const, userId },
  displayNameAtSelection: name,
  addedBy: MEMBER,
  note: "",
  decision: decision && { ...decision, actorId: userId, at: "2026-10-21T10:00:00.000Z" },
});
// Enough Done Requests for one full page plus two older ones, oldest first.
export const doneRequests = Array.from({ length: DONE_PAGE_SIZE + 2 }, () => randomUUID());
export const foreignDone = randomUUID();
export const viewerDone = [randomUUID(), randomUUID()];
export const uploadedAttachment = randomUUID(),
  pendingAttachment = randomUUID();
export const notificationIds = Array.from({ length: 7 }, () => randomUUID());

import "server-only";

import { and, asc, desc, eq, inArray, isNull, ne, notInArray, or } from "drizzle-orm";
import { db, member, profiles, requests } from "@/db";
import type { MemberAuth } from "@/lib/auth-guard";
import { seeable } from "@/lib/request-access";
import { FORMER_MEMBER, journeyStatus, requesterOf, type JourneyStatus } from "@/lib/request-journey";
import { requesterColumn } from "@/lib/request-journey-sql";
import { PROFILE_ROLE_LABELS } from "@/lib/request-reviewer-rules";
import { isUuid } from "@/lib/uuid";

/** A Request named in the side panel: its code, title, journey status and the moment it was filed (ISO). */
export type RequestRef = { id: string; requestNumber: number; title: string; status: JourneyStatus; createdAt: string };

/** Who asked. No email: who may see an email differs by role. */
export type RequesterCard = {
  name: string;
  /** Their profile label (PM, Designer, Developer); null once they've left. */
  label: (typeof PROFILE_ROLE_LABELS)[keyof typeof PROFILE_ROLE_LABELS] | null;
  /** No longer in the workspace: the card reads "Former member". */
  former: boolean;
};

export type RequestSidePanelData = {
  requester: RequesterCard;
  /** The Request this one follows up, when the reader may see it. */
  followUpOf: RequestRef | null;
  followUps: RequestRef[];
  /** The Requester's five most recent other Requests the reader may see, not counting the follow-up rows above. */
  others: RequestRef[];
  /** The assignee has left the workspace, so the bar waits on "someone" (Nikhil, PR #642). */
  assigneeLeft: boolean;
};

export const OTHER_REQUESTS = 5;

const refColumns = {
  id: requests.id,
  requestNumber: requests.requestNumber,
  title: requests.title,
  createdAt: requests.createdAt,
  status: requests.status,
  releaseState: requests.releaseState,
  outcomeClosure: requests.outcomeClosure,
  exceptionClosure: requests.exceptionClosure,
};
type RefRow = { id: string; requestNumber: number; title: string; createdAt: Date } & Parameters<
  typeof journeyStatus
>[0];
const toRef = ({ id, requestNumber, title, createdAt, ...facts }: RefRow): RequestRef => ({
  id,
  requestNumber,
  title,
  status: journeyStatus(facts).status,
  createdAt: createdAt.toISOString(),
});

/**
 * #635: the Request side panel, read under the reader's `seeable` rule. Null for a Request the reader may not see.
 * The Requester is requesterOf's: whoever it was handed over to, else whoever filed it.
 */
export async function loadRequestSidePanel(auth: MemberAuth, requestId: string): Promise<RequestSidePanelData | null> {
  if (!isUuid(requestId)) return null;
  const [request] = await db
    .select({
      id: requests.id,
      createdBy: requests.createdBy,
      releaseState: requests.releaseState,
      assignedTo: requests.assignedTo,
      followUpOf: requests.followUpOf,
    })
    .from(requests)
    .where(and(eq(requests.id, requestId), seeable(auth)));
  if (!request) return null;
  const requesterId = requesterOf(request);
  const people = [requesterId, ...(request.assignedTo ? [request.assignedTo] : [])];
  const visible = seeable(auth);
  const [person, members, followUps, parent, others] = await Promise.all([
    db
      .select({ name: profiles.fullName, role: profiles.role })
      .from(profiles)
      .where(eq(profiles.id, requesterId))
      .then((rows) => rows[0]),
    db
      .select({ userId: member.userId })
      .from(member)
      .where(and(eq(member.organizationId, auth.orgId), inArray(member.userId, people))),
    db
      .select(refColumns)
      .from(requests)
      .where(and(eq(requests.followUpOf, request.id), visible))
      .orderBy(asc(requests.createdAt), asc(requests.id)),
    request.followUpOf
      ? db
          .select(refColumns)
          .from(requests)
          .where(and(eq(requests.id, request.followUpOf), visible))
          .then((rows) => rows[0])
      : undefined,
    db
      .select(refColumns)
      .from(requests)
      .where(
        and(
          eq(requesterColumn, requesterId),
          // #698: the Request itself, the Request it follows up and its own follow-ups have their own rows.
          notInArray(requests.id, request.followUpOf ? [request.id, request.followUpOf] : [request.id]),
          or(isNull(requests.followUpOf), ne(requests.followUpOf, request.id)),
          visible,
        ),
      )
      .orderBy(desc(requests.createdAt), desc(requests.id))
      .limit(OTHER_REQUESTS),
  ]);
  const active = new Set(members.map((row) => row.userId));
  const former = !active.has(requesterId) || !person;
  return {
    requester: {
      name: former ? FORMER_MEMBER : person.name,
      label: former ? null : PROFILE_ROLE_LABELS[person.role],
      former,
    },
    followUpOf: parent ? toRef(parent) : null,
    followUps: followUps.map(toRef),
    others: others.map(toRef),
    assigneeLeft: Boolean(request.assignedTo && !active.has(request.assignedTo)),
  };
}

import "server-only";

import { changeableColumn, seeable } from "@/lib/request-access";
import { and, asc, desc, eq, isNotNull, not, or, sql, type SQL } from "drizzle-orm";
import { prdFileColumn, prdUpload } from "@/lib/request-prd-file";
import { parentPrdColumn } from "@/lib/request-prd-reuse";
import { alias } from "drizzle-orm/pg-core";

import { db, comments, member, profiles, projects, requestAttachments, requests } from "@/db";
import type { MemberAuth } from "@/lib/auth-guard";
import type { ReviewState } from "@/lib/request-reviewer-rules";
import { answeredReviewsOf } from "@/lib/review-reset";
import { outstandingReviewers, reviewerStanding, reviewStateFrom, reviewStatesOf } from "@/lib/request-reviewers";
import { currentMetricNames } from "@/lib/metrics-library-resolve";
import { FORMER_MEMBER, journeyStatus } from "@/lib/request-journey";
import { outlineFor } from "./request-detail-outline";
import {
  guestSubmissionState,
  openReviewers,
  pickupBlockedReason,
  reviewerOutline,
  withoutReviewers,
} from "./request-read-columns";
import { dueSoonOrOverdueCondition, journeyStatusCondition, requesterColumn } from "@/lib/request-journey-sql";
import type { FinishedView } from "@/lib/request-workspace";
import { isUuid } from "@/lib/uuid";
import { mentionNames, subscribedColumn } from "@/lib/request-subscriptions";
import type { FinishedCounts } from "@/lib/request-overview";
import type { PickupBlock } from "@/lib/guest-submission";
import { missingPrd } from "@/lib/request-pickup";
import type { RequestAttachment, RequestComment, RequestDetail } from "@/components/requests/detail-view";

// Plan item 1.9: the Requests workspace reads moved here from
// src/app/(app)/requests-workspace.tsx without changing the SQL or the
// workspace and guest guards. Every statement is scoped by auth.orgId, and a
// Guest only ever reads Requests they created.

/**
 * Plan item 1.7: the list loads every Open and In progress Request under a hard
 * cap, plus the latest DONE_PAGE_SIZE finished ones: Done, Measuring and Closed
 * (decision 8.18 default; #133). Project, group, sort and the in-list filter then
 * run in the browser with no network request. A finished status view (Done,
 * Measuring, Closed, Due soon or overdue) pages further back through
 * loadOlderFinishedRequests with the journey module's database condition, so it is
 * never limited to the newest page.
 */
export const MAX_REQUESTS_QUERY = 200;
export const DONE_PAGE_SIZE = 50;

export { FINISHED_VIEWS, type FinishedView } from "@/lib/request-workspace";

const active = or(journeyStatusCondition("open"), journeyStatusCondition("in_progress"))!;
const finished = or(
  journeyStatusCondition("done"),
  journeyStatusCondition("measuring"),
  journeyStatusCondition("closed"),
)!;
function finishedView(view: FinishedView, now: Date): SQL {
  return view === "all" ? finished : view === "due" ? dueSoonOrOverdueCondition(now) : journeyStatusCondition(view);
}
const isActive = (row: Parameters<typeof journeyStatus>[0]) =>
  ["open", "in_progress"].includes(journeyStatus(row).status);

/** One row of the list query, as the select below infers it. */
type ListRowRecord = Awaited<ReturnType<ReturnType<typeof listRows>["execute"]>>[number];
/** A list row carries why it can't be picked up yet and what its reviews leave
 * outstanding, never its measurement plan or its reviewers. */
export type RequestListRow = Omit<
  ListRowRecord,
  "expectedImpact" | "reviewers" | "noMeasurableImpactReason" | "finishedCounts" | "prdUrl" | "prdAttachmentId"
> & { pickupBlockedReason: PickupBlock | null; reviewState: ReviewState | null; needsPrd: boolean };

/** Rows as the list shows them. Review state counts only reviewers still in
 * the workspace (reviewStatesOf), the same rule as the reviewers panel. */
async function toListRows(auth: MemberAuth, rows: ListRowRecord[]): Promise<RequestListRow[]> {
  const states = await reviewStatesOf(auth.orgId, rows);
  return rows.map(({ expectedImpact, noMeasurableImpactReason, finishedCounts, prdUrl, prdAttachmentId, ...row }) => {
    void finishedCounts;
    const facts = { ...row, expectedImpact, noMeasurableImpactReason, prdUrl, prdAttachmentId };
    return {
      ...withoutReviewers(row),
      pickupBlockedReason: pickupBlockedReason(facts),
      // #534: the badge; a waiting Guest submission shows "Waiting to be taken on" instead.
      needsPrd: row.status === "open" && row.guestSubmission !== "waiting" && missingPrd(facts),
      reviewState: states.get(row.id) ?? null,
    };
  });
}

export type RequestList = {
  rows: RequestListRow[];
  /** More Open and In progress Requests exist than MAX_REQUESTS_QUERY. */
  activeCapped: boolean;
  /** Finished Requests (Done, Measuring, Closed) older than the loaded ones exist. */
  hasOlderFinished: boolean;
  /** A212: every Done, Measuring and Closed Request the reader can see, by status, for the list's group headers. */
  finishedCounts: FinishedCounts;
};

export type RequestDetailData = {
  request: RequestDetail;
  comments: RequestComment[];
  attachments: RequestAttachment[];
};

/**
 * A212: each finished status's count of the Requests `auth` can see, under the same `seeable` rule as the rows. An
 * uncorrelated subquery, so Postgres reads it once for the statement; the inner `requests` is the one the journey
 * conditions name.
 */
function finishedCountsOf(auth: MemberAuth) {
  const count = (status: "done" | "measuring" | "closed") =>
    sql`count(*) filter (where ${journeyStatusCondition(status)})`;
  return sql<FinishedCounts>`(select jsonb_build_object('done', ${count("done")}, 'measuring', ${count("measuring")}, 'closed', ${count("closed")}) from ${requests} where ${seeable(auth)})`;
}

/** The list select, scoped to the workspace and (for a guest) to Requests they created. With `counts`, each row also
 * carries the finished counts (finishedCountsOf); without, null. */
function listRows(auth: MemberAuth, statusWhere: SQL, limit: number, counts = false) {
  const assignee = alias(profiles, "request_list_assignee");
  // #636: the row names the Requester as the side panel's card does (request-side-panel.ts): requesterOf's person,
  // so a Guest submission a Member took on names the Member, and "Former member" once they've left the workspace.
  const requester = alias(profiles, "request_list_requester");
  const requesterMember = alias(member, "request_list_requester_member");
  return db
    .select({
      id: requests.id,
      agreementBlocked: sql<boolean>`public.request_agreement_blocked(${requests.id})`,
      reviewers: openReviewers,
      // #564: the Original Request it follows up, so the list nests it there. The original's own row (when the reader
      // may see it and it is loaded) gives the pill its code: no join.
      followUpOf: requests.followUpOf,
      exceptionClosure: requests.exceptionClosure,
      outcomeClosure: requests.outcomeClosure,
      releaseState: requests.releaseState,
      agreementRevision: requests.agreementRevision,
      requestNumber: requests.requestNumber,
      title: requests.title,
      reframedProblem: requests.reframedProblem,
      status: requests.status,
      createdAt: requests.createdAt,
      creatorName: profiles.fullName,
      requesterName: sql<string>`case when ${requesterMember.userId} is null or ${requester.id} is null then ${FORMER_MEMBER}::text else ${requester.fullName} end`,
      canEdit: sql<boolean>`${requests.status} = 'open' and ${changeableColumn(auth)}`,
      assigneeName: assignee.fullName,
      assignedTo: requests.assignedTo,
      projectId: requests.projectId,
      projectName: projects.name,
      requestType: requests.requestType,
      labelKeys: requests.labelKeys,
      priority: requests.priority,
      expectedImpact: requests.expectedImpact,
      noMeasurableImpactReason: requests.noMeasurableImpactReason,
      guestSubmission: guestSubmissionState,
      prdUrl: requests.prdUrl,
      prdAttachmentId: requests.prdAttachmentId,
      finishedCounts: counts ? finishedCountsOf(auth) : sql<FinishedCounts | null>`null::jsonb`,
    })
    .from(requests)
    .leftJoin(profiles, eq(requests.createdBy, profiles.id))
    .leftJoin(assignee, eq(requests.assignedTo, assignee.id))
    .leftJoin(requester, eq(requester.id, requesterColumn))
    .leftJoin(
      requesterMember,
      and(eq(requesterMember.organizationId, auth.orgId), eq(requesterMember.userId, requesterColumn)),
    )
    .leftJoin(projects, and(eq(requests.projectId, projects.id), eq(projects.orgId, auth.orgId)))
    .where(and(seeable(auth), statusWhere))
    .orderBy(desc(requests.createdAt), desc(requests.id))
    .limit(limit);
}

/**
 * The list a member sees: one statement (UNION ALL of two capped selects).
 * Each half reads one row past its cap, so the caller learns whether the cap
 * note or a finished group's Show more applies. The finished half's rows also
 * carry each finished status's full count (A212); with no finished row to carry
 * them, the reader can see no finished Request, so each count is 0.
 */
export async function loadRequestList(auth: MemberAuth): Promise<RequestList> {
  const records = await listRows(auth, active, MAX_REQUESTS_QUERY + 1).unionAll(
    listRows(auth, finished, DONE_PAGE_SIZE + 1, true),
  );
  const finishedCounts = records.find((record) => record.finishedCounts)?.finishedCounts ?? {
    done: 0,
    measuring: 0,
    closed: 0,
  };
  const rows = await toListRows(auth, records);
  const working = rows.filter(isActive);
  const done = rows.filter((row) => !isActive(row));
  return {
    rows: [...working.slice(0, MAX_REQUESTS_QUERY), ...done.slice(0, DONE_PAGE_SIZE)],
    activeCapped: working.length > MAX_REQUESTS_QUERY,
    hasOlderFinished: done.length > DONE_PAGE_SIZE,
    finishedCounts,
  };
}

/**
 * The next page of finished Requests in `view` older than `beforeId`, newest
 * first, in one statement. The view's condition is the journey module's own
 * (request-journey-sql.ts); "due" is read on `now`'s UTC date. The cursor row is read back
 * under the same workspace and guest visibility rules, so its database
 * timestamp is compared at full precision and an invisible id yields no rows.
 */
export async function loadOlderFinishedRequests(
  auth: MemberAuth,
  beforeId: string,
  view: FinishedView = "all",
  now: Date = new Date(),
): Promise<{ rows: RequestListRow[]; hasOlderFinished: boolean }> {
  if (!isUuid(beforeId)) return { rows: [], hasOlderFinished: false };
  const cursor = alias(requests, "older_finished_cursor");
  const rows = await toListRows(
    auth,
    await listRows(
      auth,
      and(
        finishedView(view, now),
        sql`(${requests.createdAt}, ${requests.id}) < (${db
          .select({ createdAt: cursor.createdAt, id: cursor.id })
          .from(cursor)
          .where(and(eq(cursor.id, beforeId), seeable(auth, cursor)))})`,
      )!,
      DONE_PAGE_SIZE + 1,
    ),
  );
  return { rows: rows.slice(0, DONE_PAGE_SIZE), hasOlderFinished: rows.length > DONE_PAGE_SIZE };
}

/**
 * One Request with its comments and uploaded attachments (plan item 1.10).
 * The three statements run together in one round trip. Comments and
 * attachments join back to `requests` with the same workspace and (for a
 * guest) creator check as the Request itself, so nothing is read for a
 * Request the member may not see. Returns null for a malformed id or a
 * Request the member may not see.
 */
export async function loadRequestDetail(auth: MemberAuth, requestId: string): Promise<RequestDetailData | null> {
  if (!isUuid(requestId)) return null;
  const creator = alias(profiles, "request_detail_creator");
  const selectedAssignee = alias(profiles, "request_detail_assignee");
  const taker = alias(profiles, "request_detail_taker");
  const visible = and(eq(requests.id, requestId), seeable(auth));
  const [[request], requestComments, attachments] = await Promise.all([
    db
      .select({
        id: requests.id,
        agreementBlocked: sql<boolean>`public.request_agreement_blocked(${requests.id})`,
        reviewers: openReviewers,
        reviewerOutline: reviewerOutline(auth.userId),
        followUpOf: requests.followUpOf,
        exceptionClosure: requests.exceptionClosure,
        outcomeClosure: requests.outcomeClosure,
        releaseState: requests.releaseState,
        agreementRevision: requests.agreementRevision,
        // Plan item 2.5: the strip's LAN-n and the panel's priority. Same
        // statement and joins, so no extra round trip.
        // The overlay needs priority to see a confirmed priority patch land.
        requestNumber: requests.requestNumber,
        priority: requests.priority,
        title: requests.title,
        description: requests.description,
        affectedPeople: requests.affectedPeople,
        desiredChange: requests.desiredChange,
        observedEvidence: requests.observedEvidence,
        uncertainty: requests.uncertainty,
        usefulLink: requests.usefulLink,
        prdUrl: requests.prdUrl,
        prdAttachmentId: requests.prdAttachmentId,
        prdFile: prdFileColumn,
        parentPrd: parentPrdColumn(auth),
        expectedImpact: requests.expectedImpact,
        measurementDraft: requests.measurementDraft,
        noMeasurableImpactReason: requests.noMeasurableImpactReason,
        designReviews: requests.designReviews,
        reframedProblem: requests.reframedProblem,
        extractedSolution: requests.extractedSolution,
        classification: requests.classification,
        status: requests.status,
        assignedTo: requests.assignedTo,
        createdBy: requests.createdBy,
        createdAt: requests.createdAt,
        creatorName: creator.fullName,
        guestSubmissionState,
        takenOnBy: requests.takenOnBy,
        takenOnByName: taker.fullName,
        assigneeName: selectedAssignee.fullName,
        projectId: requests.projectId,
        projectName: projects.name,
        requestType: requests.requestType,
        labelKeys: requests.labelKeys,
        // #621: the reader's own Subscribe or Unsubscribe.
        subscribed: subscribedColumn(auth),
      })
      .from(requests)
      .leftJoin(creator, eq(requests.createdBy, creator.id))
      .leftJoin(taker, eq(requests.takenOnBy, taker.id))
      .leftJoin(selectedAssignee, eq(requests.assignedTo, selectedAssignee.id))
      .leftJoin(projects, and(eq(requests.projectId, projects.id), eq(projects.orgId, auth.orgId)))
      .where(visible),
    db
      .select({
        id: comments.id,
        body: comments.body,
        createdAt: comments.createdAt,
        authorName: profiles.fullName,
        // #623: the people it mentions, by their current names.
        mentions: mentionNames(comments.body),
      })
      .from(comments)
      .innerJoin(requests, eq(comments.requestId, requests.id))
      .leftJoin(profiles, eq(comments.authorId, profiles.id))
      .where(and(eq(comments.requestId, requestId), visible))
      .orderBy(asc(comments.createdAt)),
    db
      .select({
        id: requestAttachments.id,
        fileName: requestAttachments.fileName,
        mimeType: requestAttachments.mimeType,
        sizeBytes: requestAttachments.sizeBytes,
        uploadedAt: requestAttachments.uploadedAt,
      })
      .from(requestAttachments)
      .innerJoin(requests, eq(requestAttachments.requestId, requests.id))
      .where(
        and(
          eq(requestAttachments.requestId, requestId),
          eq(requestAttachments.orgId, auth.orgId),
          isNotNull(requestAttachments.uploadedAt),
          not(prdUpload),
          visible,
        ),
      )
      .orderBy(asc(requestAttachments.createdAt)),
  ]);

  if (!request) return null;
  const [standing, metricNames] = await Promise.all([
    reviewerStanding(auth.orgId, outstandingReviewers(request.reviewers)),
    // The definitions' current names (#198); no statement unless the prediction names one.
    currentMetricNames({ orgId: auth.orgId }, [request.expectedImpact]),
  ]);
  const reviewState = reviewStateFrom(request.reviewers, standing);
  const { guestSubmissionState: state, takenOnByName, ...saved } = withoutReviewers(request);
  // #212: who filed it and who took it on, for the Request's Guest submission notice.
  const guestSubmission = state
    ? { state, submitterName: request.creatorName, takenOnBy: request.takenOnBy, takenOnByName }
    : null;
  // #280 (B9): the answers an edit would clear, for the Edit dialog's warning.
  const answeredReviews = answeredReviewsOf(request.reviewers, standing.name);
  return {
    request: {
      ...saved,
      guestSubmission,
      reviewState,
      answeredReviews,
      metricNames,
      journeyOutline: outlineFor(auth, request),
      pickupBlockedReason: pickupBlockedReason({ ...request, guestSubmission: state }),
    },
    comments: requestComments,
    attachments,
  };
}

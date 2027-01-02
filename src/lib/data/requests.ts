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
  followUpReason,
  openReviewers,
  pickupBlockedReason,
  reviewAnswers,
  reviewerOutline,
  withoutReviewers,
} from "./request-read-columns";
import { dueSoonOrOverdueCondition, journeyStatusCondition, requesterColumn } from "@/lib/request-journey-sql";
import type { FinishedView } from "@/lib/request-workspace";
import { isUuid } from "@/lib/uuid";
import { mentionNames, subscribedColumn } from "@/lib/request-subscriptions";
import type { ListCounts } from "@/lib/request-overview";
import { missingPrd, type PickupBlock } from "@/lib/request-pickup";
import type { RequestAttachment, RequestComment, RequestDetail } from "@/components/requests/detail-view";

// Plan item 1.9: the Requests workspace reads moved here from
// src/app/(app)/requests-workspace.tsx without changing the SQL or the
// workspace guard. Every statement is scoped by auth.orgId, and everyone in the
// workspace reads every Request in it (#665).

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
  "expectedImpact" | "reviewers" | "noMeasurableImpactReason" | "statusCounts" | "prdUrl" | "prdAttachmentId"
> & { pickupBlockedReason: PickupBlock | null; reviewState: ReviewState | null; needsPrd: boolean };

/** Rows as the list shows them. Review state counts only reviewers still in
 * the workspace (reviewStatesOf), the same rule as the reviewers panel. */
async function toListRows(auth: MemberAuth, rows: ListRowRecord[]): Promise<RequestListRow[]> {
  const states = await reviewStatesOf(auth.orgId, rows);
  return rows.map(({ expectedImpact, noMeasurableImpactReason, statusCounts, prdUrl, prdAttachmentId, ...row }) => {
    void statusCounts;
    const facts = { ...row, expectedImpact, noMeasurableImpactReason, prdUrl, prdAttachmentId };
    return {
      ...withoutReviewers(row),
      pickupBlockedReason: pickupBlockedReason(facts),
      // #534: the badge.
      needsPrd: row.status === "open" && missingPrd(facts),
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
  /** A212: every Request the reader can see, by status, for the list's group headers; #717: Due soon or overdue's too,
   * and each Project's, for the status menu, so Open and In progress are exact past MAX_REQUESTS_QUERY. */
  statusCounts: ListCounts;
};

export type RequestDetailData = {
  request: RequestDetail;
  comments: RequestComment[];
  attachments: RequestAttachment[];
};

/**
 * A212: each journey status's count of the Requests `auth` can see, under the same `seeable` rule as the rows, and
 * (#717, decision 2 on spec #715) Due soon or overdue's on `now`'s UTC date, for the workspace and for each Project,
 * so a Project page's status menu and headers count that Project exactly, Open and In progress past the list's cap
 * too. An uncorrelated subquery, so Postgres reads it once for each half of the list's statement; the inner
 * `requests` is the one the journey conditions name.
 */
function statusCountsOf(auth: MemberAuth, now: Date) {
  const statuses = ["open", "in_progress", "done", "measuring", "closed"] as const;
  const count = (where: SQL) => sql`count(*) filter (where ${where})::int`;
  const columns = sql.join(
    [
      ...statuses.map((status) => sql`${count(journeyStatusCondition(status))} as ${sql.raw(status)}`),
      sql`${count(dueSoonOrOverdueCondition(now))} as due`,
    ],
    sql`, `,
  );
  const names = [...statuses, "due"];
  const byProject = sql`select coalesce(${requests.projectId}::text, 'none') as project, ${columns} from ${requests} where ${seeable(auth)} group by 1`;
  const counts = sql.raw(`jsonb_build_object(${names.map((name) => `'${name}', ${name}`).join(", ")})`);
  const totals = sql.raw(names.map((name) => `'${name}', coalesce(sum(${name}), 0)::int`).join(", "));
  const any = sql.raw(statuses.join(" + "));
  return sql<ListCounts>`(select jsonb_build_object(${totals}, 'projects', coalesce(jsonb_object_agg(project, ${counts}) filter (where ${any} > 0), '{}'::jsonb)) from (${byProject}) as counted)`;
}

/** The list select, scoped to the workspace. With `counts`, each row also
 * carries the status counts (statusCountsOf); without, null. */
function listRows(auth: MemberAuth, statusWhere: SQL, limit: number, counts: Date | null = null) {
  const assignee = alias(profiles, "request_list_assignee");
  // #636: the row names the Requester as the side panel's card does (request-side-panel.ts): requesterOf's person,
  // so a handed-over Request names whoever has it now, and "Former member" once they've left the workspace.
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
      prdUrl: requests.prdUrl,
      prdAttachmentId: requests.prdAttachmentId,
      statusCounts: counts ? statusCountsOf(auth, counts) : sql<ListCounts | null>`null::jsonb`,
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
 * note or a finished group's Show more applies. Both halves' rows also carry
 * each status's full count (A212, #717), so the counts arrive with either; with
 * no row to carry them, the reader can see no Request, so each count is 0.
 */
export async function loadRequestList(auth: MemberAuth, now = new Date()): Promise<RequestList> {
  const records = await listRows(auth, active, MAX_REQUESTS_QUERY + 1, now).unionAll(
    listRows(auth, finished, DONE_PAGE_SIZE + 1, now),
  );
  const statusCounts = records.find((record) => record.statusCounts)?.statusCounts ?? {
    open: 0,
    in_progress: 0,
    done: 0,
    measuring: 0,
    closed: 0,
    due: 0,
    projects: {},
  };
  const rows = await toListRows(auth, records);
  const working = rows.filter(isActive);
  const done = rows.filter((row) => !isActive(row));
  return {
    rows: [...working.slice(0, MAX_REQUESTS_QUERY), ...done.slice(0, DONE_PAGE_SIZE)],
    activeCapped: working.length > MAX_REQUESTS_QUERY,
    hasOlderFinished: done.length > DONE_PAGE_SIZE,
    statusCounts,
  };
}

/**
 * The next page of finished Requests in `view` older than `beforeId`, newest
 * first, in one statement. The view's condition is the journey module's own
 * (request-journey-sql.ts); "due" is read on `now`'s UTC date. The cursor row is read back
 * under the same workspace visibility rule, so its database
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
 * attachments join back to `requests` with the same workspace check as
 * the Request itself, so nothing is read for a
 * Request the member may not see. Returns null for a malformed id or a
 * Request the member may not see.
 */
export async function loadRequestDetail(auth: MemberAuth, requestId: string): Promise<RequestDetailData | null> {
  if (!isUuid(requestId)) return null;
  const creator = alias(profiles, "request_detail_creator");
  const selectedAssignee = alias(profiles, "request_detail_assignee");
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
        // #721: the saved facts the Activity stream draws from the first render.
        pickedUpAt: requests.pickedUpAt,
        doneAt: requests.doneAt,
        closureCorrections: requests.closureCorrections,
        followUpReason,
        reviewAnswers,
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
  const saved = withoutReviewers(request);
  // #280 (B9): the answers an edit would clear, for the Edit dialog's warning.
  const answeredReviews = answeredReviewsOf(request.reviewers, standing.name);
  return {
    request: {
      ...saved,
      reviewState,
      answeredReviews,
      metricNames,
      // Moments as ISO strings, as the journey's read gives them; the preview reads this copy as JSON.
      pickedUpAt: request.pickedUpAt?.toISOString() ?? null,
      doneAt: request.doneAt?.toISOString() ?? null,
      stepOutline: outlineFor(auth, request),
      pickupBlockedReason: pickupBlockedReason(request),
    },
    comments: requestComments,
    attachments,
  };
}

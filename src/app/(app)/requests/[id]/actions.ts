"use server";

import { canChange, changeable, seeable, seeableSql } from "@/lib/request-access";
import { notify } from "@/lib/notify";
import { deliverAfterResponse } from "@/lib/inbox-delivery";
import { mentionedIds } from "@/lib/comment-mentions";
import { subscribe, subscribers, whoCanSee } from "@/lib/request-subscriptions";
import { CANNOT_CHANGE_REQUESTS, transitionRequests } from "@/lib/request-transition";
import { revalidatePath } from "next/cache";
import * as z from "zod";
import { db, requests, comments, notifications, requestAttachments } from "@/db";
import { and, eq, sql } from "drizzle-orm";
import { guardActiveMember, guardCanComment, guardCanContribute, guardCanChange } from "@/lib/auth-guard";
import { requestPrioritySchema } from "@/lib/request-properties";
import { removeObjects, signDownload } from "@/lib/attachment-storage";
import { callTimings } from "@/lib/request-timings";
import { REOPEN_WINDOW_MS } from "@/lib/reopen-window";
import { isUuid } from "@/lib/uuid";

/** One Request's move: the same rules, copy and statement as a bulk move. */
async function transitionOne(
  move: "pick-up" | "done",
  requestId: string,
  context: { orgId: string },
): Promise<{ success?: boolean; error?: string; sessionExpired?: true; noMeasurableImpact?: true }> {
  if (!isUuid(requestId)) return { error: "Not found" };
  const outcome = await transitionRequests(move, [requestId], context);
  if (outcome.error)
    return { error: outcome.error, ...(outcome.sessionExpired ? { sessionExpired: true as const } : {}) };
  if (!outcome.moved.length) return { error: outcome.failed[0]?.error ?? "Not found" };
  // #309: there's no release to record, so the browser asks no "Is it live?".
  return outcome.noMeasurableImpactIds?.length ? { success: true, noMeasurableImpact: true } : { success: true };
}

export async function pickUpRequest(requestId: string, context: { orgId: string }) {
  return transitionOne("pick-up", requestId, context);
}

export async function markDone(requestId: string, context: { orgId: string }) {
  return transitionOne("done", requestId, context);
}

/** Bulk pick up from the list's selection: one statement for every row. */
export async function pickUpRequests(requestIds: string[], context: { orgId: string }) {
  return transitionRequests("pick-up", requestIds, context);
}

/** Bulk Done from the list's selection: one statement for every row. */
export async function markDoneMany(requestIds: string[], context: { orgId: string }) {
  return transitionRequests("done", requestIds, context);
}

const commentSchema = z.object({
  body: z.string().trim().min(1, "Comment cannot be empty").max(5000, "Comment must be 5,000 characters or fewer"),
});

/** Returns a Request that was just marked Done to In progress: the undo for
 * markDone (the toast's Undo and the Done step's Reopen), not a reverse
 * lifecycle move. It only applies for REOPEN_WINDOW_MS after the saved Done
 * time (requests.done_at, kept by the 0034 stamp_done_at trigger and cleared
 * when this moves the Request back; #278: no longer updated_at, so an
 * unrelated edit can't restart the window), the status row and its unread Done
 * items change together in one statement (#622: a read one stays), and Closed outcomes are a
 * later lifecycle state that never reopens this way. */
export async function undoMarkDone(requestId: string, context: { orgId: string }) {
  if (!isUuid(requestId)) return { error: "Not found" };
  const auth = await guardCanChange(context.orgId, CANNOT_CHANGE_REQUESTS);
  if ("error" in auth) return auth;

  // One CTE: the conditional UPDATE and the DELETE of the Done notification
  // commit or fail together, and the DELETE only runs when the UPDATE matched.
  const windowStart = new Date(Date.now() - REOPEN_WINDOW_MS);
  const rows = await db.execute<{ status: "in_progress" }>(sql`
    with u as (
      update ${requests}
      set "status" = ${"in_progress"}::request_status
      where ${requests.id} = ${requestId}
        and ${requests.orgId} = ${auth.orgId}
        and ${requests.exceptionClosure} is null
        and ${requests.outcomeClosure} is null
        and (${requests.releaseState} is null or ${requests.releaseState}->'release'='null'::jsonb)
        and ${requests.status} = ${"done"}::request_status
        and ${requests.doneAt} > ${windowStart.toISOString()}::timestamptz
      returning ${requests.id}, ${requests.status}
    ), d as (
      delete from ${notifications}
      where ${notifications.requestId} = ${requestId}
        and ${notifications.orgId} = ${auth.orgId}
        and ${notifications.type} = ${"request_done"}::notification_type
        and ${notifications.readAt} is null
        and exists (select 1 from u)
      returning ${notifications.id}
    )
    select u.status as status from u
  `);
  const updated = rows[0];

  if (!updated) {
    const [req] = await db
      .select({ status: requests.status, doneAt: requests.doneAt })
      .from(requests)
      .where(and(eq(requests.id, requestId), eq(requests.orgId, auth.orgId)));

    if (!req) return { error: "Not found" };
    if (req.status !== "done") {
      return { error: "This Request is not Done. Refresh to see its current state." };
    }
    if (!req.doneAt || req.doneAt.getTime() <= windowStart.getTime()) {
      return { error: "Undo is only offered right after a Request is marked Done. Further work needs a new Request." };
    }
    return {
      error: "This Request changed before Lane could undo. Refresh and try again.",
    };
  }

  revalidatePath("/");
  revalidatePath(`/requests/${requestId}`);
  return { success: true as const, status: updated.status };
}

/** Adds a comment and its notifications in ONE statement (plan item 2.5).
 * Any active member comments on a Request they can see, Viewers included
 * (#661, `guardCanComment`). A data-modifying CTE reads the Request under the
 * workspace guard (and, for a guest, the creator guard), inserts the comment
 * from that row, writes a
 * comment_added notification for each of the Request's subscribers who can
 * see it (#621), never the author, and subscribes the author.
 *
 * Decision D2 (plan item 2.5, as decision 8.17 for lifecycle moves): the
 * comment and its notifications commit or fail together, so a failed
 * notification insert now fails the comment instead of being logged and
 * dropped. The new comment's id comes back for the pending-comment overlay. */
export async function addComment(requestId: string, formData: FormData, context: { orgId: string }) {
  if (!isUuid(requestId)) return { error: "Not found" };
  const auth = await guardCanComment(context.orgId, "Not found");
  if ("error" in auth) return auth;

  const parsed = commentSchema.safeParse({ body: formData.get("body") });
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message };
  }

  // #623: the people the body mentions, kept only while they can see the Request. The tokens are the only list: the
  // client's names are never read. Your own mention is dropped, so it makes no item and leaves your row to "commented".
  const mentioned = mentionedIds(parsed.data.body).filter((id) => id !== auth.userId);

  // Anyone who can see the Request comments; anything else reads as missing,
  // the same answer as another workspace's or a malformed id.
  // Each person gets one item: the people mentioned get "mentioned you" (even after Unsubscribe), the other
  // subscribers the plain comment item. Each item's detail is the comment's id, so delivery reads its text (#626).
  const rows = await db.execute<{ id: string; created_at: Date | string }>(sql`
    with r as (
      select ${requests.id}, ${requests.orgId}
      from ${requests}
      where ${requests.id} = ${requestId}
        ${seeableSql(auth)}
    ), c as (
      insert into ${comments} ("request_id", "author_id", "body")
      select r.id, ${auth.userId}, ${parsed.data.body} from r
      returning ${comments.id}, ${comments.createdAt}
    ), m as (
      select ${whoCanSee(sql`r.org_id`, sql`r.id`, mentioned)} as people from r
    ), n as (
      select ${notify(sql<string[]>`array(select unnest(${subscribers(sql`r.org_id`, sql`r.id`)}) except select unnest(m.people))`, sql`r.org_id`, "comment_added", sql`r.id`, auth.userId, sql`c.id::text`)} as sent
      from r cross join c cross join m
    ), mn as (
      select ${notify(sql<string[]>`m.people`, sql`r.org_id`, "mentioned", sql`r.id`, auth.userId, sql`c.id::text`)} as sent
      from r cross join c cross join m
    ), s as (
      select ${subscribe("commented", auth.userId, sql`r.org_id`, sql`r.id`)} as subscribed
      from r cross join c
    ), ms as (
      select count(${subscribe("mentioned", sql`person`, sql`r.org_id`, sql`r.id`)}) as subscribed
      from r cross join c cross join m cross join unnest(m.people) as person
    )
    -- Joining n, mn, s and ms runs them: a plain CTE is evaluated only when read.
    select c.id as id, c.created_at as created_at from c cross join n cross join mn cross join s cross join ms
  `);
  const created = rows[0];

  if (!created) {
    return { error: "Not found" };
  }

  revalidatePath(`/requests/${requestId}`);
  // #627: the mentions and comment items go by Slack DM after the response.
  deliverAfterResponse({ orgId: auth.orgId, requestIds: [requestId] });
  return {
    success: true as const,
    comment: { id: created.id, createdAt: new Date(created.created_at) },
  };
}

export async function getAttachmentDownloadUrl(attachmentId: string, context: { orgId: string }) {
  if (!isUuid(attachmentId)) return { error: "File not found" };
  // #265: the private-attachment read, timed as "Attachment download" (a log line; an action has no header).
  const timings = callTimings("Attachment download");
  try {
    return await attachmentDownloadUrl(attachmentId, context, timings.time);
  } finally {
    timings.finish();
  }
}

async function attachmentDownloadUrl(
  attachmentId: string,
  context: { orgId: string },
  time: ReturnType<typeof callTimings>["time"],
) {
  const auth = await time("session", () => guardActiveMember(context.orgId, "File not found"));
  if ("error" in auth) return auth;

  const [attachment] = await time("data", () =>
    db
      .select({
        storagePath: requestAttachments.storagePath,
        fileName: requestAttachments.fileName,
      })
      .from(requestAttachments)
      .innerJoin(requests, eq(requestAttachments.requestId, requests.id))
      .where(
        and(
          eq(requestAttachments.id, attachmentId),
          eq(requestAttachments.orgId, auth.orgId),
          seeable(auth),
          sql`${requestAttachments.uploadedAt} is not null`,
        ),
      )
      .limit(1),
  );

  if (!attachment) return { error: "File not found" };

  try {
    return { success: true, url: await time("data", () => signDownload(attachment.storagePath, attachment.fileName)) };
  } catch (error) {
    console.error("[request/attachments] download signing failed:", error);
    return { error: "Lane couldn’t prepare this download. Try again." };
  }
}

/** Priority is a triage signal on the row. It never changes status,
 * assignment or what anyone may do. Whoever can change the Request sets it,
 * as the full editor does. */
export async function setRequestPriority(requestId: string, priority: unknown, context: { orgId: string }) {
  if (!isUuid(requestId)) return { error: "Not found" };
  const parsed = requestPrioritySchema.safeParse(priority);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const auth = await guardCanContribute(context.orgId, CANNOT_CHANGE_REQUESTS);
  if ("error" in auth) return auth;

  const [updated] = await db
    .update(requests)
    .set({ priority: parsed.data })
    .where(
      and(
        eq(requests.id, requestId),
        changeable(auth),
        eq(requests.status, "open"),
        sql`${requests.exceptionClosure} is null`,
      ),
    )
    .returning({ priority: requests.priority });

  if (!updated) return { error: "Request not found" };

  revalidatePath("/");
  revalidatePath(`/requests/${requestId}`);
  return { success: true as const, priority: updated.priority };
}

/** The requester (or an admin) deletes a Request nobody has picked up yet. It
 * goes for good: its comments, files, notifications and reviews go with it.
 * Once work starts, a Request can only end with a result or a reason. */
export async function deleteRequest(
  requestId: string,
  context: { orgId: string },
): Promise<{ success: true } | { error: string; sessionExpired?: true }> {
  if (!isUuid(requestId)) return { error: "Not found" };
  const auth = await guardCanContribute(context.orgId, "Not found");
  if ("error" in auth) return auth;

  const result = await db.transaction(async (tx): Promise<{ error: string } | { files: string[] }> => {
    const [request] = await tx
      .select({ status: requests.status, createdBy: requests.createdBy, releaseState: requests.releaseState })
      .from(requests)
      .where(and(eq(requests.id, requestId), seeable(auth)))
      .for("update");
    if (!request) return { error: "Not found" };
    if (!canChange(auth, request)) return { error: "Only the Requester or a workspace admin can delete this Request." };
    if (request.status !== "open")
      return { error: "Work has started, so this Request can’t be deleted. Close it without a result instead." };
    const files = await tx
      .select({ storagePath: requestAttachments.storagePath })
      .from(requestAttachments)
      .where(and(eq(requestAttachments.requestId, requestId), eq(requestAttachments.orgId, auth.orgId)));
    await tx
      .delete(requests)
      .where(and(eq(requests.id, requestId), eq(requests.orgId, auth.orgId), eq(requests.status, "open")));
    return { files: files.map((f) => f.storagePath) };
  });
  if ("error" in result) return result;

  // The rows are gone; a stored file left behind is unreachable, so log rather than fail.
  if (result.files.length) {
    const { error } = await removeObjects(result.files);
    if (error) console.error("[request/delete] file cleanup failed", { count: result.files.length, kind: error.name });
  }

  revalidatePath("/");
  return { success: true };
}

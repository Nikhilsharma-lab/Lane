import "server-only";
import { revalidatePath } from "next/cache";
import { and, eq, gt, isNull, or, sql } from "drizzle-orm";
import { db, requestAttachments, requests } from "@/db";
import type { MemberAuth } from "./auth-guard";
import { removeObjects } from "./attachment-storage";
import { MAX_ATTACHMENT_FILES } from "./request-attachments";
import { changeable } from "./request-access";
import type { RequestTx, StoredRequest } from "./request-change-store";
import { journeyStatus } from "./request-journey";
import { PRD_LOCKED, type PrdFile } from "./request-prd";

/**
 * A Request's PRD as a file (#533; decided on #496). It is a request_attachments row, uploaded through the attachment
 * actions into the same private bucket, and `requests.prd_attachment_id` names it. This module owns the Storage path
 * of every Request file: an attachment's is `<workspace>/<Request>/<id>`, and a PRD upload's is
 * `<workspace>/<Request>/prd/<id>` from the moment it is reserved. Nothing else marks a PRD upload: no column says so
 * (#496 refused a role column), and the path is set by the server only. The mark keeps PRD uploads out of the
 * attachments' five files and 25 MB, and out of the Request's Files.
 */
export function attachmentUploadPath(orgId: string, requestId: string, attachmentId: string): string {
  return `${orgId}/${requestId}/${attachmentId}`;
}

export function prdUploadPath(orgId: string, requestId: string, attachmentId: string): string {
  return `${orgId}/${requestId}/prd/${attachmentId}`;
}

/** Whether a stored path is a PRD upload's. */
export function isPrdUploadPath(path: string): boolean {
  return path.split("/")[2] === "prd";
}

/** `isPrdUploadPath` as a condition on request_attachments. */
export const prdUpload = sql`split_part(${requestAttachments.storagePath}, '/', 3) = 'prd'`;

/**
 * An upload that still holds its place in an allowance, the attachments' or the PRD's, on `now`. A cancelled upload's
 * place is free again only after both its upload link has expired and its path holds a confirmed, non-overwritable
 * zero-byte placeholder.
 */
export function holdsItsPlace(now: Date) {
  return or(
    isNull(requestAttachments.discardedAt),
    isNull(requestAttachments.uploadBlockedAt),
    isNull(requestAttachments.uploadExpiresAt),
    gt(requestAttachments.uploadExpiresAt, now),
  );
}

/** The Request's PRD file, as a column of a statement on `requests`: its id, name and size, or null. */
export const prdFileColumn = sql<PrdFile | null>`(select json_build_object('id', f.id, 'fileName', f.file_name, 'sizeBytes', f.size_bytes)
  from public.request_attachments f where f.id = ${requests.prdAttachmentId} and f.uploaded_at is not null)`;

type PrdRow = { id: string; prdAttachmentId: string | null };

/**
 * Sets a Request's PRD to a link, a file or nothing; one replaces the other. A file it replaces is deleted once the
 * Request lets go of it (requests_prd_attachment_fk would refuse it first). Returns the replaced file's stored path,
 * for `removeReplacedPrdFiles` after the transaction commits. The caller has checked the Request is Open; the
 * lock_request_prd trigger refuses the change otherwise.
 */
export async function setRequestPrd(
  tx: RequestTx,
  request: PrdRow,
  next: { prdUrl: string | null; prdAttachmentId: string | null },
): Promise<string[]> {
  await tx.update(requests).set(next).where(eq(requests.id, request.id));
  const replaced = request.prdAttachmentId;
  if (!replaced || replaced === next.prdAttachmentId) return [];
  const removed = await tx
    .delete(requestAttachments)
    .where(and(eq(requestAttachments.id, replaced), eq(requestAttachments.requestId, request.id)))
    .returning({ storagePath: requestAttachments.storagePath });
  return removed.map((file) => file.storagePath);
}

/** Removes replaced PRD files from Storage. Their rows are gone and the change is saved, so a failure is logged only. */
export async function removeReplacedPrdFiles(paths: string[]): Promise<void> {
  const { error } = await removeObjects(paths).catch((thrown: Error) => ({ error: thrown }));
  if (error) console.error("[request/prd] replaced file cleanup failed", { count: paths.length, kind: error.name });
}

/** The Request `auth` may change the PRD of, locked for the change, or why not. */
export async function lockPrdRequest(
  tx: RequestTx,
  requestId: string,
  auth: MemberAuth,
): Promise<{ request: StoredRequest } | { error: string; locked?: true }> {
  const [stored] = await tx
    .select()
    .from(requests)
    .where(and(eq(requests.id, requestId), changeable(auth)))
    .for("update");
  if (!stored) return { error: "Request unavailable." };
  if (journeyStatus(stored).status !== "open") return { error: PRD_LOCKED, locked: true };
  return { request: stored };
}

/**
 * The shape of both PRD actions (#532, #535), once each has checked its input and its caller: in one transaction, the
 * Request locked and found Open (`lockPrdRequest`), then `change` on it, which answers a refusal or the stored files
 * it replaced. Those are removed once the change has committed. If anything throws, the files `change` pushed onto
 * `copied` are removed, since nothing kept them, and `failed` answers. On success the list and the Request page reload.
 */
export async function changeOpenPrd(
  auth: MemberAuth,
  requestId: string,
  failed: string,
  change: (tx: RequestTx, request: StoredRequest) => Promise<{ error: string } | { replaced: string[] }>,
  copied: string[] = [],
): Promise<{ success: true } | { error: string }> {
  try {
    const result = await db.transaction(async (tx) => {
      const locked = await lockPrdRequest(tx, requestId, auth);
      return "error" in locked ? { error: locked.error } : change(tx, locked.request);
    });
    if ("error" in result) return result;
    if (result.replaced.length) await removeReplacedPrdFiles(result.replaced);
  } catch {
    if (copied.length) await removeReplacedPrdFiles(copied);
    return { error: failed };
  }
  revalidatePath("/");
  revalidatePath(`/requests/${requestId}`);
  return { success: true };
}

/**
 * Why a PRD upload can't be reserved now, or null. The PRD's allowance is one file: another PRD upload still in
 * progress on the Request refuses a second. A cancelled one holds its place, as an attachment's does, until its
 * upload link expires, up to five at a time, so cancelling can't mint upload links without end.
 */
export async function prdAllowanceRefusal(tx: RequestTx, requestId: string, orgId: string): Promise<string | null> {
  const now = new Date();
  const held = await tx
    .select({ discardedAt: requestAttachments.discardedAt, uploadExpiresAt: requestAttachments.uploadExpiresAt })
    .from(requestAttachments)
    .where(
      and(
        eq(requestAttachments.requestId, requestId),
        eq(requestAttachments.orgId, orgId),
        prdUpload,
        isNull(requestAttachments.uploadedAt),
        holdsItsPlace(now),
      ),
    );
  const uploading = held.some(
    (file) => !file.discardedAt && (!file.uploadExpiresAt || file.uploadExpiresAt.getTime() > now.getTime()),
  );
  if (uploading) return PRD_FILE_UPLOADING;
  if (held.length >= MAX_ATTACHMENT_FILES) return PRD_FILE_HELD;
  return null;
}

export const PRD_FILE_UPLOADING = "Another PRD or brief file is still uploading. Try again once it has finished.";
export const PRD_FILE_HELD =
  "A recently cancelled upload may hold the PRD or brief’s place for up to 2 hours. Try again later.";

import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { type db, requestAttachments, requests } from "@/db";
import type { MemberAuth } from "./auth-guard";
import { copyObject } from "./attachment-storage";
import { seeable, seeableSql } from "./request-access";
import { PARENT_HAS_NO_PRD, PRD_ALREADY_SET, type ParentPrd } from "./request-prd";
import { prdAllowanceRefusal, prdUploadPath, setRequestPrd } from "./request-prd-file";

/**
 * A Follow-up's reuse of its immediate parent's PRD (#535, decided on #515). Never automatic: creating a Follow-up
 * copies nothing. Its Requester or an Admin copies it on purpose, and it is a copy, never a pointer: a link copies the
 * URL, a file is copied in Storage into a new attachment row on the Follow-up, within its own PRD allowance. From then
 * on it follows the normal PRD rules. Nothing records the reuse; the Request page compares when it loads.
 */

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Access = Pick<MemberAuth, "orgId" | "userId" | "role">;
type FollowUpRow = typeof requests.$inferSelect;

const parent = alias(requests, "prd_parent");

/**
 * The Request's immediate parent (`follow_up_of`), as a column of a statement on `requests`, when `auth` can see it
 * and it has a PRD; else null. Only a Follow-up has one: an Iteration's Same problem link isn't a parent.
 */
export function parentPrdColumn(auth: Access) {
  return sql<ParentPrd | null>`(select json_build_object('id', ${parent.id}, 'title', ${parent.title},
      'prdUrl', ${parent.prdUrl}, 'file', (select json_build_object('fileName', f.file_name, 'sizeBytes', f.size_bytes)
        from public.request_attachments f where f.id = ${parent.prdAttachmentId} and f.uploaded_at is not null))
    from public.requests ${parent} where ${parent.id} = ${requests.followUpOf} ${seeableSql(auth, parent)}
      and (${parent.prdUrl} is not null or ${parent.prdAttachmentId} is not null))`;
}

/**
 * Copies the parent's PRD onto `followUp`, which the caller has locked and found Open (`lockPrdRequest`). Refused
 * when the Follow-up already has a PRD, or has no parent with one. A copied file's new stored path is pushed onto
 * `copied` before its row is written, so the caller can remove it if the transaction doesn't commit.
 */
export async function copyParentPrd(
  tx: Transaction,
  followUp: FollowUpRow,
  auth: MemberAuth,
  copied: string[],
): Promise<{ error: string } | { copied: true }> {
  if (followUp.prdUrl || followUp.prdAttachmentId) return { error: PRD_ALREADY_SET };
  if (!followUp.followUpOf) return { error: PARENT_HAS_NO_PRD };
  const [source] = await tx
    .select({
      prdUrl: requests.prdUrl,
      storagePath: requestAttachments.storagePath,
      fileName: requestAttachments.fileName,
      mimeType: requestAttachments.mimeType,
      sizeBytes: requestAttachments.sizeBytes,
    })
    .from(requests)
    .leftJoin(
      requestAttachments,
      and(eq(requestAttachments.id, requests.prdAttachmentId), sql`${requestAttachments.uploadedAt} is not null`),
    )
    .where(and(eq(requests.id, followUp.followUpOf), seeable(auth)));
  if (source?.prdUrl) {
    await setRequestPrd(tx, followUp, { prdUrl: source.prdUrl, prdAttachmentId: null });
    return { copied: true };
  }
  if (!source?.storagePath || !source.fileName || !source.mimeType || !source.sizeBytes)
    return { error: PARENT_HAS_NO_PRD };
  const refusal = await prdAllowanceRefusal(tx, followUp.id, auth.orgId);
  if (refusal) return { error: refusal };
  const id = randomUUID();
  const storagePath = prdUploadPath(auth.orgId, followUp.id, id);
  copied.push(storagePath);
  await copyObject(source.storagePath, storagePath);
  await tx.insert(requestAttachments).values({
    id,
    orgId: auth.orgId,
    requestId: followUp.id,
    uploadedBy: auth.userId,
    storagePath,
    fileName: source.fileName,
    mimeType: source.mimeType,
    sizeBytes: source.sizeBytes,
    uploadedAt: new Date(),
  });
  await setRequestPrd(tx, followUp, { prdUrl: null, prdAttachmentId: id });
  return { copied: true };
}

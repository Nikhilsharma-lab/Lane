import { callAction } from "@/lib/action-call";
import { thrownMessage } from "@/lib/failure-messages";
import {
  discardAttachmentUpload,
  finalizeAttachmentUpload,
  prepareAttachmentUpload,
} from "../../intake/attachment-actions";
import { uploadToSignedUrl } from "../../intake/intake-uploads-signed-url";

/**
 * The Request page's PRD file (#533): prepared as the PRD's own upload, stored at its signed URL, then finalized,
 * which makes it the PRD in place of a link or an earlier file. An upload that doesn't land is discarded, so the next
 * try isn't refused as a second file. Answers the error to show, or null once it is the PRD.
 */
export async function uploadPrdFile(requestId: string, file: File, orgId: string): Promise<string | null> {
  const context = { orgId };
  let attachmentId: string | null = null;
  try {
    const prepared = await callAction(() =>
      prepareAttachmentUpload(
        { requestId, fileName: file.name, mimeType: file.type, sizeBytes: file.size, prd: true },
        context,
      ),
    );
    if (!prepared.success) return prepared.error.message;
    const reserved = prepared.attachmentId;
    attachmentId = reserved;
    const body = file.type === prepared.mimeType ? file : new File([file], file.name, { type: prepared.mimeType });
    await uploadToSignedUrl(prepared.signedUrl, body, () => {});
    const finalized = await callAction(() => finalizeAttachmentUpload({ requestId, attachmentId: reserved }, context));
    if (finalized.success) return null;
    return (await discardUnlessLanded(requestId, reserved, context)) === "landed" ? null : finalized.error.message;
  } catch (error) {
    if (attachmentId && (await discardUnlessLanded(requestId, attachmentId, context)) === "landed") return null;
    return thrownMessage(error, "The file did not finish uploading. Try again.");
  }
}

/**
 * Discards an upload that seemed not to land. "landed" when it had in fact landed, so it is the PRD after all; else
 * "discarded", which is also the answer when the discard itself couldn't be asked.
 */
async function discardUnlessLanded(
  requestId: string,
  attachmentId: string,
  context: { orgId: string },
): Promise<"landed" | "discarded"> {
  try {
    const result = await callAction(() => discardAttachmentUpload({ requestId, attachmentId }, context));
    return result.success && result.alreadyUploaded ? "landed" : "discarded";
  } catch {
    return "discarded";
  }
}

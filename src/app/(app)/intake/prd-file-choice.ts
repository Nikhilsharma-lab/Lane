import type { QueuedAttachment } from "./intake-uploads";

/**
 * The PRD file chosen in the Request form (#533). It waits with the attachments, marked as the PRD, and uploads
 * after saving as the PRD's own upload; it is never one of the five attachments. Choosing another replaces it.
 */
export function withPrdFile(attachments: QueuedAttachment[], file: File): QueuedAttachment[] {
  return [
    ...withoutPrdFile(attachments),
    { key: crypto.randomUUID(), file, status: "queued", progress: 0, attachmentId: null, error: null, prd: true },
  ];
}

export function withoutPrdFile(attachments: QueuedAttachment[]): QueuedAttachment[] {
  return attachments.filter((attachment) => !attachment.prd);
}

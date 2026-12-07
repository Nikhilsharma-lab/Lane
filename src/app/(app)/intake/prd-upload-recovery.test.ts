/**
 * #533: a PRD file chosen in the Request form uploads after saving, with the attachments, and upload recovery keeps
 * it as it keeps them: a failed PRD upload is named for recovery and retried as the PRD's own upload. Seam: the
 * form's upload session, with only the transport and the browser's record faked (as attachment-recovery.test.ts).
 */
import { expect, it } from "vitest";
import type { UnfinishedUploads } from "@/lib/unfinished-uploads";
import { createIntakeSession, type QueuedAttachment } from "./intake-uploads";

const queued = (name: string, prd?: true): QueuedAttachment => ({
  key: name,
  file: new File([`bytes-${name}`], name, { type: "application/pdf" }),
  status: "queued",
  progress: 0,
  attachmentId: null,
  error: null,
  ...(prd ? { prd } : {}),
});

it("uploads a PRD file as the PRD, keeps it for recovery when it fails, and retries it as the PRD", async () => {
  let record: UnfinishedUploads | null = null;
  const prepared: { fileName: string; prd?: boolean }[] = [];
  const finished: string[] = [];
  let failPrd = true;
  const session = createIntakeSession({
    scope: crypto.randomUUID(),
    prepare: async ({ fileName, prd }) => {
      prepared.push({ fileName, prd });
      return {
        success: true,
        attachmentId: `reserved-${fileName}-${prepared.length}`,
        signedUrl: "https://storage.invalid",
        mimeType: "application/pdf",
      };
    },
    put: async (_url, file) => {
      if (failPrd && file.name === "prd.pdf") throw new Error("Transfer failed");
    },
    finalize: async () => ({ success: true }),
    discard: async () => ({ success: true }),
    record: {
      read: () => record,
      write: (value) => {
        record = value.files.length ? value : null;
        return true;
      },
      clear: () => {
        record = null;
        return true;
      },
    },
    clearDraft: () => {},
  });
  session.attach({ busy: () => {}, finish: (id) => void finished.push(id) });

  await session.save({
    run: async () => ({ success: true, requestId: "saved-request" }),
    title: "Invoices are hard to find",
    attachments: [queued("notes.pdf"), queued("prd.pdf", true)],
    saved: () => {},
    failed: () => {
      throw new Error("Not saved");
    },
  });
  expect(prepared).toEqual([{ fileName: "notes.pdf" }, { fileName: "prd.pdf", prd: true }]);
  expect(session.getSnapshot().phase).toBe("recovery");
  expect(record).toMatchObject({ requestId: "saved-request", files: [{ name: "prd.pdf" }] });

  failPrd = false;
  await session.retry();
  expect(prepared.at(-1)).toEqual({ fileName: "prd.pdf", prd: true });
  expect(finished).toEqual(["saved-request"]);
  expect(record).toBeNull();
  await session.detach();
});

import { createIntakeSession } from "./intake-uploads";
import type { UnfinishedUploads } from "@/lib/unfinished-uploads";

function owner(overrides: Partial<Parameters<typeof createIntakeSession>[0]> = {}) {
  let record: UnfinishedUploads | null = null;
  let draft = "An unsaved problem";
  let prepared = 0;
  const failures: unknown[] = [];
  const saved: string[] = [];
  const finished: string[] = [];
  const session = createIntakeSession({
    scope: crypto.randomUUID(),
    prepare: async ({ fileName }) => {
      prepared++;
      return {
        success: true,
        attachmentId: `attachment-${fileName}`,
        signedUrl: "https://storage.invalid/upload",
        mimeType: "image/png",
      };
    },
    put: async () => {},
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
    clearDraft: () => {
      draft = "";
    },
    ...overrides,
  });
  session.attach({
    busy: () => {},
    finish: (id) => {
      finished.push(id);
    },
  });
  return { session, failures, saved, finished, draft: () => draft, prepared: () => prepared, record: () => record };
}

export { owner };

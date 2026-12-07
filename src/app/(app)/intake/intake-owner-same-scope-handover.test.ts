import { expect, it } from "vitest";
import type { UnfinishedUploads } from "@/lib/unfinished-uploads";
import { owner } from "./intake-owner-fixtures";

it("does not let a second same-scope owner replace a pending save's recovery record", async () => {
  let record: UnfinishedUploads | null = null;
  const records = {
    read: () => record,
    write: (value: UnfinishedUploads) => {
      record = value.files.length ? value : null;
      return true;
    },
    clear: () => {
      record = null;
      return true;
    },
  };
  const scope = crypto.randomUUID();
  const first = owner({ scope, record: records });
  const pending = Promise.withResolvers<{ success: true; requestId: string }>();
  const saving = first.session.save({
    run: () => pending.promise,
    title: "First problem",
    attachments: [],
    saved: () => {},
    failed: () => {},
  });
  first.session.detach();
  const second = owner({ scope, record: records });
  let secondSaves = 0;
  await second.session.save({
    run: async () => {
      secondSaves++;
      return { success: true, requestId: "second" };
    },
    title: "Second problem",
    attachments: [],
    saved: () => {},
    failed: () => {},
  });
  expect(secondSaves).toBe(0);
  pending.resolve({ success: true, requestId: "first" });
  await saving;
  expect(first.finished).toEqual([]);
  expect(second.finished).toEqual([]);
  second.session.detach();
});

it("hands unpersisted reservation metadata to the next same-scope owner instead of allowing another save", async () => {
  const scope = crypto.randomUUID();
  let stored: UnfinishedUploads | null = null;
  const record = {
    read: () => stored,
    write: (value: UnfinishedUploads) => {
      if (value.files.some((file) => file.attachmentId)) return false;
      stored = value;
      return true;
    },
    clear: () => {
      stored = null;
      return true;
    },
  };
  const first = owner({
    scope,
    record,
    discard: async () => ({
      success: false,
      error: { code: "storage_unavailable", message: "Cleanup not confirmed." },
    }),
  });
  await first.session.save({
    run: async () => ({ success: true, requestId: "first" }),
    title: "First problem",
    attachments: [
      {
        key: "a",
        file: new File(["bytes"], "a.png", { type: "image/png" }),
        status: "queued",
        progress: 0,
        attachmentId: null,
        error: null,
      },
    ],
    saved: () => {},
    failed: () => {},
  });
  await first.session.detach();
  const second = owner({ scope, record });
  let saves = 0;
  await second.session.save({
    run: async () => {
      saves++;
      return { success: true, requestId: "second" };
    },
    title: "Second problem",
    attachments: [],
    saved: () => {},
    failed: () => {},
  });
  expect(saves).toBe(0);
  expect(second.session.getSnapshot()).toMatchObject({
    phase: "lost",
    lost: { requestId: "first", files: [{ key: "a", name: "a.png", attachmentId: "attachment-a.png" }] },
  });
  second.session.detach();
});

it("late upload progress cannot rewrite a later operation or same-scope form", async () => {
  let late: ((progress: number) => void) | undefined;
  const app = owner({
    put: async (_url, _file, progress) => {
      late = progress;
    },
  });
  await app.session.save({
    run: async () => ({ success: true, requestId: "saved-request" }),
    title: "Problem",
    attachments: [
      {
        key: "a",
        file: new File(["bytes"], "a.png", { type: "image/png" }),
        status: "queued",
        progress: 0,
        attachmentId: null,
        error: null,
      },
    ],
    saved: () => {},
    failed: () => {},
  });
  late?.(3);
  expect(app.session.getSnapshot().files[0]).toMatchObject({ status: "uploaded", progress: 100 });
  await app.session.detach();
});

it("a superseded mounted form cannot overwrite the newer form's persisted draft", async () => {
  const scope = crypto.randomUUID();
  let draft = "First";
  const first = owner({ scope });
  first.session.persistDraft(() => true);
  const second = owner({ scope });
  second.session.persistDraft(() => {
    draft = "Second";
    return true;
  });
  first.session.persistDraft(() => {
    draft = "Stale first";
    return true;
  });
  expect(draft).toBe("Second");
  await first.session.detach();
  await second.session.detach();
});

it("an earlier owner cannot clear a newer recovery record even for the same saved Request ID", async () => {
  const scope = crypto.randomUUID();
  let stored: UnfinishedUploads | null = null;
  const record = {
    read: () => stored,
    write: (value: UnfinishedUploads) => {
      stored = value.files.length ? value : null;
      return true;
    },
    clear: () => {
      stored = null;
      return true;
    },
  };
  const finalize = async () => ({
    success: false as const,
    error: { code: "storage_unavailable" as const, message: "Not finalized." },
  });
  const first = owner({
    scope,
    record,
    finalize,
    discard: async () => ({
      success: false,
      error: { code: "storage_unavailable", message: "Cleanup not confirmed." },
    }),
  });
  await first.session.save({
    run: async () => ({ success: true, requestId: "same-request" }),
    title: "First",
    attachments: [
      {
        key: "a",
        file: new File(["a"], "a.png", { type: "image/png" }),
        status: "queued",
        progress: 0,
        attachmentId: null,
        error: null,
      },
    ],
    saved: () => {},
    failed: () => {},
  });
  await first.session.detach();
  const second = owner({ scope, record, finalize });
  await second.session.recover();
  second.session.dismissLost();
  await second.session.save({
    run: async () => ({ success: true, requestId: "same-request" }),
    title: "Second",
    attachments: [
      {
        key: "b",
        file: new File(["b"], "b.png", { type: "image/png" }),
        status: "queued",
        progress: 0,
        attachmentId: null,
        error: null,
      },
    ],
    saved: () => {},
    failed: () => {},
  });
  const before = structuredClone(stored);
  await first.session.detach();
  expect(stored).toEqual(before);
  expect(record.read()?.files[0].attachmentId).toBe("attachment-b.png");
  await second.session.detach();
});

it("does not treat a still-mounted owner's retained Files as orphan recovery", async () => {
  const scope = crypto.randomUUID();
  let stored: UnfinishedUploads | null = null;
  let discards = 0;
  const record = {
    read: () => stored,
    write: (value: UnfinishedUploads) => {
      stored = value.files.length ? value : null;
      return true;
    },
    clear: () => {
      stored = null;
      return true;
    },
  };
  const first = owner({
    scope,
    record,
    finalize: async () => ({ success: false, error: { code: "storage_unavailable", message: "Not finalized." } }),
  });
  await first.session.save({
    run: async () => ({ success: true, requestId: "saved-request" }),
    title: "Retained",
    attachments: [
      {
        key: "a",
        file: new File(["a"], "a.png", { type: "image/png" }),
        status: "queued",
        progress: 0,
        attachmentId: null,
        error: null,
      },
    ],
    saved: () => {},
    failed: () => {},
  });
  const second = owner({
    scope,
    record,
    discard: async () => {
      discards++;
      return { success: true };
    },
  });
  expect(second.session.recoveryRecord()).toBeNull();
  await second.session.recover();
  expect(discards).toBe(0);
  expect(record.read()?.files[0].attachmentId).toBe("attachment-a.png");
  await second.session.detach();
  await first.session.detach();
});

it.each([false, true])(
  "a mounted form with no remaining recovery record does not block another save (first saved: %s)",
  async (success) => {
    const scope = crypto.randomUUID();
    const first = owner({ scope });
    await first.session.save({
      run: async () =>
        success
          ? { success: true, requestId: "first" }
          : { success: false, error: { code: "save_failed", message: "Not saved." } },
      title: "First",
      attachments: [],
      saved: () => {},
      failed: () => {},
    });
    const second = owner({ scope });
    let saves = 0;
    await second.session.save({
      run: async () => {
        saves++;
        return { success: true, requestId: "second" };
      },
      title: "Second",
      attachments: [],
      saved: () => {},
      failed: () => {},
    });
    expect(saves).toBe(1);
    expect(second.finished).toEqual(["second"]);
    await first.session.detach();
    await second.session.detach();
  },
);

it("Leave retires its mounted presentation while retaining failed cleanup for the next owner", async () => {
  const scope = crypto.randomUUID();
  let record: UnfinishedUploads | null = null;
  const records = {
    read: () => record,
    write: (value: UnfinishedUploads) => {
      record = value.files.length ? value : null;
      return true;
    },
    clear: () => {
      record = null;
      return true;
    },
  };
  const pending = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  const busy: boolean[] = [];
  const oldPresentation: string[] = [];
  const first = owner({
    scope,
    record: records,
    put: () => {
      started.resolve();
      return pending.promise;
    },
    discard: async () => ({ success: false, error: { code: "storage_unavailable", message: "Retry cleanup." } }),
  });
  first.session.bind({
    busy: (value) => {
      busy.push(value);
    },
    finish: () => {
      oldPresentation.push("finished");
    },
  });
  const saving = first.session.save({
    run: async () => ({ success: true, requestId: "saved-request" }),
    title: "Saved problem",
    attachments: ["first", "second"].map((key) => ({
      key,
      file: new File(["bytes"], `${key}.png`, { type: "image/png" }),
      status: "queued",
      progress: 0,
      attachmentId: null,
      error: null,
    })),
    saved: () => {},
    failed: () => {},
  });
  await started.promise;
  const delayedFocus = first.session.guard(() => {
    oldPresentation.push("focus");
  });
  first.session.leave();
  delayedFocus();
  first.session.syncBusy();
  expect(oldPresentation).toEqual([]);
  expect(busy).toEqual([true]);
  const second = owner({ scope, record: records });
  second.session.persistDraft(() => true);
  pending.reject(new Error("Controlled interrupted transfer"));
  await saving;
  expect(first.prepared()).toBe(1);
  expect(busy).toEqual([true]);
  // The old React form may still be mounted through its exit. It no longer
  // owns recovery; B can reconcile the exact retained reservation afterward.
  expect(second.session.recoveryRecord()).toMatchObject({
    requestId: "saved-request",
    files: [
      { key: "first", name: "first.png", attachmentId: "attachment-first.png" },
      { key: "second", name: "second.png", attachmentId: null },
    ],
  });
  await second.session.recover();
  expect(second.session.getSnapshot().phase).toBe("lost");
  expect(second.session.getSnapshot().lost?.files.every((file) => file.attachmentId === null)).toBe(true);
  first.session.detach();
  second.session.detach();
});

import { expect, it } from "vitest";
import type { UnfinishedUploads } from "@/lib/unfinished-uploads";
import { owner } from "./intake-owner-fixtures";

it("a failed production save retains its draft and starts no attachment reservation", async () => {
  const app = owner();
  await app.session.save({
    run: async () => ({ success: false, error: { code: "save_failed", message: "Saved version changed." } }),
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
    saved: (result) => {
      app.saved.push(result.requestId);
    },
    failed: (error) => {
      app.failures.push(error);
    },
  });
  expect(app.draft()).toBe("An unsaved problem");
  expect(app.prepared()).toBe(0);
  expect(app.saved).toEqual([]);
  expect(app.finished).toEqual([]);
  expect(app.failures).toEqual([{ code: "save_failed", message: "Saved version changed." }]);
  expect(app.session.getSnapshot().busy).toBe(false);
  app.session.detach();
});

it("hands a no-file save off once and never saves it again after completion", async () => {
  const app = owner();
  const pending = Promise.withResolvers<{ success: true; requestId: string }>();
  let saves = 0;
  const input = {
    run: () => {
      saves++;
      return pending.promise;
    },
    title: "Problem",
    attachments: [],
    saved: (result: { requestId: string }) => {
      app.saved.push(result.requestId);
    },
    failed: (error: unknown) => {
      app.failures.push(error);
    },
  };
  const first = app.session.save(input);
  await app.session.save(input);
  pending.resolve({ success: true, requestId: "saved-request" });
  await first;
  await app.session.save(input);
  expect(saves).toBe(1);
  expect(app.saved).toEqual(["saved-request"]);
  expect(app.draft()).toBe("");
  expect(app.finished).toEqual(["saved-request"]);
  expect(app.failures).toEqual([]);
  app.session.detach();
});

it("keeps a saved Request in recovery when its second attachment fails", async () => {
  const transferred: string[] = [];
  const app = owner({
    put: async (_url, file) => {
      transferred.push(file.name);
      if (file.name === "b.png") throw new Error("Connection lost");
    },
  });
  const attachments = ["a", "b"].map((key): import("./intake-uploads").QueuedAttachment => ({
    key,
    file: new File(["bytes"], `${key}.png`, { type: "image/png" }),
    status: "queued",
    progress: 0,
    attachmentId: null,
    error: null,
  }));
  await app.session.save({
    run: async () => ({ success: true, requestId: "saved-request" }),
    title: "Problem",
    attachments,
    saved: (result) => {
      app.saved.push(result.requestId);
    },
    failed: (error) => {
      app.failures.push(error);
    },
  });
  expect(transferred).toEqual(["a.png", "b.png"]);
  expect(app.saved).toEqual(["saved-request"]);
  expect(app.draft()).toBe("");
  expect(app.finished).toEqual([]);
  expect(app.failures).toEqual([]);
  expect(app.record()).toEqual({
    requestId: "saved-request",
    title: "Problem",
    files: [{ key: "b", name: "b.png", attachmentId: null }],
  });
  app.session.detach();
});

it("does not relabel a saved Request as a failed save when its handoff observer throws", async () => {
  const app = owner();
  const attachments = [
    {
      key: "a",
      file: new File(["bytes"], "a.png", { type: "image/png" }),
      status: "queued" as const,
      progress: 0,
      attachmentId: null,
      error: null,
    },
  ];
  await app.session.save({
    run: async () => ({ success: true, requestId: "saved-request" }),
    title: "Problem",
    attachments,
    saved: (result) => {
      app.saved.push(result.requestId);
      throw new Error("Observer failed");
    },
    failed: (error) => {
      app.failures.push(error);
    },
  });
  expect(app.session.getSnapshot()).toMatchObject({ requestId: "saved-request", phase: "recovery", busy: false });
  expect(app.failures).toEqual([]);
  expect(app.record()).toEqual({
    requestId: "saved-request",
    title: "Problem",
    files: [{ key: "a", name: "a.png", attachmentId: null }],
  });
  expect(app.prepared()).toBe(0);
  expect(app.draft()).toBe("");
  app.session.detach();
});

it("keeps saved Files in recovery without preparing when the initial record cannot persist", async () => {
  const app = owner({ record: { read: () => null, write: () => false, clear: () => false } });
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
    saved: (result) => {
      app.saved.push(result.requestId);
    },
    failed: (error) => {
      app.failures.push(error);
    },
  });
  expect(app.prepared()).toBe(0);
  expect(app.session.getSnapshot()).toMatchObject({ requestId: "saved-request", phase: "recovery" });
  expect(app.session.getSnapshot().error).toBeTruthy();
  expect(app.draft()).toBe("");
  expect(app.saved).toEqual(["saved-request"]);
  expect(app.failures).toEqual([]);
  app.session.detach();
});

it("does not PUT when reservation persistence fails and retains a refused discard's ID", async () => {
  let record: UnfinishedUploads | null = null;
  const discarded: string[] = [];
  let puts = 0;
  const app = owner({
    record: {
      read: () => record,
      write: (value) => {
        if (value.files.some((file) => file.attachmentId)) return false;
        record = value;
        return true;
      },
      clear: () => {
        record = null;
        return true;
      },
    },
    put: async () => {
      puts++;
    },
    discard: async ({ attachmentId }) => {
      discarded.push(attachmentId);
      return { success: false, error: { code: "storage_unavailable", message: "Could not confirm cleanup." } };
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
    failed: (error) => {
      app.failures.push(error);
    },
  });
  expect(puts).toBe(0);
  expect(discarded).toEqual(["attachment-a.png"]);
  expect(app.session.getSnapshot().files[0]).toMatchObject({ status: "failed", attachmentId: "attachment-a.png" });
  expect(app.failures).toEqual([]);
  app.session.detach();
});

it("removal and Skip preserve a refused reservation and serialize behind retry", async () => {
  let cleanupAllowed = false;
  const app = owner({
    finalize: async () => ({
      success: false,
      error: { code: "storage_unavailable", message: "Finalize unavailable." },
    }),
    discard: async () =>
      cleanupAllowed
        ? { success: true }
        : { success: false, error: { code: "storage_unavailable", message: "Cleanup unavailable." } },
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
  await app.session.remove("a");
  await app.session.continueWithout();
  expect(app.session.getSnapshot().files[0].attachmentId).toBe("attachment-a.png");
  expect(app.finished).toEqual([]);
  cleanupAllowed = true;
  await app.session.remove("a");
  expect(app.session.getSnapshot().files).toEqual([]);
  expect(app.record()).toBeNull();
  await app.session.continueWithout();
  expect(app.finished).toEqual(["saved-request"]);
  app.session.detach();
});

it("reconciles names-only recovery without PUT and keeps unresolved IDs reachable after Dismiss", async () => {
  const original: UnfinishedUploads = {
    requestId: "old-request",
    title: "Earlier problem",
    origin: 123,
    files: [
      { key: "a", name: "a.png", attachmentId: "reserved-a" },
      { key: "b", name: "b.png", attachmentId: "reserved-b" },
    ],
  };
  let record: UnfinishedUploads | null = original;
  let allowed = false;
  let puts = 0;
  const app = owner({
    record: {
      read: () => record,
      write: (value) => {
        record = value;
        return true;
      },
      clear: () => {
        record = null;
        return true;
      },
    },
    put: async () => {
      puts++;
    },
    discard: async ({ attachmentId }) =>
      attachmentId === "reserved-a"
        ? { success: true, alreadyUploaded: true }
        : allowed
          ? { success: true }
          : { success: false, error: { code: "session_expired", message: "Sign in again." } },
  });
  await app.session.recover();
  expect(app.session.getSnapshot()).toMatchObject({
    phase: "lost",
    files: [],
    lost: { origin: 123, files: [{ key: "b", name: "b.png", attachmentId: "reserved-b" }] },
  });
  app.session.dismissLost();
  expect(record?.files[0].attachmentId).toBe("reserved-b");
  expect(app.session.getSnapshot().phase).toBe("lost");
  allowed = true;
  await app.session.recover();
  expect(record?.files).toEqual([{ key: "b", name: "b.png", attachmentId: null }]);
  app.session.dismissLost();
  expect(record).toBeNull();
  expect(app.session.getSnapshot().phase).toBe("idle");
  expect(puts).toBe(0);
  app.session.detach();
});

it.each([false, true])(
  "preserves the completion intent after the final failed file is removed (explicit Open: %s)",
  async (open) => {
    let canClear = false;
    let retained: UnfinishedUploads | null = null;
    const app = owner({
      put: async () => {
        throw new Error("Transfer failed");
      },
      record: {
        read: () => retained,
        write: (value) => {
          retained = value.files.length ? value : null;
          return true;
        },
        clear: () => {
          if (!canClear) return false;
          retained = null;
          return true;
        },
      },
    });
    const completions: { requestId: string; open: boolean }[] = [];
    app.session.bind({
      busy: () => {},
      finish: (requestId, options) => {
        completions.push({ requestId, open: options?.open ?? false });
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
    await app.session.remove("a");
    expect(app.session.getSnapshot().files).toEqual([]);
    if (open) await app.session.continueWithout({ open: true });
    else await app.session.continueWithout();
    expect(completions).toEqual([]);
    expect(app.session.getSnapshot().phase).toBe("recovery");
    canClear = true;
    if (open) await app.session.continueWithout({ open: true });
    else await app.session.continueWithout();
    await app.session.continueWithout({ open: true });
    expect(completions).toEqual([{ requestId: "saved-request", open }]);
    await app.session.detach();
  },
);

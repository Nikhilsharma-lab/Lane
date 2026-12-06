import { expect, it } from "vitest";
import type { UnfinishedUploads } from "@/lib/unfinished-uploads";
import { owner } from "./intake-owner-fixtures";

it("retries only the unfinished file through the same owner without another save", async () => {
  const transferred: string[] = [];
  let fail = true;
  let saves = 0;
  const app = owner({
    put: async (_url, file) => {
      transferred.push(file.name);
      if (file.name === "b.png" && fail) throw new Error("Connection lost");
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
    run: async () => {
      saves++;
      return { success: true, requestId: "saved-request" };
    },
    title: "Problem",
    attachments,
    saved: (result) => {
      app.saved.push(result.requestId);
    },
    failed: (error) => {
      app.failures.push(error);
    },
  });
  fail = false;
  await app.session.retry();
  await app.session.retry();
  expect(transferred).toEqual(["a.png", "b.png", "b.png"]);
  expect(saves).toBe(1);
  expect(app.finished).toEqual(["saved-request"]);
  expect(app.record()).toBeNull();
  app.session.detach();
});

it.each([false, true])(
  "a detached save clears only its own persisted draft (newer draft detached: %s)",
  async (newer) => {
    let draft = "First draft";
    const scope = crypto.randomUUID();
    const first = owner({
      scope,
      clearDraft: () => {
        draft = "";
      },
    });
    first.session.persistDraft(() => true);
    const pending = Promise.withResolvers<{ success: true; requestId: string }>();
    const saving = first.session.save({
      run: () => pending.promise,
      title: "First problem",
      attachments: [],
      saved: () => {},
      failed: () => {},
    });
    first.session.detach();
    if (newer) {
      const second = owner({
        scope,
        clearDraft: () => {
          draft = "";
        },
      });
      second.session.persistDraft(() => {
        draft = "Newer draft";
        return true;
      });
      second.session.detach();
    }
    pending.resolve({ success: true, requestId: "first" });
    await saving;
    expect(draft).toBe(newer ? "Newer draft" : "");
    expect(first.finished).toEqual([]);
  },
);

it("cancelled AI cannot publish or release a replacement check's busy state", async () => {
  const app = owner();
  const old = Promise.withResolvers<string>();
  const next = Promise.withResolvers<string>();
  const answers: string[] = [];
  const checking = app.session.check({
    run: () => old.promise,
    receive: (value) => {
      answers.push(value);
    },
    failed: () => {
      answers.push("old error");
    },
  });
  app.session.cancelCheck();
  const replacement = app.session.check({
    run: () => next.promise,
    receive: (value) => {
      answers.push(value);
    },
    failed: () => {
      answers.push("new error");
    },
  });
  old.resolve("old answer");
  await checking;
  expect(answers).toEqual([]);
  expect(app.session.getSnapshot().busy).toBe(true);
  next.resolve("new answer");
  await replacement;
  expect(answers).toEqual(["new answer"]);
  expect(app.session.getSnapshot().busy).toBe(false);
  app.session.detach();
});

it("detaching an AI check releases its scope without publishing its late answer", async () => {
  const scope = crypto.randomUUID();
  const first = owner({ scope });
  const pending = Promise.withResolvers<string>();
  const answers: string[] = [];
  const checking = first.session.check({
    run: () => pending.promise,
    receive: (value) => {
      answers.push(value);
    },
    failed: () => {
      answers.push("old error");
    },
  });
  first.session.detach();
  const second = owner({ scope });
  await second.session.check({
    run: async () => "new answer",
    receive: (value) => {
      answers.push(value);
    },
    failed: () => {},
  });
  pending.resolve("old answer");
  await checking;
  expect(answers).toEqual(["new answer"]);
  second.session.detach();
});

it.each(["save", "prepare", "put", "finalize"] as const)(
  "Leave during %s finishes only current work and confirms cleanup before releasing ownership",
  async (stage) => {
    const reached = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const prepared: string[] = [];
    const transferred: string[] = [];
    const wait = async (at: string) => {
      if (stage === at) {
        reached.resolve();
        await release.promise;
      }
    };
    const app = owner({
      prepare: async ({ fileName }) => {
        prepared.push(fileName);
        await wait("prepare");
        return {
          success: true,
          attachmentId: `reserved-${fileName}`,
          signedUrl: "https://storage.invalid/upload",
          mimeType: "image/png",
        };
      },
      put: async (_url, file) => {
        transferred.push(file.name);
        await wait("put");
      },
      finalize: async () => {
        await wait("finalize");
        return { success: false, error: { code: "storage_unavailable", message: "Could not finalize." } };
      },
    });
    const saving = app.session.save({
      run: async () => {
        await wait("save");
        return { success: true, requestId: "saved-request" };
      },
      title: "Problem",
      attachments: ["a", "b"].map((key) => ({
        key,
        file: new File(["bytes"], `${key}.png`, { type: "image/png" }),
        status: "queued" as const,
        progress: 0,
        attachmentId: null,
        error: null,
      })),
      saved: () => {},
      failed: (error) => {
        app.failures.push(error);
      },
    });
    await reached.promise;
    app.session.leave();
    release.resolve();
    await saving;
    expect(prepared).toEqual(stage === "save" ? [] : ["a.png"]);
    expect(transferred).toEqual(stage === "save" ? [] : ["a.png"]);
    expect(app.finished).toEqual([]);
    expect(app.failures).toEqual([]);
    expect(app.record()).toBeNull();
    expect(app.session.getSnapshot().busy).toBe(false);
    app.session.detach();
  },
);

it("rebinding committed presentation uses the latest callbacks without replacing a pending operation", async () => {
  const app = owner();
  const pending = Promise.withResolvers<{ success: true; requestId: string }>();
  const newer: string[] = [];
  const saving = app.session.save({
    run: () => pending.promise,
    title: "Problem",
    attachments: [],
    saved: () => {},
    failed: () => {},
  });
  app.session.bind({
    busy: () => {},
    finish: (id) => {
      newer.push(id);
    },
  });
  pending.resolve({ success: true, requestId: "saved-request" });
  await saving;
  expect(newer).toEqual(["saved-request"]);
  expect(app.finished).toEqual([]);
  app.session.detach();
});

it("a detached save finishes all files and confirmed cleanup without presenting into another form", async () => {
  const pending = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  const transferred: string[] = [];
  const app = owner({
    put: async (_url, file) => {
      transferred.push(file.name);
      if (file.name === "a.png") {
        started.resolve();
        await pending.promise;
      }
    },
  });
  const saving = app.session.save({
    run: async () => ({ success: true, requestId: "saved-request" }),
    title: "Problem",
    attachments: ["a", "b"].map((key) => ({
      key,
      file: new File(["bytes"], `${key}.png`, { type: "image/png" }),
      status: "queued" as const,
      progress: 0,
      attachmentId: null,
      error: null,
    })),
    saved: () => {},
    failed: () => {},
  });
  await started.promise;
  app.session.detach();
  pending.resolve();
  await saving;
  expect(transferred).toEqual(["a.png", "b.png"]);
  expect(app.record()).toBeNull();
  expect(app.finished).toEqual([]);
});

it("an initial persistence failure can only retry after names persist, without another save", async () => {
  let writable = false;
  let record: UnfinishedUploads | null = null;
  const app = owner({
    record: {
      read: () => record,
      write: (value) => {
        if (!writable) return false;
        record = value.files.length ? value : null;
        return true;
      },
      clear: () => {
        record = null;
        return true;
      },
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
  await app.session.retry();
  expect(app.prepared()).toBe(0);
  writable = true;
  await app.session.retry();
  expect(app.prepared()).toBe(1);
  expect(app.finished).toEqual(["saved-request"]);
  app.session.detach();
});

it("an explicit Open waiting for cleanup does not navigate after its presentation detaches", async () => {
  const cleanup = Promise.withResolvers<{ success: true }>();
  let discards = 0;
  const app = owner({
    finalize: async () => ({ success: false, error: { code: "storage_unavailable", message: "Could not finalize." } }),
    discard: async () => {
      discards++;
      return cleanup.promise;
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
  const opening = app.session.continueWithout({ open: true });
  await app.session.continueWithout({ open: true });
  await app.session.detach();
  cleanup.resolve({ success: true });
  await opening;
  expect(discards).toBe(1);
  expect(app.finished).toEqual([]);
  expect(app.record()).toBeNull();
});

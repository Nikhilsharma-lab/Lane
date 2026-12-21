// #662 (spec #660, "The delete script"): removing the attachment files through supabase-js's bucket API, against a
// made-up bucket that answers as Storage does: a path it doesn't hold is no error, and it takes at most 1,000 a call.
import { describe, expect, it } from "vitest";
import { storageAttachments, type RemoveApi } from "./clients.mts";

function fakeBucket(paths: string[], refuse?: string) {
  const held = new Set(paths);
  const calls: number[] = [];
  const api: RemoveApi = {
    async remove(remove) {
      calls.push(remove.length);
      if (remove.length > 1000) return { data: null, error: { message: "Too many objects" } };
      if (refuse) return { data: null, error: { message: refuse } };
      const removed = remove.filter((path) => held.delete(path));
      return { data: removed.map((name) => ({ name })), error: null };
    },
  };
  return { api, calls, left: () => [...held].sort() };
}

describe("removing attachment files", () => {
  it("removes them by their stored paths, at most 1,000 a call, and a file already gone is no error", async () => {
    const stored = Array.from({ length: 2001 }, (_, n) => `org_1/request_1/${String(n).padStart(4, "0")}`);
    const bucket = fakeBucket([...stored.slice(1), "org_1/kept/brief.pdf"]);

    await storageAttachments(bucket.api, "made-up bucket").remove(stored);

    expect(bucket.calls).toEqual([1000, 1000, 1]);
    expect(bucket.left()).toEqual(["org_1/kept/brief.pdf"]);
  });

  it("makes no call for no files, and says what Storage said when it refuses", async () => {
    const empty = fakeBucket([]);
    await storageAttachments(empty.api, "made-up bucket").remove([]);
    expect(empty.calls).toEqual([]);

    const refusing = fakeBucket(["org_1/request_1/a"], "Invalid signature");
    await expect(storageAttachments(refusing.api, "made-up bucket").remove(["org_1/request_1/a"])).rejects.toThrow(
      "Invalid signature",
    );
  });
});

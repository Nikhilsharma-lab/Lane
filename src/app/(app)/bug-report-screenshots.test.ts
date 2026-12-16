/**
 * #638 (spec #631, decisions #595 item 4 and #606 items 1 and 4): a Bug report's screenshots, through its two Server
 * Actions. Prepare checks the images' names, types and sizes (three at most; PNG, JPG or WebP; 10 MB each) and signs
 * one upload per image under `request-attachments/bug-reports/<report-id>/`; File lists only the ones Storage holds as
 * a PNG, JPEG or WebP of 10 MB at most, each as a Supabase dashboard link with its storage path under it. The rest of
 * the two calls is in `bug-report-actions.test.ts`. Real database, faked session seam; GitHub's `fetch`, Upstash's limiter and Storage are
 * stand-ins at their boundary.
 */
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { requireTestDatabase } from "@/test/test-database";
import { asServerAction } from "@/test/server-action-request";

const ORG = "org_bug_report_shots";
const OTHER = "org_bug_report_shots_other";
const REPORTER = "bug_report_shots_reporter";
const session = vi.hoisted(() => ({
  userId: "bug_report_shots_reporter" as string | null,
  orgId: "org_bug_report_shots",
  role: "member",
}));
vi.mock("@/lib/session", () => ({ readSession: async () => (session.userId ? { ...session } : null) }));

/** Upstash's sliding window, kept in memory: what `@upstash/ratelimit` answers for each person. */
const window = vi.hoisted(() => ({ used: new Map<string, number[]>(), failing: false }));
vi.mock("@upstash/redis", () => ({ Redis: class {} }));
vi.mock("@upstash/ratelimit", () => {
  const HOUR = 3_600_000;
  const recent = (id: string) => (window.used.get(id) ?? []).filter((at) => Date.now() - at < HOUR);
  const answer = (id: string) => {
    const kept = recent(id);
    return { remaining: Math.max(0, 5 - kept.length), reset: (kept[0] ?? Date.now()) + HOUR, limit: 5 };
  };
  return {
    Ratelimit: class {
      static slidingWindow = (tokens: number, span: string) => ({ tokens, span });
      constructor(readonly options: { prefix: string; limiter: { tokens: number; span: string } }) {
        if (options.prefix !== "lane:ratelimit:bug-report") throw new Error(`unexpected prefix ${options.prefix}`);
        if (options.limiter.tokens !== 5 || options.limiter.span !== "1 h") throw new Error("unexpected window");
      }
      async limit(id: string) {
        if (window.failing) throw new Error("Upstash is down");
        const kept = recent(id);
        const success = kept.length < 5;
        window.used.set(id, success ? [...kept, Date.now()] : kept);
        return { success, pending: Promise.resolve(), ...answer(id) };
      }
      async getRemaining(id: string) {
        if (window.failing) throw new Error("Upstash is down");
        return answer(id);
      }
    },
  };
});

/** The private bucket, at its boundary: what was signed, what arrived, and whether signing fails. */
const storage = vi.hoisted(() => ({
  signed: [] as string[],
  arrived: new Map<string, { size: number; contentType: string | null }>(),
  signing: true,
}));
vi.mock("@/lib/attachment-storage", () => ({
  signUpload: async (path: string) => {
    if (!storage.signing) throw new Error("Storage is down");
    storage.signed.push(path);
    return {
      signedUrl: `https://project.supabase.co/storage/v1/object/upload/sign/request-attachments/${path}?token=t`,
    };
  },
  storedObject: async (path: string) => storage.arrived.get(path) ?? null,
}));

const url = new URL(process.env.DATABASE_URL!);
requireTestDatabase(process.env.DATABASE_URL);
const connection = postgres(url.toString(), { max: 1, prepare: false, onnotice: () => {} });

const CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const SEND_FAILED = "Couldn’t send your report. Try again, or email uselaneapp@gmail.com.";

/** What GitHub was asked to file. */
let filed: { url: string; init: RequestInit; issue: { title: string; body: string; labels: string[] } }[];
let github: () => Response;
let errors: string[];

beforeAll(async () => {
  await connection`insert into organizations(id,name,slug) values (${ORG},'Harbour @team #1','bug-report-shots'), (${OTHER},'Elsewhere','bug-report-shots-other')`;
  await connection`insert into profiles(id,full_name,email) values (${REPORTER},'Ana Ruiz','ana@bug-report-shots.test')`;
});
beforeEach(() => {
  filed = [];
  errors = [];
  window.used.clear();
  window.failing = false;
  storage.signed = [];
  storage.arrived.clear();
  storage.signing = true;
  github = () => Response.json({ number: 41 }, { status: 201 });
  vi.stubGlobal("fetch", async (address: string, init: RequestInit) => {
    filed.push({ url: address, init, issue: JSON.parse(String(init.body)) });
    return github();
  });
  vi.spyOn(console, "error").mockImplementation((...line: unknown[]) => void errors.push(line.join(" ")));
  vi.stubEnv("LANE_BUG_REPORTS", "1");
  vi.stubEnv("LANE_GITHUB_ISSUES_TOKEN", "github_pat_test");
  vi.stubEnv("KV_REST_API_URL", "https://fake.upstash.io");
  vi.stubEnv("KV_REST_API_TOKEN", "fake-token");
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("VERCEL_PROJECT_NAME", "lane");
  vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "fa1eade47b73733d6312d5abfad33ce9e4068081");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abcdefghijklmnopqrst.supabase.co");
});
afterEach(() => {
  Object.assign(session, { userId: REPORTER, orgId: ORG, role: "member" });
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
afterAll(async () => {
  await connection`delete from organizations where id in (${ORG}, ${OTHER})`;
  await connection`delete from profiles where id = ${REPORTER}`;
  await connection.end();
});

const actions = () => import("./bug-report-actions");
/** One Server Action call from the reporter's browser, which sends its user-agent header. */
async function call<T>(run: (loaded: Awaited<ReturnType<typeof actions>>) => Promise<T>): Promise<T> {
  const loaded = await actions();
  const { result } = await asServerAction("http://localhost:3000/", new Headers({ "user-agent": CHROME }), () =>
    run(loaded),
  );
  return result();
}
type Image = { name: string; type: string; size: number };
const MB = 1024 * 1024;
const png = (name = "blank list.png", size = 200_000): Image => ({ name, type: "image/png", size });
const prepare = (text: string, orgId = ORG, images: Image[] = []) =>
  call((loaded) => loaded.prepareBugReport({ orgId, text, images }));
const file = (reportId: string, text: string, pagePath = "/requests/12", orgId = ORG, screenshots: string[] = []) =>
  call((loaded) => loaded.fileBugReport({ orgId, reportId, text, pagePath, screenshots }));
/** Both calls, as the popup's Send report makes them. */
async function send(text: string, pagePath?: string) {
  const prepared = await prepare(text);
  if (!("ok" in prepared)) return prepared;
  return file(prepared.reportId, text, pagePath);
}
type Stored = { size: number; contentType: string | null };
/**
 * Prepare with screenshots, then the browser's uploads, then File with the names Prepare gave. Each upload lands as the
 * image it was, unless `arriving` says it didn't arrive (null) or Storage holds something else.
 */
async function sendWithScreenshots(
  images: Image[],
  arriving: (file: string, declared: Stored) => Stored | null = (_, declared) => declared,
) {
  const prepared = await prepare("The list is blank", ORG, images);
  if (!("ok" in prepared)) throw new Error(`Prepare refused: ${prepared.error}`);
  prepared.uploads.forEach((upload, index) => {
    const landed = arriving(upload.file, { size: images[index].size, contentType: images[index].type });
    if (landed) storage.arrived.set(`bug-reports/${prepared.reportId}/${upload.file}`, landed);
  });
  const names = prepared.uploads.map((upload) => upload.file);
  const answer = await file(prepared.reportId, "The list is blank", "/requests/12", ORG, names);
  return { reportId: prepared.reportId, answer };
}

describe("screenshots (#638)", () => {
  const signedUrl = (path: string) =>
    `https://project.supabase.co/storage/v1/object/upload/sign/request-attachments/${path}?token=t`;

  it("signs one upload per screenshot under the report's own folder, named in order", async () => {
    const prepared = await prepare("The list is blank", ORG, [
      png("Screen Shot 2026-12-15 at 10.04.png"),
      { name: "photo.JPG", type: "image/jpeg", size: 10 * MB },
      { name: "board.webp", type: "image/webp", size: 1 },
    ]);
    if (!("ok" in prepared)) throw new Error(prepared.error);
    const folder = `bug-reports/${prepared.reportId}`;
    expect(prepared.uploads).toEqual([
      { file: "screenshot-1.png", signedUrl: signedUrl(`${folder}/screenshot-1.png`) },
      { file: "screenshot-2.jpg", signedUrl: signedUrl(`${folder}/screenshot-2.jpg`) },
      { file: "screenshot-3.webp", signedUrl: signedUrl(`${folder}/screenshot-3.webp`) },
    ]);
    expect(storage.signed).toEqual([
      `${folder}/screenshot-1.png`,
      `${folder}/screenshot-2.jpg`,
      `${folder}/screenshot-3.webp`,
    ]);
  });

  it.each([
    ["four images", [png("1.png"), png("2.png"), png("3.png"), png("4.png")]],
    ["an image of 10 MB and a byte", [png("big.png", 10 * MB + 1)]],
    ["a GIF", [{ name: "loop.gif", type: "image/gif", size: 1_000 }]],
    ["a PDF named as a picture", [{ name: "notes.png", type: "application/pdf", size: 1_000 }]],
    ["an empty file", [png("empty.png", 0)]],
    ["a file with no name", [png("  ")]],
    ["a name of 256 characters", [png(`${"x".repeat(252)}.png`)]],
    ["a size that isn't a whole number", [png("half.png", 1.5)]],
  ])("refuses %s, and signs nothing", async (_, images) => {
    expect(await prepare("The list is blank", ORG, images)).toEqual({ kind: "failed", error: SEND_FAILED });
    expect(storage.signed).toEqual([]);
  });

  it("refuses screenshots that aren't a list", async () => {
    const answer = await call((loaded) =>
      loaded.prepareBugReport({ orgId: ORG, text: "The list is blank", images: "all of them" as never }),
    );
    expect(answer).toEqual({ kind: "failed", error: SEND_FAILED });
    expect(storage.signed).toEqual([]);
  });

  it("signs nothing while Bug reports are off, or past the flood limit", async () => {
    vi.stubEnv("LANE_BUG_REPORTS", "");
    expect(await prepare("The list is blank", ORG, [png()])).toEqual({ kind: "failed", error: SEND_FAILED });
    vi.stubEnv("LANE_BUG_REPORTS", "1");
    for (let n = 0; n < 5; n++) await send(`Report ${n}`);
    expect(await prepare("The list is blank", ORG, [png()])).toEqual({
      kind: "limit",
      error: "You’ve sent 5 reports in the last hour. Try again in 60 minutes.",
    });
    expect(storage.signed).toEqual([]);
  });

  it("answers Storage failing to sign with the generic failure, and logs it", async () => {
    storage.signing = false;
    expect(await prepare("The list is blank", ORG, [png()])).toEqual({ kind: "failed", error: SEND_FAILED });
    expect(errors).toEqual(["[bug-report] Signing screenshot uploads failed"]);
  });

  it("lists each screenshot that arrived as a dashboard link, with its storage path under it", async () => {
    const { reportId, answer } = await sendWithScreenshots([
      png(),
      { name: "photo.jpg", type: "image/jpeg", size: 300_000 },
    ]);
    expect(answer).toEqual({ ok: true });
    const preview = `https://supabase.com/dashboard/project/abcdefghijklmnopqrst/storage/files/buckets/request-attachments?path=bug-reports/${reportId}&preview=`;
    const end = [
      "The list is blank",
      "```",
      "",
      "Screenshots:",
      "",
      `- [screenshot-1.png](${preview}screenshot-1.png)`,
      `  \`request-attachments/bug-reports/${reportId}/screenshot-1.png\``,
      `- [screenshot-2.jpg](${preview}screenshot-2.jpg)`,
      `  \`request-attachments/bug-reports/${reportId}/screenshot-2.jpg\``,
      "",
    ].join("\n");
    expect(filed[0].issue.body.endsWith(end)).toBe(true);
  });

  it("lists only the screenshots that arrived", async () => {
    const { reportId } = await sendWithScreenshots([png("a.png"), png("b.png"), png("c.png")], (name, declared) =>
      name === "screenshot-2.png" ? null : declared,
    );
    const { body } = filed[0].issue;
    expect(body.match(/^- \[screenshot-\d\.png\]/gm)).toEqual(["- [screenshot-1.png]", "- [screenshot-3.png]"]);
    expect(body).toContain(`request-attachments/bug-reports/${reportId}/screenshot-3.png`);
    expect(body).not.toContain("screenshot-2");
  });

  it("says nothing of screenshots when none arrived", async () => {
    await sendWithScreenshots([png()], () => null);
    expect(filed[0].issue.body).not.toContain("Screenshots");
    expect(filed[0].issue.body).not.toContain("bug-reports/");
  });

  it("names the Lane Staging project on Lane Staging", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://jznepeqghjixcrpuddym.supabase.co");
    await sendWithScreenshots([png()]);
    expect(filed[0].issue.body).toContain("https://supabase.com/dashboard/project/jznepeqghjixcrpuddym/storage/");
  });

  it("gives the plain path alone when Lane's storage address names no project", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://storage.example.com");
    const { reportId } = await sendWithScreenshots([png()]);
    expect(filed[0].issue.body).not.toContain("supabase.com/dashboard");
    expect(filed[0].issue.body).toContain(`- \`request-attachments/bug-reports/${reportId}/screenshot-1.png\``);
  });

  // Storage's own record of what arrived is what File trusts: no declaration from the browser.
  it.each([
    ["of 12 MB", { size: 12 * MB, contentType: "image/png" }],
    ["as text/html", { size: 2_000, contentType: "text/html" }],
    ["with no type", { size: 2_000, contentType: null }],
  ])("leaves out a stored object at screenshot-1.png %s, and lists the rest", async (_, stored) => {
    const { reportId, answer } = await sendWithScreenshots(
      [png("a.png"), { name: "b.jpg", type: "image/jpeg", size: 300_000 }],
      (name, declared) => (name === "screenshot-1.png" ? stored : declared),
    );
    expect(answer).toEqual({ ok: true });
    const { body } = filed[0].issue;
    expect(body.match(/^- \[screenshot-\d\.\w+\]/gm)).toEqual(["- [screenshot-2.jpg]"]);
    expect(body).not.toContain(`bug-reports/${reportId}/screenshot-1.png`);
  });

  it("lists a stored object of exactly 10 MB", async () => {
    await sendWithScreenshots([png("a.png")], () => ({ size: 10 * MB, contentType: "image/webp" }));
    expect(filed[0].issue.body).toContain("- [screenshot-1.png]");
  });

  it.each([
    ["a path out of the folder", ["../other/screenshot-1.png"]],
    ["a fourth screenshot", ["screenshot-4.png"]],
    ["a type Prepare doesn't sign", ["screenshot-1.gif"]],
    ["the same place twice", ["screenshot-1.png", "screenshot-1.jpg"]],
    ["not a list", "screenshot-1.png"],
  ])("refuses %s in File, and files nothing", async (_, screenshots) => {
    const answer = await file("abcdefgh23", "The list is blank", "/", ORG, screenshots as string[]);
    expect(answer).toEqual({ kind: "failed", error: SEND_FAILED });
    expect(filed).toEqual([]);
  });
});

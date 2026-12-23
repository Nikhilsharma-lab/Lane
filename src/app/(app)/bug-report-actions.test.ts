/**
 * #637 (spec #631, decisions #595 and #606): a Bug report's two Server Actions. Prepare checks the switch, the text and
 * the flood limit and makes the report ID; File checks the switch again and files the issue in the private
 * `lane-bug-reports` repo. Every role reports. Identity, the workspace, the build and the environment come from the
 * session and the server; only the text, the page path and (#638, `bug-report-screenshots.test.ts`) the screenshots
 * come from the browser.
 * Real database, faked session seam; GitHub's `fetch` and Upstash's limiter are stand-ins at their boundary.
 */
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { requireTestDatabase } from "@/test/test-database";
import { asServerAction } from "@/test/server-action-request";

const ORG = "org_bug_reports";
const OTHER = "org_bug_reports_other";
const REPORTER = "bug_reports_reporter";
const session = vi.hoisted(() => ({
  userId: "bug_reports_reporter" as string | null,
  orgId: "org_bug_reports",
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
  await connection`insert into organizations(id,name,slug) values (${ORG},'Harbour @team #1','bug-reports'), (${OTHER},'Elsewhere','bug-reports-other')`;
  await connection`insert into profiles(id,full_name,email) values (${REPORTER},'Ana Ruiz','ana@bug-reports.test')`;
});
beforeEach(() => {
  filed = [];
  errors = [];
  window.used.clear();
  window.failing = false;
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
const prepare = (text: string, orgId = ORG) => call((loaded) => loaded.prepareBugReport({ orgId, text }));
const file = (reportId: string, text: string, pagePath = "/requests/12", orgId = ORG) =>
  call((loaded) => loaded.fileBugReport({ orgId, reportId, text, pagePath }));
/** Both calls, as the popup's Send report makes them. */
async function send(text: string, pagePath?: string) {
  const prepared = await prepare(text);
  if (!("ok" in prepared)) return prepared;
  return file(prepared.reportId, text, pagePath);
}

describe("the switch", () => {
  it.each([
    ["off", { LANE_BUG_REPORTS: "" }],
    ["on without the token", { LANE_GITHUB_ISSUES_TOKEN: "" }],
  ])("refuses both calls while Bug reports are %s, and files nothing", async (_, env) => {
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
    expect(await prepare("The list is blank")).toEqual({ kind: "failed", error: SEND_FAILED });
    expect(await file("abcdefgh23", "The list is blank")).toEqual({ kind: "failed", error: SEND_FAILED });
    expect(filed).toEqual([]);
    expect(window.used.size).toBe(0);
  });
});

describe("what a report may say", () => {
  it.each([
    ["empty", ""],
    ["only spaces and new lines", "  \n\t \n"],
  ])("refuses a note that is %s", async (_, text) => {
    expect(await prepare(text)).toEqual({ kind: "note", error: "Say what went wrong before sending." });
    expect(await file("abcdefgh23", text)).toEqual({ kind: "note", error: "Say what went wrong before sending." });
    expect(filed).toEqual([]);
  });

  it("takes 5,000 characters and refuses 5,001", async () => {
    expect(await send("x".repeat(5_000))).toEqual({ ok: true });
    expect(await prepare("x".repeat(5_001))).toEqual({ kind: "failed", error: SEND_FAILED });
    expect(await file("abcdefgh23", "x".repeat(5_001))).toEqual({ kind: "failed", error: SEND_FAILED });
    expect(filed).toHaveLength(1);
  });

  it("makes a short random report ID and asks for no uploads when there are no screenshots", async () => {
    const first = await prepare("The list is blank");
    const second = await prepare("The list is blank");
    expect(first).toMatchObject({ ok: true, uploads: [] });
    const ids = [first, second].map((answer) => (answer as { reportId: string }).reportId);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]{10}$/);
    expect(ids[0]).not.toBe(ids[1]);
  });

  it("refuses a report ID Prepare could not have made", async () => {
    expect(await file("../../etc", "The list is blank")).toEqual({ kind: "failed", error: SEND_FAILED });
    expect(filed).toEqual([]);
  });
});

describe("the flood limit: 5 reports an hour per person", () => {
  it("refuses the sixth report in an hour with the real minutes until one frees", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-15T10:00:00Z"));
      expect(await send("First")).toEqual({ ok: true });
      vi.setSystemTime(new Date("2026-12-15T10:20:00Z"));
      for (const text of ["Second", "Third", "Fourth", "Fifth"]) expect(await send(text)).toEqual({ ok: true });
      vi.setSystemTime(new Date("2026-12-15T10:48:00Z"));
      expect(await prepare("Sixth")).toEqual({
        kind: "limit",
        error: "You’ve sent 5 reports in the last hour. Try again in 12 minutes.",
      });
      vi.setSystemTime(new Date("2026-12-15T10:59:10Z"));
      expect(await prepare("Sixth")).toEqual({
        kind: "limit",
        error: "You’ve sent 5 reports in the last hour. Try again in 1 minute.",
      });
      expect(filed).toHaveLength(5);
      // The first report leaves the window at 11:00.
      vi.setSystemTime(new Date("2026-12-15T11:00:01Z"));
      expect(await send("Sixth")).toEqual({ ok: true });
    } finally {
      vi.useRealTimers();
    }
  });

  it("counts a File call that skipped Prepare, so going round Prepare files no more than 5", async () => {
    for (let n = 0; n < 5; n++) expect(await file("abcdefgh23", `Report ${n}`)).toEqual({ ok: true });
    expect(await file("abcdefgh23", "Report 6")).toEqual({
      kind: "limit",
      error: "You’ve sent 5 reports in the last hour. Try again in 60 minutes.",
    });
    expect(filed).toHaveLength(5);
  });

  it("counts only reports that filed, so failures and retries while GitHub is down use none of the 5", async () => {
    github = () => new Response("{}", { status: 502 });
    for (let n = 0; n < 7; n++) expect(await send(`Retry ${n}`)).toEqual({ kind: "failed", error: SEND_FAILED });
    github = () => Response.json({ number: 41 }, { status: 201 });
    for (let n = 0; n < 5; n++) expect(await send(`Report ${n}`)).toEqual({ ok: true });
    expect(await prepare("Sixth")).toEqual({
      kind: "limit",
      error: "You’ve sent 5 reports in the last hour. Try again in 60 minutes.",
    });
    expect(await file("abcdefgh23", "Sixth")).toEqual({
      kind: "limit",
      error: "You’ve sent 5 reports in the last hour. Try again in 60 minutes.",
    });
  });

  it("counts each person apart", async () => {
    for (let n = 0; n < 5; n++) await send(`Report ${n}`);
    Object.assign(session, { userId: "bug_reports_someone_else" });
    expect(await prepare("Mine")).toMatchObject({ ok: true });
  });

  it("sends anyway when Upstash isn't set up, with one log line", async () => {
    vi.stubEnv("KV_REST_API_URL", "");
    vi.stubEnv("KV_REST_API_TOKEN", "");
    expect(await send("The list is blank")).toEqual({ ok: true });
    expect(filed).toHaveLength(1);
    expect(errors).toEqual([
      "[bug-report-limit] KV_REST_API_URL / KV_REST_API_TOKEN missing — Bug reports send without their limit",
    ]);
  });

  it("sends anyway when Upstash fails, and logs it", async () => {
    window.failing = true;
    expect(await send("The list is blank")).toEqual({ ok: true });
    expect(filed).toHaveLength(1);
    expect(errors.length).toBeGreaterThan(0);
    for (const line of errors)
      expect(line).toMatch(/^\[bug-report-limit\] Check failed — Bug report sent without its limit/);
  });
});

describe("the issue", () => {
  it("files into the private lane-bug-reports repo with the token, labelled bug-report", async () => {
    expect(await send("The list is blank")).toEqual({ ok: true });
    expect(filed).toHaveLength(1);
    const [{ url: address, init, issue }] = filed;
    expect(address).toBe("https://api.github.com/repos/Nikhilsharma-lab/lane-bug-reports/issues");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer github_pat_test");
    expect(issue.labels).toEqual(["bug-report"]);
  });

  it("adds the staging label on Lane Staging", async () => {
    vi.stubEnv("VERCEL_PROJECT_NAME", "lane-staging");
    await send("The list is blank");
    expect(filed[0].issue.labels).toEqual(["bug-report", "staging"]);
    expect(filed[0].issue.body).toContain("- Environment: `Lane Staging, production`");
  });

  it("titles it with the first line, about 60 characters, with @ and # neutralised", async () => {
    await send("  \n  Ping @nikhil about   #12: the   list is blank after I switch workspace twice\nMore detail");
    const { title } = filed[0].issue;
    // 72 characters: cut at the last whole word within 60.
    expect(title).toBe("Bug report: Ping ＠nikhil about ＃12: the list is blank after I switch…");
    expect(title).not.toMatch(/[@#]/);
    await send("Short @one");
    expect(filed[1].issue.title).toBe("Bug report: Short ＠one");
    // One long word has no whole word to keep: it is cut at 60.
    await send("x".repeat(80));
    expect(filed[2].issue.title).toBe(`Bug report: ${"x".repeat(60)}…`);
  });

  it("lists the report ID, then what came with it from the session and the server, and only the page's path", async () => {
    const prepared = (await prepare("The list is blank")) as { reportId: string };
    // A forged name or workspace in the call is never read: there is nowhere to pass one.
    await file(prepared.reportId, "The list is blank", "/requests/12?status=open#comments");
    expect(filed[0].issue.body).toBe(
      [
        `Report ID: ${prepared.reportId}`,
        "",
        "- Page: `/requests/12`",
        "- Workspace: `Harbour @team #1`",
        "- Name: `Ana Ruiz`",
        "- Email: `ana@bug-reports.test`",
        "- Browser: `Chrome 131 on macOS`",
        "- Lane build: `fa1eade`",
        "- Environment: `Lane, production`",
        "",
        "```",
        "The list is blank",
        "```",
        "",
      ].join("\n"),
    );
  });

  it("keeps the text whole inside a fence its backtick runs can't close", async () => {
    const text = "```\n@nikhil #12 <img src=x>\n`````\nend``````";
    await send(text);
    const fence = "`".repeat(7);
    expect(filed[0].issue.body.endsWith(`\n${fence}\n${text}\n${fence}\n`)).toBe(true);
  });

  // 2026-12-23: production's first report said `local`. Lane's releases deploy a git archive through the CLI, which
  // has no VERCEL_GIT_COMMIT_SHA, so each release passes LANE_BUILD_COMMIT.
  it("names the commit a release passed as LANE_BUILD_COMMIT, ahead of Vercel's", async () => {
    vi.stubEnv("LANE_BUILD_COMMIT", "07f368d81b98a8cf38962dfb80c41505a32f461c");
    await send("The list is blank");
    expect(filed[0].issue.body).toContain("- Lane build: `07f368d`");
  });

  it("says unknown on Vercel with no commit, not local", async () => {
    vi.stubEnv("LANE_BUILD_COMMIT", "");
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "");
    await send("The list is blank");
    expect(filed[0].issue.body).toContain("- Lane build: `unknown`");
    expect(filed[0].issue.body).toContain("- Environment: `Lane, production`");
  });

  it("says local, with no Vercel, and a page path that isn't one becomes /", async () => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("VERCEL_PROJECT_NAME", "");
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "");
    const prepared = (await prepare("The list is blank")) as { reportId: string };
    await file(prepared.reportId, "The list is blank", "https://evil.example/phish");
    expect(filed[0].issue.body).toContain("- Page: `/`");
    expect(filed[0].issue.body).toContain("- Lane build: `local`");
    expect(filed[0].issue.body).toContain("- Environment: `local`");
  });

  it.each([401, 403, 500, 502])(
    "answers GitHub's %i with the generic failure, logging only the reason",
    async (status) => {
      github = () => new Response("{}", { status });
      expect(await send("The list is blank")).toEqual({ kind: "failed", error: SEND_FAILED });
      expect(errors).toEqual([`[bug-report] Filing failed (github_${status})`]);
    },
  );

  it("answers an unreachable GitHub with the generic failure", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("fetch failed");
    });
    expect(await send("The list is blank")).toEqual({ kind: "failed", error: SEND_FAILED });
  });
});

describe("who may report", () => {
  it.each(["admin", "member", "viewer"])("takes a report from a %s", async (role) => {
    Object.assign(session, { role });
    expect(await send("The list is blank")).toEqual({ ok: true });
  });

  it("refuses a forged workspace, and files nothing", async () => {
    expect(await prepare("The list is blank", OTHER)).toEqual({ kind: "failed", error: SEND_FAILED });
    expect(await file("abcdefgh23", "The list is blank", "/", OTHER)).toEqual({ kind: "failed", error: SEND_FAILED });
    expect(filed).toEqual([]);
  });

  it("says the session ended to someone signed out", async () => {
    Object.assign(session, { userId: null });
    const ended = { kind: "session", error: "Your session ended. Sign in again to continue.", sessionExpired: true };
    expect(await prepare("The list is blank")).toEqual(ended);
    expect(await file("abcdefgh23", "The list is blank")).toEqual(ended);
    expect(filed).toEqual([]);
  });
});

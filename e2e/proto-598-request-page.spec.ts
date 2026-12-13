// PROTOTYPE (#598), throwaway: seeds a local workspace with worst-case Requests, opens /proto-request-page headed for
// Nikhil to flip through, and deletes everything when he presses Resume (or closes the inspector). Local database only.
// Run it with scripts/proto-598.sh. Never part of a suite.
import { randomUUID } from "node:crypto";
import { test } from "./helpers/test";
import { createRoleWorkspace } from "./helpers/role-workspace";
import { createTestUser, deleteTestUser } from "./helpers/test-user";
import { addTestMember } from "./helpers/workspaces";
import { withE2EDatabase } from "./helpers/database";
import { seedConversionStarter } from "./helpers/metric-definitions";

test.skip(process.env.LANE_E2E_LOCAL_DATABASE !== "1", "a local lane_test_* database only");

const GOAL = {
  kind: "measurement",
  version: 4,
  primary: { key: "conversion", name: "", unit: "percent", current: 62, target: 80, noBaseline: false, check: "" },
  measurement: {
    audience: "all",
    audienceName: "",
    platform: "all",
    platformName: "",
    windowDays: 30,
    exactDates: false,
    startDate: "",
    endDate: "",
  },
  guardrails: [],
};
const LONG =
  "Returning customers on the annual plan give up at the payment step when checkout asks for their card again, even though we already hold a valid card for them. Support sees about forty tickets a week that start “why do I have to type my card again?”. Finance says the drop costs more than the discount we offered in October.\n\nIt happens on Safari and Chrome, on phones more than laptops, and only after the session has been idle for more than an hour.";
const fact = {
  exposureDate: "2026-12-01",
  audience: "All shoppers",
  evidence: "Rollout log",
  dueDate: "2027-01-15",
  startDate: "2026-12-01",
  windowKind: "relative",
};
const release = (ownerId: string) => ({
  version: 1,
  ownerId,
  release: fact,
  history: [
    {
      operationId: randomUUID(),
      fingerprint: "0".repeat(64),
      actorId: ownerId,
      at: new Date().toISOString(),
      input: { kind: "release" },
      previousRelease: null,
      release: fact,
      previousOwnerId: ownerId,
      ownerId,
      revision: 1,
    },
  ],
});
const closure = (ownerId: string) => ({
  version: 1,
  kind: "exception",
  reasonCode: "cannot_measure",
  reason: "",
  actorId: ownerId,
  ownerId,
  closedAt: new Date().toISOString(),
  operationId: randomUUID(),
  fingerprint: "0".repeat(64),
  release: fact,
  revision: 1,
});

type Spec = {
  title: string;
  status: "open" | "in_progress" | "done";
  by: string;
  to?: string;
  project?: string;
  priority?: "none" | "urgent" | "high" | "medium" | "low";
  type?: "bug" | "improvement" | "new_feature";
  measuring?: boolean;
  closed?: boolean;
  prd?: boolean;
  noGoal?: boolean;
  guest?: boolean;
  long?: boolean;
  followUpOf?: string;
  comments?: [string, string][];
  daysAgo: number;
};

test("PROTOTYPE #598: flip through the Request page versions", async ({ browser }) => {
  test.setTimeout(0);
  const team = await createRoleWorkspace(browser, "Northwind Commerce, Logistics and Self-serve Onboarding");
  const extra = await createTestUser("proto-597-long-name");
  const { orgId, people } = team;
  try {
    await addTestMember(orgId, extra.id, "member");
    const ids = await withE2EDatabase(async (sql) => {
      await sql`update profiles set full_name = 'Bartholomew Okonkwo-Fitzgerald', last_workspace_id = ${orgId} where id = ${extra.id}`;
      await seedConversionStarter(sql, orgId);
      const project = async (name: string) =>
        (
          await sql<
            { id: string }[]
          >`insert into projects ${sql({ org_id: orgId, name, created_by: people.admin.id })} returning id`
        )[0].id;
      const checkout = await project("Checkout");
      const onboarding = await project("Onboarding and activation for self-serve teams on the annual plan");
      const search = await project("Search");
      const [ada, mina, gita, bart] = [people.admin.id, people.member.id, people.guest.id, extra.id];
      const specs: Record<string, Spec> = {
        o1: {
          title: "Checkout asks returning customers for their card again",
          status: "done",
          by: mina,
          to: ada,
          project: checkout,
          priority: "high",
          type: "bug",
          measuring: true,
          prd: true,
          long: true,
          daysAgo: 40,
          comments: [
            [ada, "Released behind the saved-card check on 1 December."],
            [mina, "Tickets dropped from 41 to 9 in the first week."],
            [bart, "Finance wants the number by plan, not just overall."],
          ],
        },
        f1: {
          title: "Checkout asks returning customers for their card again",
          status: "open",
          by: mina,
          project: checkout,
          priority: "medium",
          followUpOf: "o1",
          prd: true,
          daysAgo: 3,
        },
        f2: {
          title: "Checkout asks returning customers for their card again",
          status: "in_progress",
          by: ada,
          to: bart,
          project: checkout,
          followUpOf: "o1",
          prd: true,
          daysAgo: 6,
        },
        g1: {
          title: "Checkout asks returning customers for their card again",
          status: "open",
          by: bart,
          project: checkout,
          followUpOf: "f2",
          prd: true,
          daysAgo: 1,
        },
        a1: {
          title:
            "New teams can’t find where to invite their first teammate after they create a workspace, so most self-serve workspaces stay single-person for their whole first month",
          status: "open",
          by: bart,
          project: onboarding,
          priority: "urgent",
          type: "improvement",
          prd: true,
          long: true,
          daysAgo: 0,
          comments: Array.from({ length: 12 }, (_, i) => [
            i % 2 ? ada : bart,
            i === 11
              ? "Agreed. I’ll attach the session recordings summary from research once it’s written up, probably Thursday."
              : `Note ${i + 1}: seen again in ${["Safari", "Chrome", "Firefox"][i % 3]} on the invite step.`,
          ]),
        },
        a2: {
          title: "Search hides archived Projects",
          status: "open",
          by: ada,
          project: search,
          priority: "low",
          type: "bug",
          daysAgo: 2,
        },
        a3: { title: "Receipts miss the VAT line for EU customers", status: "open", by: gita, guest: true, daysAgo: 1 },
        a4: {
          title: "Trial users don’t see the import option",
          status: "open",
          by: mina,
          project: onboarding,
          priority: "high",
          noGoal: true,
          daysAgo: 4,
        },
        a5: {
          title: "Bulk edit on the Requests list",
          status: "open",
          by: bart,
          type: "new_feature",
          prd: true,
          daysAgo: 9,
        },
        a6: {
          title: "Empty state for Projects says nothing useful",
          status: "open",
          by: mina,
          project: search,
          prd: true,
          daysAgo: 12,
        },
        p1: {
          title: "Shipping estimate jumps after the address is typed",
          status: "in_progress",
          by: ada,
          to: mina,
          project: checkout,
          priority: "high",
          prd: true,
          daysAgo: 8,
          comments: [[mina, "Picked up. The estimate service caches by postcode prefix."]],
        },
        p2: {
          title: "Onboarding checklist forgets finished steps",
          status: "in_progress",
          by: bart,
          to: ada,
          project: onboarding,
          priority: "medium",
          prd: true,
          daysAgo: 15,
        },
        p3: {
          title: "Search results don’t show the Request’s status",
          status: "in_progress",
          by: mina,
          to: bart,
          project: search,
          prd: true,
          daysAgo: 20,
        },
        d1: {
          title: "Coupon field rejects lowercase codes",
          status: "done",
          by: mina,
          to: ada,
          project: checkout,
          type: "bug",
          prd: true,
          daysAgo: 25,
        },
        d2: {
          title: "Welcome email links to a page that no longer exists",
          status: "done",
          by: ada,
          to: bart,
          project: onboarding,
          prd: true,
          daysAgo: 30,
        },
        m1: {
          title: "Saved searches for Projects",
          status: "done",
          by: bart,
          to: mina,
          project: search,
          measuring: true,
          prd: true,
          daysAgo: 45,
        },
        c1: {
          title: "Gift cards at checkout",
          status: "done",
          by: ada,
          to: mina,
          project: checkout,
          measuring: true,
          closed: true,
          prd: true,
          daysAgo: 70,
        },
        c2: {
          title: "Sample data for new workspaces",
          status: "done",
          by: mina,
          to: bart,
          project: onboarding,
          measuring: true,
          closed: true,
          prd: true,
          daysAgo: 90,
        },
      };
      for (let i = 0; i < 14; i++)
        specs[`x${i}`] = {
          title: [
            `Order history loads slowly for accounts with ${(i + 2) * 100} orders`,
            "Address autocomplete misses new-build streets",
            "Filters reset when going back from a Request",
            "Dark mode chart labels are hard to read",
          ][i % 4],
          status: (["open", "in_progress", "done"] as const)[i % 3],
          by: [ada, mina, bart][i % 3],
          to: i % 3 ? [mina, bart, ada][i % 3] : undefined,
          project: [checkout, onboarding, search, undefined][i % 4],
          priority: (["none", "low", "medium", "high"] as const)[i % 4],
          prd: true,
          daysAgo: 5 + i * 3,
        };
      const out: Record<string, string> = {};
      // Originals first: a follow-up always comes after the Request it follows up.
      const order = Object.keys(specs).sort(
        (a, b) =>
          Number(Boolean(specs[a].followUpOf)) - Number(Boolean(specs[b].followUpOf)) ||
          (specs[a].followUpOf === "f2" ? 1 : 0) - (specs[b].followUpOf === "f2" ? 1 : 0),
      );
      for (const key of order) {
        const s = specs[key];
        const id = randomUUID();
        out[key] = id;
        await sql`insert into requests ${sql({
          id,
          org_id: orgId,
          title: s.title,
          created_by: s.by,
          status: s.status,
          assigned_to: s.to ?? null,
          project_id: s.project ?? null,
          priority: s.priority ?? "none",
          request_type: s.type ?? null,
          description: s.long
            ? LONG
            : "Seen in support tickets this month. Short on detail on purpose: the Requester filed it from their phone.",
          desired_change: s.long
            ? "People pay with the card we already hold, in one tap, unless it has expired."
            : null,
          affected_people: s.long ? "Returning customers on annual plans, about 18% of weekly orders." : null,
          observed_evidence: s.long
            ? "41 support tickets in the week of 3 November; the payment step’s drop-off is 23% for returning customers against 9% for new ones."
            : null,
          follow_up_of: s.followUpOf ? out[s.followUpOf] : null,
          created_at: new Date(Date.now() - s.daysAgo * 86_400_000 - 3_600_000),
          ...(s.guest ? { guest_submission: true } : s.noGoal ? {} : { expected_impact: sql.json(GOAL) }),
          ...(s.prd ? { prd_url: "https://docs.example.test/prd" } : {}),
        })}`;
        if (s.measuring)
          await sql`update requests set release_state = ${sql.json(release(s.to ?? s.by))} where id = ${id}`;
        if (s.closed) await sql`update requests set exception_closure = ${sql.json(closure(s.by))} where id = ${id}`;
        for (const [at, [author, body]] of (s.comments ?? []).entries())
          await sql`insert into comments ${sql({ request_id: id, author_id: author, body, created_at: new Date(Date.now() - (s.comments!.length - at) * 3_600_000) })}`;
      }
      await sql`insert into saved_views ${sql([
        {
          org_id: orgId,
          owner_id: ada,
          name: "Open checkout work",
          filters: sql.json({ status: "open", project: checkout }),
        },
        { org_id: orgId, owner_id: ada, name: "Measuring now", filters: sql.json({ status: "measuring" }) },
      ])}`;
      return out;
    });
    console.log(`Seeded ${Object.keys(ids).length} Requests.`);
    for (const { name, email, password } of Object.values(people)) console.log(`${name}: ${email} / ${password}`);
    const samples: [string, string][] = [
      ["open-no-goal", ids.a4],
      ["open-needs-prd", ids.a2],
      ["in-progress", ids.p1],
      ["measuring-follow-ups", ids.o1],
      ["follow-up", ids.f2],
      ["closed", ids.c1],
      ["long-12-comments", ids.a1],
    ];
    for (const [label, id] of samples) console.log(`${label}: /proto-request-page/${id}?v=2`);
    const open = async (page: typeof people.admin.page, id: string, v: number, width = 1440) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/proto-request-page/${id}?v=${v}`);
    };
    const shots = process.env.PROTO_598_SHOTS;
    if (!shots) {
      // One browser per role, each on a Request that shows its view: the Member sees who can fix a blocked
      // Pick up, the Guest their own submission, the Viewer a Measuring Request with follow-ups.
      await open(people.member.page, ids.a2, 2);
      await open(people.guest.page, ids.a3, 2);
      await open(people.viewer.page, ids.o1, 2);
      await open(people.admin.page, ids.o1, 2);
      await people.admin.page.pause();
      return;
    }
    // The agent's own check: every version on every sample, light and dark, at four widths, console watched.
    const problems: string[] = [];
    for (const { page, name } of Object.values(people)) {
      page.on("console", (message) => message.type() === "error" && problems.push(`${name}: ${message.text()}`));
      page.on("pageerror", (error) => problems.push(`${name}: ${error.message}`));
    }
    const { page } = people.admin;
    for (const theme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: theme });
      for (const [label, id] of samples)
        for (const v of [1, 2, 3]) {
          await open(page, id, v);
          await page.waitForTimeout(1200);
          await page.screenshot({ path: `${shots}/${label}-v${v}-1440-${theme}.png`, fullPage: false });
        }
    }
    await page.emulateMedia({ colorScheme: "light" });
    for (const width of [1024, 768, 390])
      for (const v of [1, 2, 3]) {
        await open(page, ids.a1, v, width);
        await page.waitForTimeout(1200);
        const sideways = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
        if (sideways) problems.push(`v${v} at ${width}: sideways scroll`);
        await page.screenshot({ path: `${shots}/long-v${v}-${width}.png` });
      }
    for (const [who, id] of [
      ["member", ids.a2],
      ["guest", ids.a3],
      ["viewer", ids.o1],
    ] as const) {
      const other = people[who].page;
      for (const v of [1, 2, 3]) {
        await open(other, id, v);
        await other.waitForTimeout(1200);
        await other.screenshot({ path: `${shots}/${who}-v${v}.png` });
      }
    }
    // Keys: J steps to the next Request, ] folds the side panel and the fold survives a reload, 3 switches version.
    await open(page, ids.o1, 2);
    await page.waitForTimeout(1200);
    const at = () => new URL(page.url()).pathname.split("/").pop();
    const before = at();
    await page.keyboard.press("j");
    await page.waitForURL((url) => !url.pathname.endsWith(before!), { timeout: 5000 }).catch(() => undefined);
    const stepped = at() !== before;
    const panel = () => page.locator('aside[aria-label="Details"]').count();
    const shown = await panel();
    await page.keyboard.press("]");
    const folded = await panel();
    await page.reload();
    await page.waitForTimeout(1200);
    const reloaded = await panel();
    await page.keyboard.press("]");
    await page.keyboard.press("3");
    await page.waitForURL(/v=3/, { timeout: 5000 }).catch(() => undefined);
    await page.locator('nav[aria-label="On this page"] a').last().click();
    await page.waitForTimeout(800);
    const outline = await page.locator('nav[aria-label="On this page"] a[aria-current]').textContent();
    console.log(
      `Keys: j stepped ${stepped}; panel ${shown} → ] ${folded} → reload ${reloaded}; outline after a click: ${outline}`,
    );
    console.log(`Console problems: ${problems.length ? problems.join("\n") : "none"}`);
  } finally {
    await withE2EDatabase((sql) =>
      sql.begin(async (tx) => {
        // Replica mode skips the cascades as well as the release guard, so the comments go first by hand.
        await tx`set local session_replication_role = replica`;
        const children = await tx<{ table_name: string; column_name: string }[]>`
          select kcu.table_name, kcu.column_name
          from information_schema.referential_constraints rc
          join information_schema.key_column_usage kcu on kcu.constraint_name = rc.constraint_name
          join information_schema.constraint_column_usage ccu on ccu.constraint_name = rc.unique_constraint_name
          where ccu.table_name = 'requests' and ccu.column_name = 'id' and kcu.table_name <> 'requests'`;
        for (const { table_name, column_name } of children)
          await tx`delete from ${tx(table_name)} where ${tx(column_name)}::text in (select id::text from requests where org_id = ${orgId})`;
        await tx`delete from requests where org_id = ${orgId}`;
      }),
    );
    await team.close();
    await deleteTestUser(extra.id);
  }
});

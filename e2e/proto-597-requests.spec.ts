// PROTOTYPE (#597), throwaway: seeds a local workspace with worst-case Requests, opens /proto-requests-list headed for
// Nikhil to flip through, and deletes everything when he presses Resume (or closes the inspector). Local database only.
// Run it with scripts/proto-597.sh. Never part of a suite.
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

test("PROTOTYPE #597: flip through the Requests list directions", async ({ browser }) => {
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
    const { page } = people.admin;
    await page.setViewportSize({ width: 1440, height: 900 });
    const shots = process.env.PROTO_597_SHOTS;
    if (!shots) {
      await page.goto("/proto-requests-list?v=1");
      await page.pause();
      return;
    }
    // The agent's own check: every direction, light and dark, at each width, with the console watched.
    const problems: string[] = [];
    page.on("console", (message) => message.type() === "error" && problems.push(message.text()));
    page.on("pageerror", (error) => problems.push(error.message));
    for (const theme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: theme });
      for (const width of [1440, 1024, 390]) {
        await page.setViewportSize({ width, height: 900 });
        for (const v of [1, 2, 3]) {
          await page.goto(`/proto-requests-list?v=${v}`);
          await page.waitForTimeout(1500);
          await page.screenshot({ path: `${shots}/v${v}-${width}-${theme}.png` });
        }
      }
    }
    // Keyboard: J moves, → unfolds an original's follow-ups and ← folds them, 2 switches direction, in every direction.
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const v of [1, 2, 3]) {
      await page.goto(`/proto-requests-list?v=${v}`);
      const rows = page.locator("[data-proto-row]");
      await rows.first().click();
      await page.keyboard.press("j");
      const second = await page.evaluate(
        () => (document.activeElement as HTMLElement | null)?.dataset.protoRow ?? null,
      );
      const original = page.locator('[data-proto-row][aria-expanded="true"]').first();
      await original.focus();
      const before = await rows.count();
      await page.keyboard.press("ArrowLeft");
      const folded = await rows.count();
      await page.keyboard.press("ArrowRight");
      const unfolded = await rows.count();
      console.log(
        `v${v}: j focused ${second ? "the next row" : "nothing"}; rows ${before} → ← ${folded} → → ${unfolded}`,
      );
    }
    // Triage: Space folds the preview (and the side panel with it) away and back; the choice survives a reload.
    await page.goto("/proto-requests-list?v=1");
    const triage = page.locator("[data-proto-row]");
    await triage.first().click();
    const panes = () =>
      page.evaluate(() => ({
        wide: Boolean(document.querySelector("[data-wide]")),
        preview: Boolean(document.querySelector('section[aria-label^="LAN"]')),
        panel: Boolean(document.querySelector('aside[aria-label="Details"]')),
        focused: (document.activeElement as HTMLElement | null)?.dataset.protoRow ?? null,
      }));
    const shown = await panes();
    await page.keyboard.press(" ");
    const folded = await panes();
    for (const theme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: theme });
      for (const width of [1440, 1024]) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(400);
        await page.screenshot({ path: `${shots}/v1-wide-${width}-${theme}.png` });
      }
    }
    await page.emulateMedia({ colorScheme: "light" });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.reload();
    await page.waitForTimeout(1500);
    const reloaded = await panes();
    await triage.first().focus();
    await page.keyboard.press(" ");
    const back = await panes();
    await page.locator('button[aria-label="Hide details"]').click();
    await page.locator('button[aria-label="Hide preview"]').click();
    await page.locator('button[aria-label="Show preview"]').click();
    const panelKept = await panes();
    await page.locator('button[aria-label="Show details"]').click();
    console.log(
      `Triage panes: ${JSON.stringify({ shown, folded, reloaded, back, panelStaysHidden: !panelKept.panel })}`,
    );
    await page.keyboard.press("2");
    await page.waitForURL(/v=2/, { timeout: 5000 }).catch(() => undefined);
    console.log(`2 switched to: ${new URL(page.url()).searchParams.get("v")}`);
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

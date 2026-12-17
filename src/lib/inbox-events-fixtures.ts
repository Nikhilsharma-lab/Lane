/**
 * #622 (spec #620): the workspace, people and actions the inbox-events-*.test.ts files share. Each test file mocks
 * the session with its own hoisted object and hands it to `setUpInboxEventsWorkspace`, which `as` then switches.
 */
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, vi } from "vitest";
import type { Session } from "@/lib/session";
import { addMembers, setMembers } from "@/test/member-fixtures";
import { requireTestDatabase } from "@/test/test-database";

export const ORG = "org_inbox_events";
export const ADMIN = "ie_admin";
export const OTHER_ADMIN = "ie_other_admin";
export const REQUESTER = "ie_requester";
export const PICKER = "ie_picker";
export const TEAMMATE = "ie_teammate";
export const REVIEWER = "ie_reviewer";
export const VIEWER = "ie_viewer";
export const GUEST = "ie_guest";
export const ROLES: Record<string, NonNullable<Session["role"]>> = {
  [ADMIN]: "admin",
  [OTHER_ADMIN]: "admin",
  [REQUESTER]: "member",
  [PICKER]: "member",
  [TEAMMATE]: "member",
  [REVIEWER]: "member",
  [VIEWER]: "viewer",
  [GUEST]: "guest",
};
export const EVERYONE = Object.keys(ROLES);

export const connection = postgres(requireTestDatabase(process.env.DATABASE_URL).url, {
  max: 2,
  prepare: false,
  onnotice: () => {},
});
let roles = { ...ROLES };
let session: Session;

/** The workspace and its people in all four roles, reset before each test; `mocked` is the test file's session. */
export function setUpInboxEventsWorkspace(mocked: Session) {
  session = mocked;
  beforeAll(async () => {
    await connection`insert into organizations(id,name,slug) values (${ORG},'Inbox events','inbox-events') on conflict do nothing`;
    for (const id of EVERYONE)
      await connection`insert into profiles(id,full_name,email) values (${id},${id},${id + "@example.test"}) on conflict do nothing`;
  });
  beforeEach(async () => {
    vi.stubEnv("TRIAGE_TOKEN_SECRET", "inbox-events-test-secret".repeat(3));
    roles = { ...ROLES };
    await setMembers(ORG, roles);
  });
  afterEach(() => vi.unstubAllEnvs());
  // The workspace stays: a released Request's history can't be deleted, as in the release tests.
  afterAll(() => connection.end());
}

export function as(userId: string) {
  session.userId = userId;
  session.orgId = ORG;
  session.role = roles[userId];
}
export async function changeRole(userId: string, role: NonNullable<Session["role"]>) {
  roles[userId] = role;
  await addMembers(ORG, { [userId]: role });
}

export const revisionOf = async (requestId: string) =>
  (await connection`select agreement_revision from requests where id = ${requestId}`)[0].agreement_revision as number;
export const changeContext = async (requestId: string) => ({
  orgId: ORG,
  requestId,
  expectedRevision: await revisionOf(requestId),
  operationId: randomUUID(),
});

export const draft = {
  title: "Export is hard to find",
  description: "Customers can't find where to export their invoices.",
  affectedPeople: "",
  desiredChange: "",
  observedEvidence: "",
  uncertainty: "",
  usefulLink: "",
};
export const prediction = { kind: "no_measurable_impact" as const, reason: "Keeps invoices where people expect them." };

/** Files a Request the way Intake does, as `userId`. */
export async function file(userId: string) {
  const intake = await import("@/app/(app)/intake/actions");
  as(userId);
  const reviewed = await intake.runTriage(
    roles[userId] === "guest" ? draft : { ...draft, expectedImpact: prediction },
    { orgId: ORG },
  );
  if (!reviewed.success) throw new Error(JSON.stringify(reviewed));
  const saved = await intake.saveRequest({ token: reviewed.token, editedProblemText: null }, { orgId: ORG });
  if (!saved.success) throw new Error(JSON.stringify(saved));
  return saved.requestId;
}
export const conversion = {
  kind: "measurement",
  version: 2,
  primary: { key: "conversion", name: "", unit: "percent", current: 50, target: 80, noBaseline: false, check: "" },
  measurement: { audience: "all", platform: "all", windowDays: 7, exactDates: false, startDate: "", endDate: "" },
  guardrails: [],
};
/** A Requester's measured Request, already Done (filing subscribes the Requester). */
export async function doneRequest() {
  const [row] = await connection`
    insert into requests(org_id,title,description,affected_people,created_by,status,expected_impact,created_at)
    values (${ORG},'Checkout problem','Unable to pay','All shoppers',${REQUESTER},'done',${connection.json(conversion)},'2026-10-01T00:00:00Z')
    returning id`;
  return row.id as string;
}
/** An Open Request with nothing on it but its Requester. */
export async function openRequest() {
  const [row] = await connection`
    insert into requests(org_id,title,description,created_by)
    values (${ORG},'Checkout problem','People cannot complete checkout',${REQUESTER}) returning id`;
  return row.id as string;
}

export async function choose(userId: string, requestId: string, subscribed: boolean) {
  const { setRequestSubscription } = await import("@/app/(app)/requests/[id]/subscription-actions");
  as(userId);
  return setRequestSubscription(requestId, subscribed, { orgId: ORG });
}
export async function pickUp(userId: string, requestId: string) {
  const { pickUpRequest } = await import("@/app/(app)/requests/[id]/actions");
  as(userId);
  return pickUpRequest(requestId, { orgId: ORG });
}
export async function markDone(userId: string, requestId: string) {
  const { markDone } = await import("@/app/(app)/requests/[id]/actions");
  as(userId);
  return markDone(requestId, { orgId: ORG });
}
export async function reopen(userId: string, requestId: string) {
  const { undoMarkDone } = await import("@/app/(app)/requests/[id]/actions");
  as(userId);
  return undoMarkDone(requestId, { orgId: ORG });
}
export async function recordRelease(userId: string, requestId: string) {
  const { changeRequestRelease } = await import("@/app/(app)/requests/[id]/release-actions");
  as(userId);
  return changeRequestRelease(await changeContext(requestId), {
    kind: "release",
    exposureDate: "2026-10-21",
    evidence: "Full rollout in release log",
    audienceConfirmed: true,
    valueBeforeRelease: { value: 50, unit: "%" },
  });
}
export async function close(userId: string, requestId: string) {
  const { changeRequestOutcome } = await import("@/app/(app)/requests/[id]/outcome-actions");
  as(userId);
  return changeRequestOutcome(await changeContext(requestId), {
    kind: "measured",
    primary: { kind: "numeric", actual: 62 },
    guardrails: [],
    evidence: "Analytics dashboard export, 21–28 October",
    observedFrom: "2026-10-21",
    observedTo: "2026-10-28",
  });
}
export async function closeWithoutResult(userId: string, requestId: string) {
  const { changeRequestOutcome } = await import("@/app/(app)/requests/[id]/outcome-actions");
  as(userId);
  return changeRequestOutcome(await changeContext(requestId), {
    kind: "exception",
    reasonCode: "cannot_measure",
    reason: "",
  });
}
export async function handOver(userId: string, requestId: string, recipient: string) {
  const { changeRequestRelease } = await import("@/app/(app)/requests/[id]/release-actions");
  as(userId);
  return changeRequestRelease(await changeContext(requestId), {
    kind: "transfer",
    recipientId: recipient,
    reason: "The Requester moved on",
  });
}
export async function takeOn(userId: string, requestId: string) {
  const { takeOnGuestSubmission } = await import("@/app/(app)/requests/[id]/take-on-actions");
  as(userId);
  return takeOnGuestSubmission(await changeContext(requestId));
}
export async function askToReview(userId: string, requestId: string, reviewer: string) {
  const { addReviewers } = await import("@/app/(app)/requests/[id]/reviewer-actions");
  as(userId);
  return addReviewers(await changeContext(requestId), { nominees: [{ kind: "member", userId: reviewer }], note: "" });
}
export async function answer(userId: string, requestId: string, kind: "looks_good" | "concern", reason = "") {
  const { answerReview } = await import("@/app/(app)/requests/[id]/reviewer-actions");
  const [{ reviewers }] = await connection<{ reviewers: { id: string; nominee: { userId: string } }[] }[]>`
    select reviewers from request_agreements where request_id = ${requestId}`;
  as(userId);
  return answerReview(await changeContext(requestId), {
    reviewerId: reviewers.find((r) => r.nominee.userId === userId)!.id,
    kind,
    reason,
  });
}

/** `userId`'s Inbox, as the Inbox page loads it. */
export async function inboxOf(userId: string, keep?: string) {
  const { loadInbox } = await import("@/lib/data/inbox");
  return loadInbox({ userId, orgId: ORG, role: roles[userId] }, new Date(), { keep });
}
/** The For-your-information items about `requestId` in `userId`'s Inbox, as "kind by actor", sorted. */
export async function fyi(userId: string, requestId: string) {
  const inbox = await inboxOf(userId);
  return inbox.forYourInformation
    .filter((item) => item.requestId === requestId)
    .map((item) => `${item.type} by ${item.actorName}`)
    .sort();
}
/** The Needs-you kinds about `requestId` in `userId`'s Inbox. */
export async function needsYou(userId: string, requestId: string) {
  return (await inboxOf(userId)).needsYou.filter((item) => item.requestId === requestId).map((item) => item.kind);
}
/** Everyone, in all four roles, whose Inbox holds a `kind` item about `requestId`. */
export async function whoGets(requestId: string, kind: string) {
  const people: string[] = [];
  for (const person of EVERYONE)
    if ((await inboxOf(person)).forYourInformation.some((i) => i.requestId === requestId && i.type === kind))
      people.push(person);
  return people.sort();
}
/** Each subscriber's For-your-information items about `requestId`, to check an action added none. */
export async function everyonesItems(requestId: string) {
  return Object.fromEntries(await Promise.all(EVERYONE.map(async (p) => [p, await fyi(p, requestId)] as const)));
}

import type { RequestSidePanelData } from "@/lib/data/request-side-panel";
import type { RequestDetail } from "./detail-view";

/** The Requests the bar's first-render tests read (#635, #718): one per stage of the journey, and the side panel. */
export const READER = "user_reader";
export const open = {
  id: "request-1",
  requestNumber: 7,
  priority: "none",
  title: "Checkout fails on mobile",
  description: "People can't pay on phones.",
  affectedPeople: null,
  desiredChange: null,
  observedEvidence: null,
  uncertainty: null,
  usefulLink: null,
  reframedProblem: null,
  extractedSolution: null,
  classification: "problem",
  status: "open",
  assignedTo: null,
  createdBy: "user_robin",
  createdAt: new Date("2026-10-20T10:00:00Z"),
  creatorName: "Robin Requester",
  assigneeName: null,
  agreementRevision: 1,
  reviewerOutline: [],
} as unknown as RequestDetail;
export const release = {
  exposureDate: "2026-10-01",
  audience: "All shoppers",
  evidence: "Rollout log",
  dueDate: "2026-11-01",
  startDate: "2026-10-01",
  windowKind: "relative",
};
export const at = (status: "in_progress" | "done" | "measuring", facts: Partial<RequestDetail> = {}): RequestDetail =>
  ({
    ...open,
    status: status === "measuring" ? "done" : status,
    assignedTo: "user_dev",
    assigneeName: "Dev Designer",
    ...(status === "measuring" ? { releaseState: { version: 1, ownerId: "user_robin", release, history: [] } } : {}),
    ...facts,
  }) as RequestDetail;

const metric = {
  kind: "metric",
  metric: "Checkout completion",
  baseline: null,
  target: 70,
  unit: "%",
  source: "Checkout funnel",
  reviewAfterDays: 30,
};
/** Open with a saved goal and no PRD: pickup waits on the PRD (#534). */
export const needsPrd = {
  ...open,
  expectedImpact: metric,
  pickupBlockedReason: { code: "prd", reason: "Add a PRD or brief before pickup." },
} as unknown as RequestDetail;
/** Open with its PRD, and a goal still to finish (#153). */
export const needsGoal = {
  ...open,
  prdUrl: "https://docs.example.test/checkout-prd",
  pickupBlockedReason: { code: "plan", reason: "Add the metric’s current value before pickup." },
} as unknown as RequestDetail;
/** Both: the goal to finish and no PRD. The PRD comes first (spec #715, decision 3). */
export const needsBoth = {
  ...open,
  expectedImpact: metric,
  pickupBlockedReason: { code: "plan", reason: "Add the metric’s current value before pickup." },
} as unknown as RequestDetail;
export const noResult = at("done", { noMeasurableImpactReason: "A copy change" });
export const closed = at("measuring", {
  agreementBlocked: true,
  exceptionClosure: {
    version: 1,
    kind: "exception",
    reasonCode: "other",
    reason: "Shipped elsewhere",
    actorId: "user_robin",
    ownerId: "user_robin",
    closedAt: "2026-11-02T10:00:00Z",
    operationId: "op-1",
    fingerprint: "f",
    release,
    revision: 1,
  },
} as unknown as Partial<RequestDetail>);

export const panel: RequestSidePanelData = {
  requester: { name: "Robin Requester", label: "PM", former: false },
  followUpOf: null,
  followUps: [
    {
      id: "request-2",
      requestNumber: 8,
      title: "Retry the payment",
      status: "open",
      createdAt: "2026-10-21T09:00:00.000Z",
    },
  ],
  others: [
    {
      id: "request-3",
      requestNumber: 3,
      title: "Saved cards vanish",
      status: "in_progress",
      createdAt: "2026-09-14T09:00:00.000Z",
    },
  ],
  assigneeLeft: false,
};

export const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
/** What a person reads: the text, without what is hidden from them (an avatar's initials, an icon). */
export const visible = (markup: string) =>
  text(markup.replace(/<(\w+)[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/\1>/g, "")).trim();
/** The page's bar: the page strip, up to the end of its header. */
export const bar = (markup: string) => {
  const start = markup.indexOf('data-slot="page-strip"');
  return markup.slice(start, markup.indexOf("</header>", start));
};
/** Each button's name: its aria-label, or its text. */
export const buttons = (markup: string) =>
  [...markup.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].map(
    ([, attributes, content]) => /aria-label="([^"]*)"/.exec(attributes)?.[1] ?? text(content).trim(),
  );
/** The bar's own tools, on every Request: what is left is the slot. */
const TOOLS = new Set([
  "Previous Request",
  "Next Request",
  "Subscribe",
  "Unsubscribe",
  "More actions",
  "Hide details",
  "Show details",
]);
/** The bar's slot as a person meets it: its buttons, and the lines it reads. */
export const slot = (markup: string) => {
  const shown = bar(markup);
  return {
    buttons: buttons(shown).filter((name) => !TOOLS.has(name)),
    lines: [...shown.matchAll(/<p(?:\s[^>]*)?>([\s\S]*?)<\/p>/g)].map(([, content]) => visible(content)),
  };
};

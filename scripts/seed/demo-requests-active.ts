// Copperline's work under way and waiting: In progress and Open.

import { metricGoal, checkGoal, type Seed } from "./demo-request-shape";

export const ACTIVE: Seed[] = [
  // ----- In progress ---------------------------------------------------------------------------------------------
  {
    key: "export-timeout",
    title: "Month-end export times out for large workspaces",
    description:
      "Workspaces with more than 50,000 transactions a month can't export the month in one go. The export spins for 60 seconds and fails. Their finance teams export week by week and stitch the files together, on the busiest day of their month.",
    by: "priya",
    created: 15,
    project: "reporting",
    type: "bug",
    labels: ["enterprise", "escalation"],
    priority: "high",
    goal: metricGoal("exports", 91, 99.5, { window: 30 }),
    prd: true,
    evidence: "Export service logs: 9% of exports fail, all from the 40 largest workspaces.",
    assignee: "lucas",
    pickedUp: 4,
    comments: [
      [
        "lucas",
        3,
        "Moving large exports to a background job that emails a link when it's ready. The 60s limit is the request timeout, not the database.",
      ],
      ["daniel", 3, "Then the screen should say it'll email them, with a time estimate. I'll mock that up."],
    ],
  },
  {
    key: "mobile-receipts",
    title: "Approvers on mobile can't see the attached receipt",
    description:
      "On a phone, the receipt preview in an approval opens as a blank grey box. Approvers either approve blind or wait until they're at a laptop. It only affects PDFs; photos are fine.",
    by: "hannah",
    created: 10,
    project: "approvals",
    type: "bug",
    priority: "urgent",
    goal: metricGoal("approvers", 1240, 1400),
    prd: true,
    assignee: "mei",
    pickedUp: 7,
    comments: [
      ["mei", 7, "Reproduced on iOS Safari and Chrome for Android. Desktop is fine."],
      [
        "ana",
        6,
        "The PDF viewer we use doesn't support mobile. Swapping to rendering the first page as an image, with a link to the full file.",
      ],
    ],
  },
  {
    key: "invite-teammates",
    title: "New admins don't know who else to invite",
    description:
      "The person who signs up is usually the finance lead. They don't invite approvers or card holders until something forces them to, so the workspace stays a one-person tool through the whole trial.",
    by: "priya",
    created: 19,
    project: "onboarding",
    type: "improvement",
    priority: "medium",
    goal: metricGoal("team", 22, 32, { window: 30 }),
    prd: true,
    assignee: "daniel",
    pickedUp: 11,
    comments: [
      [
        "daniel",
        9,
        "Suggesting invites by role (approvers, card holders, accountant) instead of one empty email field.",
      ],
    ],
  },
  {
    key: "filter-approver",
    title: "Spend reports can't be filtered by approver",
    description:
      'Auditors ask "show me everything Marcus approved last quarter". Today that\'s an export to Excel and a pivot table. Our largest customers do this every quarter.',
    by: "ana",
    created: 13,
    project: "reporting",
    type: "improvement",
    labels: ["enterprise"],
    priority: "low",
    goal: checkGoal(
      "An auditor's question answered in Copperline",
      "List everything one approver approved in a quarter, with totals, without exporting.",
      "Done from the spend report in under a minute by someone who hasn't seen the filter.",
    ),
    prd: true,
    assignee: "mei",
    pickedUp: 3,
  },
  {
    key: "pdf-line-items",
    title: "Invoice PDFs break when a line item description is long",
    description:
      "A line item with a long description pushes the totals onto a second page and overlaps the footer. Suppliers have sent us PDFs where the total is printed over the bank details.",
    by: "hannah",
    created: 9,
    project: "invoicing",
    type: "bug",
    priority: "medium",
    goal: metricGoal("tickets", 47, 42),
    prd: true,
    assignee: "ana",
    pickedUp: 2,
  },

  // ----- Open ----------------------------------------------------------------------------------------------------
  {
    key: "reminders-follow-up",
    title: "Late payments are waiting on approvers, not on AP",
    description:
      "Follow-up to the payment reminders work. Reminders to AP didn't move on-time payment much (58% to 61%). In most late invoices we looked at, AP was ready to pay but the invoice was still waiting for an approver.",
    by: "hannah",
    created: 19,
    project: "invoicing",
    type: "improvement",
    priority: "high",
    goal: metricGoal("onTime", 61, 72, { guardrails: [["tickets", "at_most", 50, 47]] }),
    followUpOf: "payment-reminders",
    evidence: "Of 120 late invoices sampled in November, 84 were still unapproved on their due date.",
    comments: [
      ["priya", 18, "Good catch. Can we see whether the approve-from-email work already moved some of these?"],
    ],
  },
  {
    key: "missed-approvals",
    title: "Approvers miss invoices that are waiting on them",
    description:
      "Approvers only hear about pending invoices from the daily digest email, and most of them have filtered it. 38% of invoices still wait more than 3 days for a decision. Approvers tell us they'd act the same day if they knew something was waiting.",
    by: "hannah",
    created: 3,
    project: "approvals",
    type: "improvement",
    priority: "high",
    goal: metricGoal("waiting", 38, 25, { guardrails: [["tickets", "at_most", 50, 47]] }),
    prd: true,
    assignee: "mei",
    comments: [
      ["mei", 2, "Is Slack in scope? Most approvers at our bigger customers live there."],
      ["hannah", 2, "Let's start with what we own (email and in-app), then look at Slack."],
    ],
  },
  {
    key: "bank-feed-stall",
    title: "Trial workspaces stall before connecting a bank feed",
    description:
      "Without a bank feed, a trial workspace has no transactions and nothing to show. People reach the bank list, can't find their bank, and leave. Maybe a setup checklist on the home screen would help them come back to it.",
    by: "priya",
    created: 4,
    project: "onboarding",
    type: "improvement",
    priority: "urgent",
    gate: {
      classification: "hybrid",
      problem: "Trial workspaces that can't find their bank in the list leave before seeing any transactions.",
      solution: "A setup checklist on the home screen.",
    },
    goal: metricGoal("setup", 31, 40),
    prd: true,
  },
  {
    key: "card-source",
    title: "Finance admins can't tell which card a transaction came from",
    description:
      "Transactions show the merchant and the cardholder but not the card. People with a physical and a virtual card, or a card per project, can't tell them apart, so they ask support to look it up.",
    by: "priya",
    created: 6,
    project: "reporting",
    type: "bug",
    priority: "medium",
    goal: metricGoal("tickets", 47, 40),
    evidence: "38 tickets last month asked which card a charge was on.",
  },
  {
    key: "currency-rounding",
    title: "Multi-currency totals are off by a cent",
    description:
      "Reports that mix EUR and USD round each line, then add them up. The total ends up a cent or two away from the ledger, and auditors flag every mismatch, however small.",
    by: "ana",
    created: 2,
    project: "reporting",
    type: "bug",
    labels: ["enterprise"],
    priority: "high",
    goal: checkGoal(
      "Report totals match the ledger to the cent",
      "Compare a quarter's multi-currency spend report with the ledger export for five customer workspaces.",
      "Every total matches exactly.",
    ),
    prd: true,
    assignee: "lucas",
  },
  {
    key: "bulk-edit",
    title: "Cost centres can only be edited one transaction at a time",
    description:
      "After a reorg, admins re-assign hundreds of transactions to new cost centres. Today that's one transaction at a time, which takes an afternoon. Several admins asked for bulk editing.",
    by: "daniel",
    created: 17,
    project: "reporting",
    type: "new_feature",
    priority: "medium",
    goal: metricGoal("bulk", null, 25),
    comments: [["ana", 16, "Bulk edit needs an undo. One wrong selection can re-tag a whole quarter."]],
  },
  {
    key: "dark-mode",
    title: "Add a dark mode to the dashboard",
    description:
      "Can we add a dark mode? During month-end close our finance users work late, and the bright dashboard is tiring. A few have asked for it on calls.",
    by: "lucas",
    created: 12,
    type: "new_feature",
    labels: ["accessibility"],
    priority: "low",
    gate: {
      classification: "solution",
      problem: "Finance teams working late during month-end close find the bright dashboard tiring to read.",
      solution: "A dark mode for the dashboard.",
    },
    goal: checkGoal(
      "The dashboard reads well in a dark theme",
      "Switch to the dark theme and walk the dashboard, reports and approval screens.",
      "No text below 4.5:1 contrast and every chart stays readable.",
    ),
  },
  {
    key: "sso",
    title: "Enterprise prospects won't sign without single sign-on",
    description:
      "Three enterprise prospects this quarter stopped at security review because we have no SSO. Their IT teams won't approve a tool that has its own passwords.",
    by: "omar",
    created: 8,
    type: "new_feature",
    labels: ["enterprise"],
    priority: "high",
    guest: { takenOn: ["priya", 6] },
    goal: metricGoal("trial", 18, 25, { audience: "Enterprise trials" }),
    comments: [
      ["priya", 6, "Taking this on. Omar, can you share the three security questionnaires?"],
      ["omar", 5, "Shared them with you on Drive. All three ask for SAML; one also wants SCIM."],
    ],
  },
  {
    key: "vat-invoices",
    title: "Customers can't find where to download their VAT invoices",
    description:
      "Customers in the EU need our VAT invoice for their own books every month. They ask me where to download it almost every week. It's under Settings → Billing → History, which nobody finds.",
    by: "omar",
    created: 1,
    guest: {},
  },
];

// PROTOTYPE (#555), throwaway. Realistic rows: two follow-ups of one Measuring Request, a three-step chain
// (Closed → Measuring → Open) and a Done follow-up of a Closed Request. Older follow-ups had their titles edited;
// a new one keeps its original's title, as createFollowUpRequest does.
import type { JourneyStatus } from "@/lib/request-journey";
import type { RequestPriority } from "@/lib/request-constants";

export type ProtoRow = {
  id: string;
  number: number;
  title: string;
  status: JourneyStatus;
  priority: RequestPriority;
  project: string;
  followUpOf?: string;
};

export const ROWS: ProtoRow[] = [
  {
    id: "r31",
    number: 31,
    title: "Saved views need an empty state",
    status: "open",
    priority: "low",
    project: "Workspace",
  },
  {
    id: "r29",
    number: 29,
    title: "Address autocomplete misses flat numbers",
    status: "open",
    priority: "high",
    project: "Checkout",
    followUpOf: "r12",
  },
  {
    id: "r26",
    number: 26,
    title: "Onboarding checklist: the invite step reads as optional",
    status: "open",
    priority: "medium",
    project: "Onboarding",
    followUpOf: "r15",
  },
  {
    id: "r22",
    number: 22,
    title: "Invite email lands in Promotions",
    status: "open",
    priority: "medium",
    project: "Onboarding",
  },
  {
    id: "r27",
    number: 27,
    title: "Guests can't edit their address after paying",
    status: "in_progress",
    priority: "urgent",
    project: "Checkout",
    followUpOf: "r12",
  },
  {
    id: "r23",
    number: 23,
    title: "Pricing compare table on phones",
    status: "in_progress",
    priority: "medium",
    project: "Billing",
  },
  {
    id: "r19",
    number: 19,
    title: "Receipts: show the VAT line on its own",
    status: "done",
    priority: "medium",
    project: "Billing",
    followUpOf: "r9",
  },
  {
    id: "r18",
    number: 18,
    title: "Dark mode charts lose their gridlines",
    status: "done",
    priority: "low",
    project: "Workspace",
  },
  {
    id: "r12",
    number: 12,
    title: "Checkout drops people at the address step",
    status: "measuring",
    priority: "high",
    project: "Checkout",
  },
  {
    id: "r15",
    number: 15,
    title: "Onboarding checklist: fewer people finish setup",
    status: "measuring",
    priority: "high",
    project: "Onboarding",
    followUpOf: "r8",
  },
  {
    id: "r14",
    number: 14,
    title: "Search results hide archived Projects",
    status: "measuring",
    priority: "low",
    project: "Workspace",
  },
  {
    id: "r9",
    number: 9,
    title: "Receipts confuse finance teams",
    status: "closed",
    priority: "medium",
    project: "Billing",
  },
  {
    id: "r8",
    number: 8,
    title: "New workspaces never invite a teammate",
    status: "closed",
    priority: "high",
    project: "Onboarding",
  },
  {
    id: "r5",
    number: 5,
    title: "Settings page is hard to scan",
    status: "closed",
    priority: "none",
    project: "Workspace",
  },
];

/** What `?hidden=1` hides: two originals a filter or a Guest's view leaves out. */
export const HIDDEN_ORIGINALS = new Set(["r12", "r8"]);

"use client";
// PROTOTYPE (#598), throwaway. What both new directions share: the Request's real read, its place in the list
// (the stepper), its one next action or who it waits on, the journey's five steps, and in-tab stand-ins for saving.
// Layout is each variant's own. Never merge; never port any of this into the real page.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { RequestDetailData } from "@/lib/data/requests";
import { journeyStatus, journeyFactsOf, JOURNEY_STATUSES, type Journey } from "@/lib/request-journey";
import { rowJourney, type OverviewRequest } from "@/lib/request-overview";
import { formatRequestCode } from "@/lib/request-code";
import { canChange } from "@/lib/request-access-rules";
import { pickupBlockedMessage, pickupRequester } from "@/lib/request-lifecycle";

export type Role = "admin" | "member" | "guest" | "viewer";
export type Row = Omit<OverviewRequest, "createdAt"> & { createdAt: string };
export type ProtoProps = {
  detail: RequestDetailData;
  rows: Row[];
  orgId: string;
  viewer: { id: string; name: string; role: Role };
};

const RANK = { open: 0, in_progress: 1, done: 2, measuring: 3, closed: 4 } as const;
export const codeOf = (row: { requestNumber?: number | null }) =>
  row.requestNumber ? formatRequestCode(row.requestNumber) : "LAN-?";

/** The list's own order (status, then newest), so the stepper reads "3 of 36" as the list would. */
export function useStepper(rows: Row[], id: string) {
  const router = useRouter();
  const params = useSearchParams();
  const ordered = useMemo(
    () =>
      [...rows].sort(
        (a, b) =>
          RANK[rowJourney(a as never).status] - RANK[rowJourney(b as never).status] ||
          b.createdAt.localeCompare(a.createdAt),
      ),
    [rows],
  );
  const index = ordered.findIndex((row) => row.id === id);
  const go = useCallback(
    (delta: number) => {
      const next = ordered[index + delta];
      if (next) router.replace(`/proto-request-page/${next.id}?v=${params.get("v") ?? "2"}`, { scroll: false });
    },
    [ordered, index, router, params],
  );
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable) return;
      if (event.metaKey || event.ctrlKey || event.altKey || document.querySelector("[role=dialog]")) return;
      if (event.key === "j") go(1);
      if (event.key === "k") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go]);
  return { index, total: ordered.length, go, hasPrevious: index > 0, hasNext: index < ordered.length - 1 };
}

export type NextStep =
  | { kind: "action"; label: string; blocked: string | null }
  | { kind: "waiting"; words: string }
  | { kind: "none"; words: string };

/** Triage's one next action: what this reader does next, or who the Request is waiting on. */
export function nextStep(detail: RequestDetailData, viewer: ProtoProps["viewer"], journey: Journey): NextStep {
  const { request } = detail;
  const changes = canChange({ userId: viewer.id, role: viewer.role === "guest" ? "member" : viewer.role }, request);
  const requester = request.guestSubmission?.takenOnByName ?? request.creatorName ?? "the Requester";
  const assignee = request.assigneeName ?? "whoever picked it up";
  if (journey.status === "closed") return { kind: "none", words: journey.label };
  if (viewer.role === "viewer") return { kind: "none", words: "You can read this Request. Viewers change nothing." };
  if (viewer.role === "guest") {
    if (request.guestSubmission?.state === "waiting")
      return { kind: "waiting", words: "Waiting for a Member to take it on" };
    return { kind: "waiting", words: journey.status === "open" ? "Waiting to be picked up" : `${journey.label}` };
  }
  if (journey.status === "open") {
    const block = request.pickupBlockedReason ?? null;
    if (block?.code === "take_on_first") return { kind: "action", label: "Take on", blocked: null };
    const who = pickupRequester(
      {
        guestSubmission: request.guestSubmission?.state ?? null,
        creatorName: request.creatorName,
        takenOnByName: request.guestSubmission?.takenOnByName ?? null,
      },
      changes,
    );
    return { kind: "action", label: "Pick up", blocked: block ? pickupBlockedMessage(block, who) : null };
  }
  const mine = request.assignedTo === viewer.id || viewer.role === "admin";
  if (journey.status === "in_progress")
    return mine
      ? { kind: "action", label: "Mark Done", blocked: null }
      : { kind: "waiting", words: `Waiting on ${assignee} to mark it Done` };
  if (journey.status === "done")
    return mine || changes
      ? { kind: "action", label: "Record release", blocked: null }
      : { kind: "waiting", words: `Waiting on ${assignee} to record the release` };
  return changes
    ? { kind: "action", label: "Close Request", blocked: null }
    : { kind: "waiting", words: `Waiting on ${requester} to record the result` };
}

const day = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : null;

/** The five journey steps with what the saved Request says about each. */
export function journeySteps(detail: RequestDetailData, journey: Journey) {
  const { request } = detail;
  const release = request.releaseState?.release ?? null;
  const at = JOURNEY_STATUSES.findIndex((step) => step.status === journey.status);
  const notes: Record<string, string | null> = {
    open: `Filed by ${request.creatorName ?? "a former member"} on ${day(String(request.createdAt))}`,
    in_progress: request.assigneeName ? `Picked up by ${request.assigneeName}` : null,
    done: at >= 2 ? "Marked Done" : null,
    measuring: release ? `Live since ${day(release.exposureDate)}. Result due ${day(release.dueDate)}` : null,
    closed: null,
  };
  const closed = journey.status === "closed";
  return JOURNEY_STATUSES.map((step, i) => ({
    ...step,
    label: step.status === "closed" && closed ? journey.label : step.label,
    state: i < at || closed ? ("past" as const) : i === at ? ("current" as const) : ("next" as const),
    note: notes[step.status],
  }));
}

export const journeyOf = (detail: RequestDetailData) => journeyStatus(journeyFactsOf(detail.request as never));

export type LocalComment = { id: string; body: string; authorName: string; createdAt: string };

/** Stand-ins: the next action and comments live in this tab only, and say so. */
export function useStubs() {
  const [comments, setComments] = useState<LocalComment[]>([]);
  const [acted, setActed] = useState<string | null>(null);
  return {
    comments,
    addComment: (body: string, authorName: string) =>
      setComments((current) => [
        ...current,
        { id: `local-${Date.now()}`, body, authorName, createdAt: new Date().toISOString() },
      ]),
    acted,
    act: setActed,
  };
}

const DAY = 86_400_000;
export function when(iso: string | Date, now = Date.now()) {
  const at = new Date(iso).getTime();
  const days = Math.floor((now - at) / DAY);
  if (days < 1) {
    const hours = Math.floor((now - at) / 3_600_000);
    return hours < 1 ? "Just now" : `${hours}h ago`;
  }
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export const problemOf = (detail: RequestDetailData) => detail.request.reframedProblem || detail.request.description;

export const contextOf = (detail: RequestDetailData) =>
  [
    { label: "Users", value: detail.request.affectedPeople },
    { label: "Desired change", value: detail.request.desiredChange },
    { label: "Supporting information", value: detail.request.observedEvidence },
    { label: "Open questions", value: detail.request.uncertainty },
  ].filter((item): item is { label: string; value: string } => Boolean(item.value));

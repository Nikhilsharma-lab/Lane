"use client";
// Adapted from licensed Arc Pro search-results (https://uiarc.dev).
// Arc Pro source is licensed for Lane, not for redistribution outside this app.

import { statusOfJourney } from "@/components/requests/tasks/statuses";
import { journeyOf } from "@/lib/request-journey";
import { formatRequestCode } from "@/lib/request-code";
import { requestDetailHref, requestListHref } from "@/lib/request-workspace";
import type { WorkspaceSearchProject, WorkspaceSearchRequest, WorkspaceSearchResponse } from "@/lib/workspace-search";

/** A result's journey status (#133), read through the journey module ("Closed without a result" included). */
const resultStatus = (item: WorkspaceSearchRequest) =>
  statusOfJourney(journeyOf(item.status, Boolean(item.withoutResult)));

type Data = Extract<WorkspaceSearchResponse, { success: true }>;
type Category = "all" | "requests" | "projects";
type Match = { kind: "request"; item: WorkspaceSearchRequest } | { kind: "project"; item: WorkspaceSearchProject };
const SORTS = [
  { value: "relevance", label: "Best match" },
  { value: "newest", label: "Newest" },
  { value: "title", label: "A to Z" },
];
const CATEGORIES: { value: Category; label: string }[] = [
  { value: "all", label: "All" },
  { value: "requests", label: "Requests" },
  { value: "projects", label: "Projects" },
];
const titleOf = (result: Match) => (result.kind === "request" ? result.item.title : result.item.name);
const hrefOf = (result: Match) =>
  result.kind === "request" ? requestDetailHref(result.item.id, "all") : requestListHref("all", result.item.id);
const codeOf = (result: Match) =>
  result.kind === "request" && result.item.requestNumber !== undefined
    ? formatRequestCode(result.item.requestNumber)
    : null;
/**
 * Plan item 2.8: one concise name per result. A Request reads its title and code, then (#239) its status and
 * Project, as the row shows them, so similar titles can be told apart: "Checkout fails, LAN-25. In progress,
 * Website". A Project reads its name and "Project". Dates stay visible only.
 */
const nameOf = (result: Match) =>
  result.kind === "project"
    ? `${result.item.name}, Project`
    : `${[result.item.title, codeOf(result)].filter(Boolean).join(", ")}. ${resultStatus(result.item).label}, ${result.item.projectName ?? "No Project"}`;
const countLabel = (count: number) => `${count} ${count === 1 ? "result" : "results"}`;
// Filter chips name calendar days (YYYY-MM-DD) as planned days, the same for everyone (#261).
const dayKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const isApple = () =>
  typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);

/** Arc's per-term marks, escaped so literal punctuation remains safe. Built once per query, not once per row. */
function highlightPattern(query: string) {
  const terms = query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return terms.length ? new RegExp(`(${terms.join("|")})`, "gi") : null;
}

const snippetOf = (result: Match) =>
  result.item.description || (result.kind === "request" ? (result.item.reframedProblem ?? "") : "");

export type { Data, Category, Match };
export {
  resultStatus,
  SORTS,
  CATEGORIES,
  titleOf,
  hrefOf,
  codeOf,
  nameOf,
  countLabel,
  dayKey,
  isApple,
  highlightPattern,
  snippetOf,
};

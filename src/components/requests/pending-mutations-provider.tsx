"use client";

import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import type { OverviewRequest } from "@/lib/request-overview";
import { askBeforeLeavingWhileSaving, createPendingMutationsStore } from "./pending-mutations-provider-store";

/** The fields a pending lifecycle or priority move can change on a row. */
export type RequestPatch = Partial<
  Pick<
    OverviewRequest,
    "status" | "priority" | "assignedTo" | "assigneeName" | "title" | "projectId" | "projectName" | "labelKeys"
  >
> & {
  /** #280: "edit" is a saved Edit Request: its title, Project and labels show while the save runs. */
  kind: "pick-up" | "done" | "undo" | "priority" | "edit";
  /** performance.now() when the patch was applied; the no-revert gate reads it. */
  since: number;
};

/** Plan item 2.5: a comment the viewer posted, shown before addComment answers. */
export type PendingComment = {
  key: string;
  body: string;
  authorName: string;
  createdAt: Date;
  /** The server's id once addComment confirmed it; the row clears when the server list includes it. */
  id?: string;
  /** clock() when addComment confirmed it, for the expiry of a comment the server never lists. */
  confirmedAt?: number;
};

/** A pending comment as Request detail renders it, after the server's comments. */
export type ShownPendingComment = {
  /** The server id once confirmed, so the server copy replaces this row without a remount; the key before. */
  id: string;
  body: string;
  authorName: string;
  createdAt: Date;
  pending: "sending" | "sent";
};

export type PendingMutations = {
  /** Patches keyed by Request id, applied on top of whatever the server rendered. */
  patches: Record<string, RequestPatch>;
  /** Changes whose action has not answered yet. URL sync waits for these only: a confirmed
   * change on a row the server list never re-sends (an older finished Request a Show more read) stays shown but holds nothing. */
  unconfirmed: number;
  /** Returns the rows with every pending patch applied; identity is preserved for untouched rows. Changes nothing. */
  apply<T extends { id: string }>(rows: T[]): T[];
  /** One row through the overlay, without composer inserts (the detail page). Changes nothing. */
  applyOne<T extends { id: string }>(row: T): T;
  /**
   * The server rows a committed render showed (the list's): confirmed patches they show, and composer inserts they
   * include or that expired, are done. Called only once that render is on screen (`usePendingRows`), never during a
   * render: React can pause a render that shows newer rows, and a render with the rows on screen would show them
   * without the patch.
   */
  settle(rows: { id: string }[]): void;
  /** The same for one server row (the detail page): only its confirmed patches, never a composer insert. */
  settleOne(row: { id: string }): void;
  /** Applies a patch in the same tick and returns its token. */
  begin(id: string, patch: Omit<RequestPatch, "since">): number;
  /** The action succeeded: the patch now clears as soon as the server rows show it. */
  confirm(id: string, token: number): void;
  /** The action failed: the patch goes and the server rows show through. */
  rollback(id: string, token: number): void;
  /** A Request the composer just created, shown until the server rows include it. #286: or is still sending (`sending`). */
  insert(row: OverviewRequest): void;
  /** #286: a sending Request the server didn't save goes from the list. */
  withdraw(id: string): void;
  /** Records the outcome (true = succeeded) of the latest action on a Request. */
  track(id: string, outcome: Promise<boolean>): void;
  /** Resolves with whether the latest action on this Request succeeded; true when none is in flight. */
  settled(id: string): Promise<boolean>;
  /** Shows a comment in the same tick and returns its key (plan item 2.5). */
  appendComment(requestId: string, comment: { body: string; authorName: string }): string;
  /** addComment succeeded: the comment now clears as soon as the server's comments include its id. */
  confirmComment(requestId: string, key: string, saved: { id: string; createdAt: Date }): void;
  /** addComment failed: the comment goes. */
  dropComment(requestId: string, key: string): void;
  /** The server's comments, then this Request's pending comments the server does not list yet. Identity is kept when none are pending. */
  commentsFor<C extends { id: string }>(requestId: string, serverComments: C[]): (C | ShownPendingComment)[];
  /** The server's comments a committed render showed: confirmed comments they list, or that expired, are done. */
  settleComments(requestId: string, serverComments: { id: string }[]): void;
};

/**
 * One pending-mutation overlay at layout level (plan item 1.5). The list,
 * detail, summary, counts, the composer insert and detail's comments (plan
 * item 2.5) read through it, so a
 * change shows in the next frame and never visibly reverts: a patch clears
 * only when its action succeeded and the server rows show it, or when the
 * action fails. It never clears on transition end, because Next discards an
 * action's revalidated payload when a navigation lands while it is pending.
 */
const PendingMutationsContext = createContext<PendingMutations | null>(null);

/** The overlay's write side. Its functions keep their identity for the provider's life. */
export type PendingMutationWriter = Pick<
  PendingMutations,
  | "begin"
  | "confirm"
  | "rollback"
  | "insert"
  | "withdraw"
  | "track"
  | "settled"
  | "appendComment"
  | "confirmComment"
  | "dropComment"
>;
const PendingMutationWriterContext = createContext<PendingMutationWriter | null>(null);

export function PendingMutationsProvider({ children }: { children: ReactNode }) {
  const [store] = useState(() => createPendingMutationsStore());
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  // While a change is saving, leaving the page asks first (the browser's own prompt).
  useEffect(() => {
    const ask = askBeforeLeavingWhileSaving(store);
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [store]);
  const value = useMemo(() => store.view(snapshot), [store, snapshot]);
  // Components that only start mutations read this one and never re-render on a patch.
  const [writer] = useState<PendingMutationWriter>(() => {
    const { begin, confirm, rollback, insert, withdraw, track, settled, appendComment, confirmComment, dropComment } =
      store.view(store.getSnapshot());
    return { begin, confirm, rollback, insert, withdraw, track, settled, appendComment, confirmComment, dropComment };
  });
  return (
    <PendingMutationWriterContext.Provider value={writer}>
      <PendingMutationsContext.Provider value={value}>{children}</PendingMutationsContext.Provider>
    </PendingMutationWriterContext.Provider>
  );
}

/** Null outside the provider (older fixtures); consumers fall back to the server rows. */
export const usePendingMutations = () => useContext(PendingMutationsContext);

/**
 * The server rows with every pending change on top. Once the render showing them is on screen, the confirmed
 * changes they show are dropped (an effect: never from a render React may pause or throw away).
 */
export function usePendingRows<T extends { id: string }>(rows: T[]): T[] {
  const overlay = usePendingMutations();
  useEffect(() => {
    overlay?.settle(rows);
  }, [overlay, rows]);
  return useMemo(() => (overlay ? overlay.apply(rows) : rows), [overlay, rows]);
}

/** One server row (Request detail) with its pending changes on top, settled the same way. */
export function usePendingRow<T extends { id: string }>(row: T): T {
  const overlay = usePendingMutations();
  useEffect(() => {
    overlay?.settleOne(row);
  }, [overlay, row]);
  return overlay ? overlay.applyOne(row) : row;
}

/** A Request's server comments, then its pending ones, settled the same way. */
export function usePendingComments<C extends { id: string }>(
  requestId: string,
  comments: C[],
): (C | ShownPendingComment)[] {
  const overlay = usePendingMutations();
  useEffect(() => {
    overlay?.settleComments(requestId, comments);
  }, [overlay, requestId, comments]);
  return useMemo(() => (overlay ? overlay.commentsFor(requestId, comments) : comments), [overlay, requestId, comments]);
}

/** Null outside the provider; mutations then run without an overlay. */
export const usePendingMutationWriter = () => useContext(PendingMutationWriterContext);

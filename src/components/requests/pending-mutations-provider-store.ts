"use client";

import type { OverviewRequest } from "@/lib/request-overview";
import type { PendingComment, PendingMutations, RequestPatch, ShownPendingComment } from "./pending-mutations-provider";

type Field =
  | "status"
  | "priority"
  | "assignedTo"
  | "assigneeName"
  | "title"
  | "projectId"
  | "projectName"
  | "labelKeys";
const FIELDS: Field[] = [
  "status",
  "priority",
  "assignedTo",
  "assigneeName",
  "title",
  "projectId",
  "projectName",
  "labelKeys",
];

/** One action's change to one Request. Later layers win; a layer clears on its own. */
type Layer = { token: number; patch: RequestPatch; confirmed: boolean };
type Insert = { row: OverviewRequest; since: number };
export type PendingSnapshot = {
  layers: Record<string, Layer[]>;
  inserts: Record<string, Insert>;
  comments: Record<string, PendingComment[]>;
};

/** A composer insert the server lists never pick up (another Project's view, say) stops showing after this.
 * A confirmed comment the server never lists (its payload dropped by a navigation) stops showing after it too. */
const INSERT_TTL_MS = 2 * 60 * 1000;

const fieldsOf = (patch: RequestPatch) => FIELDS.filter((field) => patch[field] !== undefined);
const valueOf = (row: object, field: Field) => {
  const value = (row as Partial<Record<Field, unknown>>)[field] ?? null;
  // Labels compare as their keys in order; no labels reads the same as none.
  return Array.isArray(value) ? value.join() || null : value;
};
/**
 * The plan's rule: a patch is reflected once the server row shows its status
 * or priority (an edit: every field it changed). A row that does not carry one of those fields (a partial row,
 * an older fixture) never reflects it: reading a missing priority as "none"
 * would clear a confirmed "No priority" before the server row shows it.
 */
function reflected(row: object, patch: RequestPatch) {
  // An edit carries neither, so it is reflected only once every field it changed shows.
  const decisive = fieldsOf(patch).filter((field) => field === "status" || field === "priority");
  if (decisive.some((field) => (row as Partial<Record<Field, unknown>>)[field] === undefined)) return false;
  const fields = decisive.length ? decisive : fieldsOf(patch);
  return fields.every((field) => valueOf(row, field) === valueOf(patch, field));
}

/**
 * The overlay's state outside React, so it can be tested without a DOM and
 * shared by every consumer under the layout. Reading it during a render changes
 * nothing; what a committed render showed clears through `settle`.
 */
export function createPendingMutationsStore({
  now = () => performance.now(),
  clock = () => Date.now(),
}: {
  now?: () => number;
  clock?: () => number;
} = {}) {
  let snapshot: PendingSnapshot = { layers: {}, inserts: {}, comments: {} };
  let nextToken = 1;
  const listeners = new Set<() => void>();
  const inflight = new Map<string, Promise<boolean>>();
  // Every tracked action not answered yet, two on one Request included: `inflight` keeps only the latest of those.
  let saving = 0;
  // A patched row is rebuilt only when its server row or its layers change, so
  // repeated renders hand memoised rows the same object.
  const patchedRows = new WeakMap<object, { layers: Layer[]; row: object }>();

  function set(next: PendingSnapshot) {
    snapshot = next;
    for (const listener of listeners) listener();
  }
  function setLayers(id: string, layers: Layer[]) {
    const next = { ...snapshot.layers };
    if (layers.length) next[id] = layers;
    else delete next[id];
    set({ ...snapshot, layers: next });
  }

  function setComments(requestId: string, list: PendingComment[]) {
    const next = { ...snapshot.comments };
    if (list.length) next[requestId] = list;
    else delete next[requestId];
    set({ ...snapshot, comments: next });
  }

  /** Confirmed layers the server row shows are done; anything else still overrides it. */
  const liveLayers = (layers: Layer[], row: object) =>
    layers.filter((layer) => !(layer.confirmed && reflected(row, layer.patch)));
  const insertExpired = (insert: Insert) => clock() - insert.since > INSERT_TTL_MS;
  const commentDone = (comment: PendingComment, listed: Set<string>) =>
    (comment.id !== undefined && listed.has(comment.id)) ||
    (comment.confirmedAt !== undefined && clock() - comment.confirmedAt > INSERT_TTL_MS);

  function settleLayers(rows: { id: string }[], withInserts: boolean) {
    let layers = snapshot.layers;
    let inserts = snapshot.inserts;
    for (const row of rows) {
      const current = layers[row.id];
      if (!current) continue;
      const live = liveLayers(current, row);
      if (live.length === current.length) continue;
      layers = { ...layers };
      if (live.length) layers[row.id] = live;
      else delete layers[row.id];
    }
    if (withInserts && Object.keys(inserts).length) {
      const present = new Set(rows.map((row) => row.id));
      for (const [id, insert] of Object.entries(inserts)) {
        if (!present.has(id) && !insertExpired(insert)) continue;
        inserts = { ...inserts };
        delete inserts[id];
      }
    }
    if (layers !== snapshot.layers || inserts !== snapshot.inserts) set({ ...snapshot, layers, inserts });
  }

  function settle(rows: { id: string }[]) {
    if (!Object.keys(snapshot.layers).length && !Object.keys(snapshot.inserts).length) return;
    settleLayers(rows, true);
  }

  function settleOne(row: { id: string }) {
    if (snapshot.layers[row.id]) settleLayers([row], false);
  }

  function settleComments(requestId: string, serverComments: { id: string }[]) {
    const list = snapshot.comments[requestId];
    if (!list) return;
    const listed = new Set(serverComments.map((comment) => comment.id));
    const kept = list.filter((comment) => !commentDone(comment, listed));
    if (kept.length !== list.length) setComments(requestId, kept);
  }

  function overlay<T extends { id: string }>(view: PendingSnapshot, row: T): T {
    const layers = view.layers[row.id];
    if (!layers) return row;
    const live = liveLayers(layers, row);
    if (!live.length) return row;
    const cached = patchedRows.get(row);
    if (cached && cached.layers.length === live.length && cached.layers.every((layer, index) => layer === live[index]))
      return cached.row as T;
    const patched = { ...row } as T & Partial<Record<Field, unknown>>;
    for (const layer of live) for (const field of fieldsOf(layer.patch)) patched[field] = layer.patch[field];
    patchedRows.set(row, { layers: live, row: patched });
    return patched;
  }

  function view(current: PendingSnapshot): PendingMutations {
    const patches: Record<string, RequestPatch> = {};
    const layerEntries = Object.entries(current.layers);
    const inserts = Object.entries(current.inserts);
    let unconfirmed = 0;
    for (const [id, layers] of layerEntries) {
      patches[id] = layers.reduce<RequestPatch>((merged, layer) => ({ ...merged, ...layer.patch }), layers[0].patch);
      unconfirmed += layers.filter((layer) => !layer.confirmed).length;
    }
    for (const list of Object.values(current.comments))
      unconfirmed += list.filter((comment) => comment.id === undefined).length;
    return {
      patches,
      unconfirmed,
      applyOne: (row) => overlay(current, row),
      commentsFor<C extends { id: string }>(requestId: string, serverComments: C[]): (C | ShownPendingComment)[] {
        const pending = current.comments[requestId];
        if (!pending) return serverComments;
        const listed = new Set(serverComments.map((comment) => comment.id));
        const shown: ShownPendingComment[] = [];
        for (const comment of pending) {
          // The server copy now stands in its place (same id, so the row is not remounted).
          if (commentDone(comment, listed)) continue;
          shown.push({
            id: comment.id ?? comment.key,
            body: comment.body,
            authorName: comment.authorName,
            createdAt: comment.createdAt,
            pending: comment.id === undefined ? "sending" : "sent",
          });
        }
        return shown.length ? [...serverComments, ...shown] : serverComments;
      },
      apply<T extends { id: string }>(rows: T[]): T[] {
        // Most renders have no pending work. Preserve their array without
        // scanning it; composer inserts still need the duplicate/expiry checks.
        if (!layerEntries.length && !inserts.length) return rows;
        let changed = false;
        const out = layerEntries.length
          ? rows.map((row) => {
              const next = overlay(current, row);
              if (next !== row) changed = true;
              return next;
            })
          : rows;
        if (!inserts.length) return changed ? out : rows;
        const present = new Set(rows.map((row) => row.id));
        const added: T[] = [];
        for (const [id, insert] of inserts) {
          if (present.has(id) || insertExpired(insert)) continue;
          // Only list-shaped callers receive composer inserts; the row type is the list's.
          added.push(overlay(current, insert.row as unknown as T));
        }
        return changed || added.length ? [...added, ...out] : rows;
      },
      settle,
      settleOne,
      settleComments,
      begin,
      confirm,
      rollback,
      insert,
      withdraw,
      track,
      settled,
      appendComment,
      confirmComment,
      dropComment,
    };
  }

  function appendComment(requestId: string, { body, authorName }: { body: string; authorName: string }) {
    const key = `pending-comment-${nextToken++}`;
    setComments(requestId, [
      ...(snapshot.comments[requestId] ?? []),
      { key, body, authorName, createdAt: new Date(clock()) },
    ]);
    return key;
  }

  function confirmComment(requestId: string, key: string, saved: { id: string; createdAt: Date }) {
    const list = snapshot.comments[requestId];
    if (!list?.some((comment) => comment.key === key)) return;
    setComments(
      requestId,
      list.map((comment) =>
        comment.key === key ? { ...comment, id: saved.id, createdAt: saved.createdAt, confirmedAt: clock() } : comment,
      ),
    );
  }

  function dropComment(requestId: string, key: string) {
    const list = snapshot.comments[requestId];
    if (!list?.some((comment) => comment.key === key)) return;
    setComments(
      requestId,
      list.filter((comment) => comment.key !== key),
    );
  }

  function begin(id: string, patch: Omit<RequestPatch, "since">) {
    const token = nextToken++;
    const layer: Layer = { token, patch: { ...patch, since: now() } as RequestPatch, confirmed: false };
    const fields = fieldsOf(layer.patch);
    // The newest move owns the fields it sets: an Undo over a Done must not
    // fall back to Done when the Undo clears first.
    const older = (snapshot.layers[id] ?? []).flatMap((item) => {
      const kept = fieldsOf(item.patch).filter((field) => !fields.includes(field));
      if (!kept.length) return [];
      if (kept.length === fieldsOf(item.patch).length) return [item];
      const trimmed = { ...item.patch };
      for (const field of fields) delete trimmed[field];
      return [{ ...item, patch: trimmed }];
    });
    setLayers(id, [...older, layer]);
    return token;
  }

  function confirm(id: string, token: number) {
    const layers = snapshot.layers[id];
    if (!layers?.some((layer) => layer.token === token && !layer.confirmed)) return;
    setLayers(
      id,
      layers.map((layer) => (layer.token === token ? { ...layer, confirmed: true } : layer)),
    );
  }

  function rollback(id: string, token: number) {
    const layers = snapshot.layers[id];
    if (!layers?.some((layer) => layer.token === token)) return;
    setLayers(
      id,
      layers.filter((layer) => layer.token !== token),
    );
  }

  function insert(row: OverviewRequest) {
    set({ ...snapshot, inserts: { ...snapshot.inserts, [row.id]: { row, since: clock() } } });
  }

  function withdraw(id: string) {
    const inserts = { ...snapshot.inserts };
    delete inserts[id];
    set({ ...snapshot, inserts });
  }

  function track(id: string, outcome: Promise<boolean>) {
    const settledOutcome = outcome.catch(() => false);
    inflight.set(id, settledOutcome);
    saving += 1;
    void settledOutcome.then(() => {
      saving -= 1;
      if (inflight.get(id) === settledOutcome) inflight.delete(id);
    });
  }

  function settled(id: string) {
    return inflight.get(id) ?? Promise.resolve(true);
  }

  return {
    getSnapshot: () => snapshot,
    /** Whether a change hasn't reached the server yet: an action not answered, or a comment still sending. */
    saving: () =>
      saving > 0 || Object.values(snapshot.comments).some((list) => list.some((comment) => comment.id === undefined)),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    view,
  };
}

export type PendingMutationsStore = ReturnType<typeof createPendingMutationsStore>;

/**
 * The beforeunload listener that asks before the page goes while a change is saving. A reload, closing the tab or
 * leaving Lane then would cut the save off, or read the page before the save lands and show the old state (Lane
 * Staging, 2026-12-17). A move inside Lane needs no prompt: the overlay sits above every page and the action goes on.
 */
export function askBeforeLeavingWhileSaving(store: Pick<PendingMutationsStore, "saving">) {
  return (event: Pick<BeforeUnloadEvent, "preventDefault" | "returnValue">) => {
    if (!store.saving()) return;
    event.preventDefault();
    // Older Chrome and Safari show the prompt only when returnValue is set.
    event.returnValue = "";
  };
}

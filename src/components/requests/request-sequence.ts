/**
 * Plan item 2.5: Request detail's previous and next, as pure functions. The
 * list records the order it showed when a Request is opened from it; detail
 * reads its place in that order. Memory only, so a reload or a deep link has
 * no list sequence: it steps through the list's default order instead (#635).
 */

/** The list's filtered, sorted and grouped order, shown or not (every group's rows past its Show more too), and the Request opened from it. */
export type DetailSequence = {
  ids: readonly string[];
  openedId: string;
  /** The Request J or K is leaving while `openedId` loads. It keeps its place, so its "2 / 5" and a focused
   * previous or next button stay put until the new page arrives and settles the sequence. */
  leavingId?: string;
};

export type SequencePosition = { index: number; total: number; previousId: string | null; nextId: string | null };

/** A snapshot of the list's order: a later change to the list does not renumber it. */
export function captureSequence(ids: readonly string[], openedId: string): DetailSequence {
  return { ids: [...ids], openedId };
}

/**
 * Where the current Request sits in the sequence, or null when there is none
 * or the sequence belongs to another Request (an arrival from search, a
 * notification or a typed URL after leaving the chain).
 */
export function sequencePosition(
  sequence: DetailSequence | null | undefined,
  currentId: string,
): SequencePosition | null {
  if (!sequence || (sequence.openedId !== currentId && sequence.leavingId !== currentId)) return null;
  const index = sequence.ids.indexOf(currentId);
  if (index < 0) return null;
  return {
    index,
    total: sequence.ids.length,
    previousId: index > 0 ? sequence.ids[index - 1] : null,
    nextId: index < sequence.ids.length - 1 ? sequence.ids[index + 1] : null,
  };
}

/** The same sequence, now opened at `id` (J or K keeps the chain valid). `from`, the page being left, keeps its place until a page arrives. */
export function advanceSequence(sequence: DetailSequence, id: string, from?: string): DetailSequence {
  return from && from !== id
    ? { ids: sequence.ids, openedId: id, leavingId: from }
    : { ids: sequence.ids, openedId: id };
}

/** A page arrived: the one that was left no longer has a place. Returns the same object when nothing was leaving. */
export function settleSequence(sequence: DetailSequence): DetailSequence;
export function settleSequence(sequence: DetailSequence | null): DetailSequence | null;
export function settleSequence(sequence: DetailSequence | null): DetailSequence | null {
  return sequence?.leavingId === undefined ? sequence : { ids: sequence.ids, openedId: sequence.openedId };
}

/**
 * #635: the sequence the Request page steps through. The list's own, when the Request was opened from it (or J or K
 * kept the chain); otherwise the list's default order, once it has streamed in (`defaultOrder` null until then).
 * Null when neither holds the Request.
 */
export function pageSequence(
  session: DetailSequence | null,
  defaultOrder: readonly string[] | null,
  currentId: string,
): DetailSequence | null {
  if (sequencePosition(session, currentId)) return session;
  return defaultOrder?.includes(currentId) ? captureSequence(defaultOrder, currentId) : null;
}

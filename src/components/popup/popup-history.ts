/** What a phone panel's history entry needs from the browser; the tests pass a stand-in tab. */
export type PopupEntryEnvironment = {
  history: {
    readonly state: unknown;
    pushState(state: unknown, unused: string): void;
    replaceState(state: unknown, unused: string): void;
    back(): void;
  };
  onPopState(listener: () => void): () => void;
  /** The browser starts leaving the page on its own: a reload, the address bar, a bookmark (beforeunload). */
  onLeave(listener: () => void): () => void;
  defer(task: () => void): void;
  /** When the last move to another page started (src/lib/navigation-intent.ts), on the `now` clock. */
  navigationStartedAt(): number;
  now(): number;
  /** The tab's current address. */
  address(): string;
};

/**
 * #263: while a phone panel is open the page gains one history entry, so the phone's Back closes the panel instead of
 * leaving the page; closing it any other way takes that entry back off. `hold` runs as the panel opens and returns
 * its release, for the close.
 */
type Entry = { page: unknown; pushedAt: string | null; openedAfter: number; waiting: { kept: boolean } | null };
// Per panel, by its mark (React's useId: the same for a panel remounted in the same place), so a remount finds the
// entry the panel it replaces left.
const entries = new Map<string, Entry>();

export function createPopupEntry(
  marker: string,
  { history, onPopState, onLeave, defer, navigationStartedAt, now, address }: PopupEntryEnvironment,
) {
  const ours = () => (history.state as { lanePopup?: string } | null)?.lanePopup === marker;
  const entry = entries.get(marker) ?? { page: null, pushedAt: null, openedAfter: -Infinity, waiting: null };
  entries.set(marker, entry);
  // The entry is still on top: it carries the mark, or (Next.js rewrites the state of the entry a navigation commits
  // to, dropping the mark) the tab is still at the address the entry was pushed at.
  const onTop = () => ours() || address() === entry.pushedAt;
  // A move to another page started while the panel was open, a moment ago. One that came before it opened is not
  // this close's: the sidebar's All Requests, then a Pick up confirmed on a phone panel and cancelled within a second,
  // left the panel's entry behind as a second copy of the list, and Back stayed on the list once.
  const movingAway = () => navigationStartedAt() > entry.openedAfter && now() - navigationStartedAt() < 1000;

  return function hold(onBack: () => void) {
    // A release still waiting to step back: a hold that comes first (React's Strict Mode runs effects twice; a
    // remount) keeps the entry instead. A second entry left Back doing nothing once, and the late step back closed
    // the open panel ("Is it live?" on a phone).
    if (entry.waiting) {
      entry.waiting.kept = true;
      entry.waiting = null;
    } else {
      entry.page = history.state;
      entry.pushedAt = address();
      entry.openedAfter = navigationStartedAt();
      history.pushState({ lanePopup: marker }, "");
    }
    const stop = onPopState(() => {
      if (ours()) return;
      // Back was pressed: hold the place again until the popup really closes (it may ask first), then close it.
      history.pushState({ lanePopup: marker }, "");
      onBack();
    });
    return () => {
      stop();
      // A close that also moves to another page (Delete Request, a link) must not step back: that would undo the
      // move before Next.js records it. The entry becomes the page's own again, so Back from the new page returns
      // here as it would without the panel. Otherwise an entry still on top goes.
      if (movingAway()) {
        if (onTop()) history.replaceState(entry.page, "");
        return;
      }
      const release = { kept: false };
      entry.waiting = release;
      // A step back once the browser has started leaving (a reload straight after "Not yet" on "Is it live?") cancels
      // that navigation; the page that loads next is at this address anyway, so the entry stays.
      let leaving = false;
      const stopLeaving = onLeave(() => {
        leaving = true;
      });
      defer(() => {
        stopLeaving();
        if (entry.waiting === release) entry.waiting = null;
        if (!release.kept && !leaving && onTop() && !movingAway()) history.back();
      });
    };
  };
}

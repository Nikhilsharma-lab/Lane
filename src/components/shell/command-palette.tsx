"use client";

import { useEffect, useEffectEvent, useId, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { Dialog, DialogContent } from "@/components/arc/dialog/dialog";
import { useToastStack } from "@/components/arc/toast-stack/toast-stack";
import { SearchField } from "@/components/arc/search-field/search-field";
import { useListAnnouncer } from "@/components/requests/list-announcer";
import { useCurrentRequest } from "@/components/requests/list-view-state";
import { useUndoableMarkDone } from "@/components/requests/mark-done-undo";
import { useRequestMoves } from "@/components/requests/request-moves";
import { showSettingsSection, showsSettingsInPlace } from "@/components/settings/settings-catalog";
import { isShown } from "@/lib/keyboard-guards";
import { useRequestNavigation } from "@/components/requests/request-navigation";
import { useIntentPrefetch } from "@/components/requests/use-intent-prefetch";
import {
  filterPaletteEntries,
  paletteEntries,
  priorityEntries,
  type PaletteEntry,
  type PaletteRole,
  type PriorityEntry,
} from "./command-palette-entries";
import { handsOffToPopup, openableEntries, runPaletteAction, type PaletteActionDeps } from "./command-palette-actions";
import { PaletteOption } from "./command-palette-option";
import { paletteListKey, type PaletteStep } from "./command-palette-keys";
import { createPaletteFocus } from "./command-palette-focus";
import { canOpenShellSurface, openShellSurface } from "./shell-openers";
import styles from "./command-palette.module.css";

export type CommandPaletteWorkspace = {
  orgId: string;
  /** The workspace role. */
  role: PaletteRole;
  /** Who a Pick up from Request detail names as Assignee. */
  viewer: { id: string; name: string };
  projects: readonly { id: string; name: string }[];
};

export type CommandPaletteProps = CommandPaletteWorkspace & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** What had focus when ⌘K was pressed. */
  returnFocusRef: RefObject<HTMLElement | null>;
  /** The page under it. #268 (A11): a page that lands while it is open gets focus back to the field. */
  pathname: string;
  /** #268 (A12): what was typed between ⌘K and the field taking focus, taken once. */
  takeTypeahead: () => string;
  /** An entry is opening another popup: the palette goes at once, with no fade (handsOffToPopup). */
  onHandOff: () => void;
};

/**
 * Issue #106 (spec #101): the ⌘K command palette, loaded on demand by
 * command-palette-lazy.tsx. Arc's DialogContent holds Arc's SearchField as
 * an APG combobox: the field keeps focus, aria-activedescendant names the
 * active option, options are grouped, and the result count is polite.
 *
 * Under reduced motion Arc's Dialog still fades its layers; the palette's CSS
 * holds both at full opacity there and hides them once closed, so it opens
 * and closes with no animation.
 */
export function CommandPalette({
  open,
  onOpenChange,
  returnFocusRef,
  pathname,
  takeTypeahead,
  onHandOff,
  ...workspace
}: CommandPaletteProps) {
  const [step, setStep] = useState<PaletteStep>("entries");
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const [focus] = useState(() => createPaletteFocus(returnFocusRef, isShown));
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) {
      setStep("entries");
      setQuery("");
      setActive(0);
    }
  }
  // #268 (A11): the page that was on its way when ⌘K was pressed has landed. Its own arrival may have moved focus,
  // so the field takes it back once that page has settled, with the caret after what was typed.
  const landed = useEffectEvent(() => {
    const field = input.current;
    if (!open || !field) return;
    if (document.activeElement !== field) field.focus({ preventScroll: true });
    field.setSelectionRange(field.value.length, field.value.length);
  });
  useEffect(() => {
    const frame = requestAnimationFrame(landed);
    return () => cancelAnimationFrame(frame);
  }, [pathname]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={step === "priority" ? "Change priority" : "Command palette"}
        aria-describedby={undefined}
        className={styles.dialog}
        overlayClassName={styles.overlay}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          focus.opened(input.current);
          const typed = takeTypeahead();
          if (!typed) return;
          // Into the field at once as well as into state: a key typed before React next renders adds to it, not to "".
          if (input.current) input.current.value = typed;
          setQuery(typed);
          setActive(0);
        }}
        onEscapeKeyDown={(event) => {
          if (step === "priority") {
            event.preventDefault();
            setStep("entries");
            setQuery("");
            setActive(0);
          }
        }}
        onCloseAutoFocus={(event) => {
          const active = document.activeElement;
          const moved =
            active instanceof HTMLElement &&
            active !== document.body &&
            !(event.currentTarget as Node).contains(active);
          if (focus.closed(moved)) event.preventDefault();
        }}
      >
        {/* The entry acts in the same tick as its Enter, so the move's own acknowledgement shows on the next frame. */}
        <PaletteBody
          {...workspace}
          onHandOff={onHandOff}
          pathname={pathname}
          input={input}
          step={step}
          query={query}
          active={active}
          onStep={setStep}
          onQuery={setQuery}
          onActive={setActive}
          onRun={() => focus.run(() => onOpenChange(false))}
        />
      </DialogContent>
    </Dialog>
  );
}

/** The page an entry opens, when it leaves this one: the Inbox, Impact, or a Settings section from outside Settings. */
function pageOf(action: PaletteEntry["action"], pathname: string): string | null {
  if (action.kind === "go") return action.href === pathname ? null : action.href;
  if (action.kind === "settings") return showsSettingsInPlace(action.href, pathname) ? null : action.href;
  return null;
}

type BodyProps = CommandPaletteWorkspace & {
  pathname: string;
  onHandOff: () => void;
  input: RefObject<HTMLInputElement | null>;
  step: PaletteStep;
  query: string;
  active: number;
  onStep: (step: PaletteStep) => void;
  onQuery: (query: string) => void;
  onActive: (index: number) => void;
  /** Closes the palette and returns the element focus went back to. */
  onRun: () => HTMLElement | null;
};

/** Mounted only while the palette shows, so the current Request and the Undo pointer are read only then. */
function PaletteBody({
  orgId,
  role,
  viewer,
  projects,
  pathname,
  onHandOff,
  input,
  step,
  query,
  active,
  onStep,
  onQuery,
  onActive,
  onRun,
}: BodyProps) {
  const uid = useId();
  const navigation = useRequestNavigation();
  const list = useRef<HTMLDivElement>(null);
  const current = useCurrentRequest();
  const undo = useUndoableMarkDone();
  const announce = useListAnnouncer();
  const moves = useRequestMoves({ orgId, announce });
  const { toast } = useToastStack();
  // useCurrentRequest keeps one object until the Request or its pending changes change.
  const request = current;
  const undoId = undo?.requestId;
  const entries = useMemo(
    () =>
      openableEntries(
        paletteEntries({ role, request, undo: undoId ? { requestId: undoId } : null, projects }),
        canOpenShellSurface,
      ),
    [role, request, undoId, projects],
  );
  // The priority step needs the Request it opened for; if that goes away, the palette is back on its first step.
  const priority = step === "priority" && request ? priorityEntries(request) : null;
  const { entries: shown, empty } = filterPaletteEntries<PaletteEntry | PriorityEntry>(priority ?? entries, query);
  const activeIndex = Math.max(0, Math.min(active, shown.length - 1));
  const activeEntry = shown[activeIndex];
  const optionId = (entry: PaletteEntry) => `${uid}-option-${entry.id}`;

  // #268 (feel idea 11): an entry that opens another page starts loading it once the person highlights it, by
  // pointer or keys (or by typing to it), after the rows' short pause, so moving fast through entries starts at
  // most one load. The palette has no Request entries of its own; its pages are the Inbox, Impact and Settings.
  const [intent, setIntent] = useState(false);
  const pageHref = activeEntry ? pageOf(activeEntry.action, pathname) : null;
  const prefetch = useIntentPrefetch(pageHref ?? "/");
  useEffect(() => {
    if (!intent || !pageHref) return;
    prefetch.schedule();
    return prefetch.cancel;
  }, [intent, pageHref, prefetch]);
  const highlight = (index: number) => {
    setIntent(true);
    onActive(index);
  };

  // Scroll only the list, so the field never leaves view. Moving down keeps the highlight above the list's bottom fade.
  useEffect(() => {
    const node = list.current,
      item = node?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
    if (!node || !item) return;
    const fade = parseFloat(getComputedStyle(node).getPropertyValue("--palette-fade")) || 0;
    if (item.offsetTop < node.scrollTop) node.scrollTop = item.offsetTop;
    else if (item.offsetTop + item.offsetHeight > node.scrollTop + node.clientHeight - fade)
      node.scrollTop = item.offsetTop + item.offsetHeight - node.clientHeight + fade;
  }, [activeIndex]);

  function back() {
    onStep("entries");
    onQuery("");
    onActive(
      Math.max(
        0,
        entries.findIndex((entry) => entry.action.kind === "priority"),
      ),
    );
  }

  function choose(entry: PaletteEntry) {
    if (entry.action.kind === "priority") {
      if (!request) return;
      onStep("priority");
      onQuery("");
      onActive(
        Math.max(
          0,
          priorityEntries(request).findIndex((option) => option.current),
        ),
      );
      return;
    }
    const action = entry.action;
    if (handsOffToPopup(action)) onHandOff();
    const returnTo = onRun();
    const deps: PaletteActionDeps = {
      request: current,
      viewer,
      undo,
      moves,
      open: (surface) => {
        openShellSurface(surface, { returnFocus: returnTo });
      },
      view: (filter) => navigation.filterList({ status: filter }),
      project: (projectId) => navigation.selectList({ project: projectId }),
      settings: (section, href) => {
        if (!showsSettingsInPlace(href, window.location.pathname)) {
          navigation.open(href);
          return;
        }
        // Already on Settings: the section changes in place, as from the frame's own sidebar.
        navigation.invalidate();
        showSettingsSection(section);
        requestAnimationFrame(() => document.getElementById(`settings-${section}`)?.focus({ preventScroll: true }));
      },
      go: (href) => navigation.open(href),
      link: (id) => new URL(`/requests/${id}`, window.location.origin).href,
      // One message that updates in place, so copying twice doesn't stack two.
      copied: (title) => {
        toast({ id: "palette-copied", type: "success", title });
      },
    };
    runPaletteAction(action, deps);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    const command = paletteListKey(event.nativeEvent, {
      count: shown.length,
      active: activeIndex,
      query,
      step: priority ? "priority" : "entries",
    });
    if (!command) return;
    event.preventDefault();
    if (command.type === "active") highlight(command.index);
    else if (command.type === "back") back();
    else if (activeEntry) choose(activeEntry);
  }

  const listId = `${uid}-list`;
  const typed = query.trim();
  const groups = shown.reduce<{ name: string; items: { entry: PaletteEntry | PriorityEntry; index: number }[] }[]>(
    (all, entry, index) => {
      const name = priority ? "Priority" : entry.group;
      const last = all.at(-1);
      if (last?.name === name) last.items.push({ entry, index });
      else all.push({ name, items: [{ entry, index }] });
      return all;
    },
    [],
  );

  return (
    <div className={styles.palette}>
      <SearchField
        ref={input}
        label={priority ? "Find a priority" : "Find an action or place"}
        hideLabel
        placeholder={priority ? "Find a priority" : "Find an action or place"}
        value={query}
        onValueChange={(value) => {
          onQuery(value);
          highlight(0);
        }}
        onKeyDown={onKeyDown}
        role="combobox"
        aria-expanded="true"
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={activeEntry ? optionId(activeEntry) : undefined}
        autoComplete="off"
        spellCheck={false}
      />
      <div
        ref={list}
        id={listId}
        role="listbox"
        aria-label={priority ? "Priorities" : "Actions and places"}
        className={styles.list}
        hidden={empty}
      >
        {groups.map((group) => (
          <div key={group.name} role="group" aria-labelledby={`${uid}-group-${group.name}`} className={styles.group}>
            <div role="presentation" id={`${uid}-group-${group.name}`} className={styles.heading}>
              {group.name}
            </div>
            {group.items.map(({ entry, index }) => (
              <PaletteOption
                key={entry.id}
                entry={entry}
                id={optionId(entry)}
                index={index}
                selected={index === activeIndex}
                onActive={highlight}
                onChoose={choose}
              />
            ))}
          </div>
        ))}
      </div>
      {/* Mounted empty, so the first count is heard. The empty state is this same message, shown. */}
      <p role="status" className={empty ? styles.empty : styles.srOnly}>
        {empty ? "No matches" : typed ? `${shown.length} ${shown.length === 1 ? "result" : "results"}` : ""}
      </p>
    </div>
  );
}

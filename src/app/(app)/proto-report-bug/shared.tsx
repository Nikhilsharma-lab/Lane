"use client";
// PROTOTYPE (#599), throwaway. Pieces every version uses: where the card and bar mount in the real frame, the facts a
// report carries, and a stand-in Send. Not the final UI.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Bug } from "lucide-react";
import styles from "./proto.module.css";

export type Reporter = { name: string; email: string; workspace: string; role: string };
export type ProtoProps = { reporter: Reporter; build: string };

/** Lane's frame has no foot slot or top slot, so the prototype adds its own nodes to the real sidebar and shell and
 * renders into them through portals. The sidebar remounts between desktop and the phone drawer, so the slot follows. */
export function useSlot(kind: "sidebar-foot" | "frame-top" | "main-top") {
  const [node, setNode] = useState<HTMLElement | null>(null);
  useEffect(() => {
    let slot: HTMLElement | null = null;
    const place = () => {
      const parent =
        kind === "sidebar-foot"
          ? document.querySelector<HTMLElement>('nav[aria-label="Primary navigation"]')
          : kind === "frame-top"
            ? document.querySelector<HTMLElement>("[data-workspace-shell]")
            : document.getElementById("lane-main");
      if (!parent) return;
      if (slot && slot.parentElement === parent) return;
      slot?.remove();
      slot = document.createElement("div");
      slot.dataset.protoSlot = kind;
      slot.className = styles[kind];
      if (kind === "sidebar-foot") parent.append(slot);
      else parent.prepend(slot);
      setNode(slot);
    };
    place();
    const watch = new MutationObserver(place);
    watch.observe(document.body, { childList: true, subtree: true });
    return () => {
      watch.disconnect();
      slot?.remove();
    };
  }, [kind]);
  return node;
}

/** A flag kept in this browser, so a folded card or a dismissed bar stays that way across reloads. */
export function useStored(key: string): [boolean, (value: boolean) => void] {
  const value = useSyncExternalStore(
    (change) => {
      window.addEventListener("storage", change);
      window.addEventListener("proto-599-store", change);
      return () => {
        window.removeEventListener("storage", change);
        window.removeEventListener("proto-599-store", change);
      };
    },
    () => localStorage.getItem(`proto-599:${key}`) === "1",
    () => false,
  );
  const set = (next: boolean) => {
    if (next) localStorage.setItem(`proto-599:${key}`, "1");
    else localStorage.removeItem(`proto-599:${key}`);
    window.dispatchEvent(new Event("proto-599-store"));
  };
  return [value, set];
}

export function resetStored() {
  for (const key of Object.keys(localStorage)) if (key.startsWith("proto-599:")) localStorage.removeItem(key);
  window.dispatchEvent(new Event("proto-599-store"));
}

function browserName() {
  const agent = navigator.userAgent;
  const name =
    agent.match(/Edg\/(\d+)/)?.[1] != null
      ? `Edge ${agent.match(/Edg\/(\d+)/)![1]}`
      : agent.match(/Firefox\/(\d+)/)
        ? `Firefox ${agent.match(/Firefox\/(\d+)/)![1]}`
        : agent.match(/Chrome\/(\d+)/)
          ? `Chrome ${agent.match(/Chrome\/(\d+)/)![1]}`
          : agent.match(/Version\/(\d+).*Safari/)
            ? `Safari ${agent.match(/Version\/(\d+)/)![1]}`
            : "Unknown browser";
  const os = /iPhone|iPad/.test(agent)
    ? "iOS"
    : /Android/.test(agent)
      ? "Android"
      : /Mac OS X/.test(agent)
        ? "macOS"
        : /Windows/.test(agent)
          ? "Windows"
          : "Linux";
  return `${name} on ${os}, ${window.innerWidth}×${window.innerHeight}`;
}

export function reportFacts({ reporter, build }: ProtoProps) {
  return [
    { label: "Page", value: `${location.pathname}${location.search}` },
    { label: "Workspace", value: reporter.workspace },
    { label: "Name", value: reporter.name },
    { label: "Email", value: reporter.email },
    { label: "Browser", value: browserName() },
    { label: "Lane build", value: build },
  ];
}

/** The facts as a definition list, read once when the popup opens. */
export function Facts(props: ProtoProps & { className?: string }) {
  const [facts] = useState(() => reportFacts(props));
  return (
    <dl className={[styles.facts, props.className].filter(Boolean).join(" ")}>
      {facts.map((fact) => (
        <div key={fact.label} className={styles.fact}>
          <dt>{fact.label}</dt>
          <dd title={fact.value}>{fact.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export type SendState = "idle" | "sending" | "sent" | "failed";

/** Stands in for the Server Action: 900 ms, then sent. A note with "fail" in it fails, keeping the draft. */
export function useStandInSend() {
  const [state, setState] = useState<SendState>("idle");
  const send = async (note: string) => {
    setState("sending");
    await new Promise((resolve) => setTimeout(resolve, 900));
    const failed = /fail/i.test(note);
    setState(failed ? "failed" : "sent");
    return !failed;
  };
  return { state, send, reset: () => setState("idle") };
}

export const SENT_TITLE = "Report sent";
export const SENT_BODY = "Thanks. It goes straight to the Lane team, and nobody in your workspace sees it.";
export const FAILED =
  "Couldn’t send your report. Check your connection and try again; your note and images are still here.";
export const NOTE_LABEL = "What went wrong?";
export const NOTE_HINT = "What you did, what you expected, and what happened instead.";
export const IMAGE_LIMIT = { count: 5, bytes: 10 * 1024 * 1024 };

/** The small sidebar row the card folds into. It never hides during beta. */
export function BugRow({ onOpen, badge }: { onOpen: () => void; badge?: string }) {
  return (
    <button type="button" className={styles.row} onClick={onOpen} aria-haspopup="dialog">
      <Bug strokeWidth={1.75} aria-hidden="true" />
      <span>Report a bug</span>
      {badge && <span className={styles.rowBadge}>{badge}</span>}
    </button>
  );
}

/** "⌘↵" on a Mac, "Ctrl+Enter" elsewhere. */
export function useSendKeys() {
  const mac = useSyncExternalStore(
    () => () => {},
    () => /Mac|iPhone|iPad/.test(navigator.platform),
    () => true,
  );
  return mac ? "⌘↵ to send" : "Ctrl+Enter to send";
}

/** The popup opens without a Radix trigger, so it hands focus back to whatever opened it. */
export function useReturnFocus() {
  const opener = useRef<HTMLElement | null>(null);
  return {
    remember: () => {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    },
    onCloseAutoFocus: (event: Event) => {
      const target = opener.current?.isConnected
        ? opener.current
        : document.querySelector<HTMLElement>('[data-proto-slot="sidebar-foot"] button');
      if (!target) return;
      event.preventDefault();
      target.focus({ preventScroll: true });
    },
  };
}

/** Cmd/Ctrl+Enter sends from the note. */
export function sendOnShortcut(send: () => void) {
  return (event: React.KeyboardEvent) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      send();
    }
  };
}

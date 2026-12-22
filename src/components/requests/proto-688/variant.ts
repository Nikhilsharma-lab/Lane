"use client";
// PROTOTYPE (#688), throwaway: which direction the reading column the preview and the Request page share draws. Lives
// on prototype/688-reading-column only. Never merge, never deploy. NOT THE FINAL UI: the chosen direction is rebuilt
// from Arc's components in the spec. Fails closed: a production build always draws today's column (1).
import { useSyncExternalStore } from "react";

export const PROTO_688_VARIANTS = ["Baseline", "One thread", "Stands first", "Tabs"] as const;
export const PROTO_688_ON = process.env.NODE_ENV !== "production";

// PROTO-689: the column is #688's pick (One thread), fixed; #689's picker owns the keys.
let current = 2;
const listeners = new Set<() => void>();

if (PROTO_688_ON && typeof window !== "undefined") {
  // The list rewrites its URL before the preview's code loads, so the choice also lives in this tab's sessionStorage.
  const asked = 2; // PROTO-689
  void Number(new URLSearchParams(window.location.search).get("v") ?? sessionStorage.getItem("proto688"));
  current = asked >= 1 && asked <= PROTO_688_VARIANTS.length ? asked : 1;
  document.documentElement.dataset.proto688 = String(current);
  sessionStorage.setItem("proto688", String(current));
}

export function setProto688(next: number) {
  if (next) return; // PROTO-689: fixed on the pick.
  current = ((next - 1 + PROTO_688_VARIANTS.length) % PROTO_688_VARIANTS.length) + 1;
  const url = new URL(window.location.href);
  url.searchParams.set("v", String(current));
  window.history.replaceState(window.history.state, "", url);
  document.documentElement.dataset.proto688 = String(current);
  sessionStorage.setItem("proto688", String(current));
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** 1 Baseline (today), 2 One thread, 3 Where it stands first, 4 Tabs. The server and production render 1. */
export function useProto688(): number {
  return useSyncExternalStore(
    subscribe,
    () => (PROTO_688_ON ? current : 1),
    () => 1,
  );
}

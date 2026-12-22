"use client";
// PROTOTYPE (#689), throwaway: which direction the side panel draws: its properties, its follow-ups and the Requester's other Requests. Lives
// on prototype/689-side-panel only. Never merge, never deploy. NOT THE FINAL UI: the chosen direction is rebuilt
// from Arc's components in the spec. Fails closed: a production build always draws today's panel (1).
import { useSyncExternalStore } from "react";

export const PROTO_689_VARIANTS = ["Baseline", "Facts", "Properties", "Two subjects"] as const;
export const PROTO_689_ON = process.env.NODE_ENV !== "production";

let current = 1;
const listeners = new Set<() => void>();

if (PROTO_689_ON && typeof window !== "undefined") {
  // The list rewrites its URL before the preview's code loads, so the choice also lives in this tab's sessionStorage.
  const asked = Number(new URLSearchParams(window.location.search).get("v") ?? sessionStorage.getItem("proto689"));
  current = asked >= 1 && asked <= PROTO_689_VARIANTS.length ? asked : 1;
  document.documentElement.dataset.proto689 = String(current);
  sessionStorage.setItem("proto689", String(current));
}

export function setProto689(next: number) {
  current = ((next - 1 + PROTO_689_VARIANTS.length) % PROTO_689_VARIANTS.length) + 1;
  const url = new URL(window.location.href);
  url.searchParams.set("v", String(current));
  window.history.replaceState(window.history.state, "", url);
  document.documentElement.dataset.proto689 = String(current);
  sessionStorage.setItem("proto689", String(current));
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** 1 Baseline (today), 2 Facts, 3 Properties, 4 Two subjects. The server and production render 1. */
export function useProto689(): number {
  return useSyncExternalStore(
    subscribe,
    () => (PROTO_689_ON ? current : 1),
    () => 1,
  );
}

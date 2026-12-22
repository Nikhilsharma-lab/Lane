"use client";
// PROTOTYPE (#687), throwaway: which direction the action bar the preview and the Request page share draws. Lives on prototype/687-action-bar only.
// Never merge, never deploy. NOT THE FINAL UI: the chosen direction is rebuilt from Arc's components in the spec.
// Fails closed: a production build always draws today's bar (1), whatever the URL says.
import { useSyncExternalStore } from "react";

export const PROTO_687_VARIANTS = ["Baseline", "Only what you can do", "Middle · flagged", "Middle · fix it"] as const;
export const PROTO_687_ON = process.env.NODE_ENV !== "production";

let current = 1;
const listeners = new Set<() => void>();

if (PROTO_687_ON && typeof window !== "undefined") {
  // The list rewrites its URL before the preview's code loads, so the choice also lives in this tab's sessionStorage.
  const asked = Number(new URLSearchParams(window.location.search).get("v") ?? sessionStorage.getItem("proto687"));
  current = asked >= 1 && asked <= PROTO_687_VARIANTS.length ? asked : 1;
  document.documentElement.dataset.proto687 = String(current);
  sessionStorage.setItem("proto687", String(current));
}

export function setProto687(next: number) {
  current = ((next - 1 + PROTO_687_VARIANTS.length) % PROTO_687_VARIANTS.length) + 1;
  const url = new URL(window.location.href);
  url.searchParams.set("v", String(current));
  window.history.replaceState(window.history.state, "", url);
  document.documentElement.dataset.proto687 = String(current);
  sessionStorage.setItem("proto687", String(current));
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** 1 Baseline (today's bar), 2 Only what you can do, 3 Middle · flagged, 4 Middle · fix it. The server and production render 1. */
export function useProto687(): number {
  return useSyncExternalStore(
    subscribe,
    () => (PROTO_687_ON ? current : 1),
    () => 1,
  );
}

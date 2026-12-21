"use client";
// PROTOTYPE (#686), throwaway: which direction the Requests list draws. Lives on prototype/686-requests-list only.
// Never merge, never deploy. NOT THE FINAL UI: the chosen direction is rebuilt from Arc's components in the spec.
// Fails closed: a production build always draws today's list (0), whatever the URL says.
import { useSyncExternalStore } from "react";

export const PROTO_686_VARIANTS = ["Baseline", "Title first", "Inbox", "Ledger"] as const;
export const PROTO_686_ON = process.env.NODE_ENV !== "production";

let current = 1;
const listeners = new Set<() => void>();

if (PROTO_686_ON && typeof window !== "undefined") {
  const asked = Number(new URLSearchParams(window.location.search).get("v"));
  current = asked >= 1 && asked <= PROTO_686_VARIANTS.length ? asked : 1;
}

export function setProto686(next: number) {
  current = ((next - 1 + PROTO_686_VARIANTS.length) % PROTO_686_VARIANTS.length) + 1;
  const url = new URL(window.location.href);
  url.searchParams.set("v", String(current));
  window.history.replaceState(window.history.state, "", url);
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** 1 Baseline (today's list), 2 Title first, 3 Inbox, 4 Ledger. The server and production render 1. */
export function useProto686(): number {
  return useSyncExternalStore(
    subscribe,
    () => (PROTO_686_ON ? current : 1),
    () => 1,
  );
}

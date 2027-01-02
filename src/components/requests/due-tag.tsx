"use client";

import { useEffect, useState } from "react";

// #133's due tag (a warning Badge) left its last place, the side panel's Status row, with spec #715 (#720): the list
// row says when a result is due in its own words, and the meta line counts down (#719).

const msToNextUtcDay = (now: Date) =>
  Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1) - now.getTime();

/** Now, for due words: the same instant through a render, moved on at each UTC midnight so words left open turn over with the day. */
export function useDueNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setTimeout(() => setNow(new Date()), msToNextUtcDay(now) + 1000);
    return () => window.clearTimeout(timer);
  }, [now]);
  return now;
}

"use client";
// PROTOTYPE (#492), throwaway: an in-memory Metrics library in the shape the Request form reads (MetricLibrary).
// Adding waits 400 ms like a save would, then joins the list in name order. Nothing reaches the database.

import { useMemo, useState } from "react";
import type { MetricChoice, MetricUnit } from "@/lib/metric-definition-rules";
import type { MetricLibrary } from "@/components/requests/use-metric-library";

const ROWS: [string, MetricUnit, string | null][] = [
  ["Activation rate", "percent", "New workspaces that file a first Request within 7 days, out of all new workspaces."],
  [
    "Accessibility audit pass rate",
    "percent",
    "Checks passed in the quarterly accessibility audit, out of all checks.",
  ],
  ["App store reviews (1 or 2 stars)", "count", "One- and two-star reviews in the App Store and Google Play."],
  ["Bounce rate on the pricing page", "percent", "Visits to /pricing that leave without another page view."],
  ["Bugs reported by customers", "count", "Tickets tagged bug in the support inbox."],
  ["Cart abandonment", "percent", "Carts with an item that never reach payment, out of all carts with an item."],
  ["Checkout conversion", "percent", "Orders paid, out of sessions that opened the checkout."],
  ["Click-through rate on the home banner", "percent", "Banner clicks, out of home page views."],
  ["Comments per Request", "count", null],
  ["Crash-free sessions", "percent", "Sessions with no crash, out of all sessions, from the crash reporter."],
  ["Customer satisfaction (CSAT)", "percent", "Answers of 4 or 5 to “How satisfied are you?”, out of all answers."],
  ["Daily active users", "count", "People who open the app on a given day."],
  ["Email open rate", "percent", "Emails opened, out of emails delivered."],
  ["Error rate on checkout", "percent", "Checkout attempts that show an error, out of all attempts."],
  ["Exports created", "count", "CSV and PDF exports started."],
  [
    "Feature adoption: Saved views",
    "percent",
    "Weekly active people who open a saved view, out of weekly active people.",
  ],
  ["Form completion rate", "percent", "Forms sent, out of forms started."],
  ["Help-centre deflection rate", "percent", "Help-centre visits that end without a ticket, out of all visits."],
  ["Invitation acceptance rate", "percent", "Invitations accepted within 14 days, out of invitations sent."],
  ["Invitations sent", "count", null],
  ["Monthly churn", "percent", "Paying workspaces that cancel in the month, out of paying workspaces on the 1st."],
  ["Onboarding completion", "percent", "New accounts that finish onboarding, out of new accounts."],
  ["Orders per day", "count", null],
  ["Page load time (p75)", "seconds", "The 75th percentile of Largest Contentful Paint, from real visits."],
  ["Payment failure rate", "percent", "Payments declined or failed, out of payment attempts."],
  ["Projects created", "count", null],
  ["Refund rate", "percent", "Orders refunded, out of orders paid."],
  ["Search response time", "seconds", "Median time from typing to the first result."],
  ["Search success rate", "percent", "Searches followed by opening a result, out of all searches."],
  ["Session length", "minutes", "Median time from opening the app to the last action."],
  ["Sign-up rate", "percent", "Accounts created, out of visits to the sign-up page."],
  ["Sign-ups per week", "count", null],
  ["Support tickets (all)", "count", "Tickets opened in the support inbox."],
  ["Support tickets about billing", "count", "Tickets tagged billing in the support inbox."],
  [
    "Task success rate (usability test)",
    "percent",
    "Participants who finish the task unaided, out of all participants.",
  ],
  ["Time spent in the editor", "minutes", "Median minutes per session with the editor open."],
  ["Time to complete checkout", "seconds", "Median time from opening the checkout to paying."],
  ["Time to complete onboarding", "minutes", "Median time from creating an account to finishing onboarding."],
  ["Time to first byte", "seconds", null],
  ["Time to first value", "minutes", "Median time from sign-up to the first Request filed."],
  ["Time to resolve a support ticket", "minutes", "Median time from a ticket opening to its closing."],
  ["Trial-to-paid conversion", "percent", "Trials that become paying workspaces, out of trials that ended."],
  ["Upgrade rate from the Free plan", "percent", "Free workspaces that start paying in the month."],
  ["Week-1 retention", "percent", "New accounts active again 7 days after sign-up, out of new accounts."],
  ["Week-4 retention", "percent", "New accounts active again 28 days after sign-up, out of new accounts."],
  ["Weekly active users", "count", "People who open the app at least once in a week."],
];

const choice = ([name, unit, howCounted]: (typeof ROWS)[number], index: number): MetricChoice => ({
  id: `m${index}`,
  name,
  unit,
  link: null,
  howCounted,
  archived: false,
});

export const LIBRARY_SIZES = { long: "46 metrics", short: "6 metrics", empty: "Empty library" } as const;
export type LibrarySize = keyof typeof LIBRARY_SIZES;

const SHORT = [
  "Checkout conversion",
  "Sign-up rate",
  "Support tickets (all)",
  "Customer satisfaction (CSAT)",
  "Error rate on checkout",
  "Time to complete checkout",
];

function seed(size: LibrarySize): MetricChoice[] {
  const all = ROWS.map(choice).sort((a, b) => a.name.localeCompare(b.name));
  return size === "long" ? all : size === "short" ? all.filter((metric) => SHORT.includes(metric.name)) : [];
}

const plain = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();

/** The library for this prototype. `canAdd` false is a Viewer or Guest: nothing can be added from the form. */
export function useProtoLibrary(size: LibrarySize, canAdd: boolean): MetricLibrary {
  const [added, setAdded] = useState<MetricChoice[]>([]);
  return useMemo(() => {
    const metrics = [...seed(size), ...added].sort((a, b) => a.name.localeCompare(b.name));
    return {
      status: "ready",
      metrics,
      saved: [],
      canOpenLibrary: true,
      canAddMetrics: canAdd,
      error: null,
      reload: () => {},
      add: async ({ name, unit, howCounted }) => {
        await new Promise((resolve) => setTimeout(resolve, 400));
        const existing = metrics.find((metric) => plain(metric.name) === plain(name));
        if (existing) return { ok: true as const, metric: existing, existing: true };
        const metric: MetricChoice = {
          id: `new-${Date.now()}`,
          name: name.trim(),
          unit: unit as MetricUnit,
          link: null,
          howCounted: howCounted ?? null,
          archived: false,
        };
        setAdded((list) => [...list, metric]);
        return { ok: true as const, metric, existing: false };
      },
    } satisfies MetricLibrary;
  }, [size, canAdd, added]);
}

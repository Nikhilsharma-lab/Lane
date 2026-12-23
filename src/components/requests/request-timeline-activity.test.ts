import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AppProviders } from "@/test/app-providers";
import type { RequestDetail } from "./detail-view";
import type { Views } from "./request-timeline";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/requests/request-1",
}));

import { RequestActivity } from "./request-timeline-activity";

// #697 (R4): Activity's day headings and times read as Lane's other dates do: the day before the month, 24-hour.
const request = { id: "request-1", createdAt: new Date("2026-10-20T10:00:00Z"), creatorName: "Robin" } as RequestDetail;
const views = {
  release: { names: {}, pickedUpAt: "2026-10-21T19:09:00Z", doneAt: null, history: [] },
  outcome: { names: {}, closure: null },
} as unknown as Views;

const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

const shown = (views: Views) =>
  renderToStaticMarkup(createElement(AppProviders, null, createElement(RequestActivity, { request, views })));

describe("the Request page's Activity", () => {
  it("writes a day as “Wednesday 21 October” and a time as “19:09”", () => {
    const markup = shown(views);
    expect(text(markup)).toContain("Wednesday 21 October");
    expect(text(markup)).toContain("19:09");
    expect(markup).toContain("Wednesday 21 October at 19:09");
    expect(text(markup)).not.toContain("October 21");
    expect(text(markup)).not.toMatch(/\d [AP]M\b/);
  });

  it("writes a morning time with two digits, “07:26”, as Lane's other times are", () => {
    const morning = { ...views, release: { ...views.release, pickedUpAt: "2026-10-21T07:26:00Z" } } as Views;
    const markup = shown(morning);
    expect(text(markup)).toContain(" 07:26 ");
    expect(markup).toContain("Wednesday 21 October at 07:26");
  });
});

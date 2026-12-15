import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AppProviders } from "@/test/app-providers";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
}));

import { SidebarView } from "@/components/shell/sidebar-view";
import { ReportBugProvider, type BugReportFrame } from "@/components/bug-report/report-bug";
import { AppMotionFeatures } from "@/components/motion/app-motion-features";
import { BetaBar } from "@/components/shell/beta-bar";

/**
 * #639 (spec #631, #599, #606 item 7): Lane's one beta note is Arc's Announcement bar at the top of the page pane,
 * inside <main> and beside the sidebar. Its "Report a bug" action is there only while Bug reports are on.
 */
const ON_NOTE = "Lane is in beta and free while it is. Found something broken?";
const OFF_NOTE = "Lane is in beta and free while it is.";
// createElement's types want a required `children` in the props; it is passed as the third argument instead.
const Reporting = ReportBugProvider as (props: { frame: BugReportFrame; children?: ReactNode }) => ReactNode;

const frame = (pathname: string, reporting: boolean) => {
  const view = createElement(
    SidebarView,
    {
      workspaceName: "Lane Studio",
      fullName: "Test Member",
      email: "member@example.test",
      role: "member",
      pathname,
      notifications: null,
    },
    createElement("p", null, "The page itself"),
  );
  const frameFacts = {
    orgId: "org_test",
    workspaceName: "Lane Studio",
    fullName: "Test Member",
    email: "m@x.test",
    build: "local",
  };
  const tree: ReactNode = reporting ? createElement(Reporting, { frame: frameFacts }, view) : view;
  return renderToStaticMarkup(createElement(AppProviders, null, tree));
};
const main = (html: string) => /<main\b[\s\S]*<\/main>/.exec(html)?.[0] ?? "";
const aside = (html: string) => /<aside\b[\s\S]*?<\/aside>/.exec(html)?.[0] ?? "";
const bar = (html: string) => /<section[^>]*aria-label="Beta"[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";

describe("the beta bar (#639)", () => {
  for (const pathname of ["/", "/requests/abc", "/inbox", "/settings/profile"]) {
    it(`opens ${pathname}'s page pane, before the page, and never sits in the sidebar`, () => {
      const html = frame(pathname, false);
      const pane = main(html);
      expect(bar(pane)).not.toBe("");
      expect(pane.indexOf("Lane is in beta and free")).toBeLessThan(pane.indexOf("The page itself"));
      expect(aside(html)).not.toContain("Lane is in beta");
    });
  }

  it("says only the beta note, with no action, while Bug reports are off", () => {
    const section = bar(main(frame("/", false)));
    expect(section).toContain(OFF_NOTE);
    expect(section).not.toContain("Found something broken?");
    expect(section).not.toContain("Report a bug");
    expect(section).toContain('aria-label="Dismiss"');
  });

  it("asks and offers Report a bug while Bug reports are on", () => {
    const section = bar(main(frame("/", true)));
    expect(section).toContain(ON_NOTE);
    expect(section).toMatch(/<button[^>]*>Report a bug</);
  });
});

describe("the beta bar under the app motion boundary (#266)", () => {
  it("renders without bringing full Motion back", () => {
    // Motion checks only in a browser: the render is told it is in one.
    vi.stubGlobal("window", new EventTarget());
    try {
      const html = renderToStaticMarkup(createElement(AppMotionFeatures, null, createElement(BetaBar)));
      expect(html).toContain(OFF_NOTE);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

import { describe, expect, it } from "vitest";
import { NOTIFICATION_SETTINGS_HREF } from "@/lib/delivery-preference-rules";
import { WORKSPACE_ROLES } from "@/lib/role-rules";
import {
  sectionNotForRole,
  settingsCatalog,
  settingsEntries,
  settingsHref,
  settingsNavigation,
  searchSettings,
  settingsSectionAt,
  showsSettingsInPlace,
} from "./settings-catalog";
describe("Settings search availability", () => {
  it("does not reveal Members or administrative destinations to a Viewer", () => {
    for (const query of ["invite", "billing", "api", "workspace security"])
      expect(searchSettings(settingsEntries("viewer"), query)).toEqual([]);
  });
  it("gives a Viewer the Metrics library, Notifications and workspace details, but no Members (#210, #624)", () => {
    const nav = settingsNavigation("viewer").map((entry) => entry.id);
    expect(nav).toEqual(expect.arrayContaining(["profile", "notifications", "workspace", "metrics"]));
    expect(nav).not.toContain("members");
    expect(searchSettings(settingsEntries("viewer"), "invite")).toEqual([]);
  });
  it("resolves synonyms to the working theme control", () => {
    expect(searchSettings(settingsEntries("member"), "dark mode")[0].def.target).toBe("theme");
  });
  it("keeps future settings discoverable with their availability and destination", () => {
    const result = searchSettings(settingsEntries("admin"), "usage")[0];
    expect(result.def).toMatchObject({ soon: true, section: "coming-soon", target: "future-usage" });
  });
  it("distinguishes identically named Request and Project settings", () => {
    expect(searchSettings(settingsEntries("member"), "project labels").map((r) => r.def.id)).toEqual([
      "project-labels",
    ]);
  });
});

describe("Settings → Notifications (#624)", () => {
  it("is a Personal section for every role, after Preferences, with the page's heading line", () => {
    for (const role of WORKSPACE_ROLES) {
      const personal = settingsNavigation(role).filter((entry) => entry.group === "Personal");
      expect(personal.map((entry) => entry.id).slice(0, 3)).toEqual(["profile", "preferences", "notifications"]);
      expect(personal.find((entry) => entry.id === "notifications")).toMatchObject({
        label: "Notifications",
        description: "Email or Slack messages Lane sends you about Requests in this workspace.",
      });
      expect(sectionNotForRole("notifications", role)).toBeNull();
    }
    // The address the Inbox, emails and the unsubscribe page open it at, kept in lib so delivery reads no component.
    expect(settingsHref("notifications")).toBe(NOTIFICATION_SETTINGS_HREF);
    expect(NOTIFICATION_SETTINGS_HREF).toBe("/settings/profile?section=notifications");
  });
  it("is found by what people call it, and the old name is gone", () => {
    for (const role of WORKSPACE_ROLES)
      for (const query of ["notifications", "unsubscribe"])
        expect(searchSettings(settingsEntries(role), query)[0]?.def.id, role).toBe("notifications");
    expect(JSON.stringify(settingsCatalog)).not.toMatch(/inbox delivery|needs you and mentions/i);
  });
});

describe("Settings → Slack (#207)", () => {
  it("is an Admin-only Workspace section, found by search", () => {
    expect(settingsNavigation("admin").find((entry) => entry.id === "slack")).toMatchObject({
      group: "Workspace",
      label: "Slack",
    });
    for (const role of ["member", "viewer"])
      expect(settingsNavigation(role).map((entry) => entry.id)).not.toContain("slack");
    expect(searchSettings(settingsEntries("admin"), "slack")[0].def.id).toBe("slack");
    expect(searchSettings(settingsEntries("member"), "slack").map((r) => r.def.id)).not.toContain("slack");
  });
});

describe("Settings → Billing (#213)", () => {
  it("is an Admin-only Workspace section, found by search", () => {
    expect(settingsNavigation("admin").find((entry) => entry.id === "billing")).toMatchObject({
      group: "Workspace",
      label: "Billing",
    });
    for (const role of ["member", "viewer"])
      expect(settingsNavigation(role).map((entry) => entry.id)).not.toContain("billing");
    for (const query of ["billing", "free requests", "plan"])
      expect(searchSettings(settingsEntries("admin"), query)[0].def.id).toBe("billing");
    expect(searchSettings(settingsEntries("member"), "free requests")).toEqual([]);
  });

  // #287: in the pilot Billing shows the plan and Free Requests, so search names only those and finds nothing it hides.
  const PILOT_HIDDEN = [
    "seats",
    "next bill",
    "invoices",
    "billing period",
    "update card",
    "cancel",
    "lapsed",
    "checkout",
    "pay",
    "payment",
  ];
  it("names only the plan and Free Requests while billing isn't enforced, and isn't found by what the pilot hides", () => {
    for (const entries of [settingsEntries("admin"), settingsEntries("admin", { billingEnforced: false })]) {
      expect(entries.find((entry) => entry.id === "billing")?.description).toBe(
        "The Lane plan and the Free Requests left.",
      );
      for (const query of PILOT_HIDDEN)
        expect(
          searchSettings(entries, query).map((result) => result.def.id),
          query,
        ).not.toContain("billing");
    }
  });

  it("names seats, the next bill and invoices once billing is enforced, and is found by them", () => {
    const entries = settingsEntries("admin", { billingEnforced: true });
    expect(entries.find((entry) => entry.id === "billing")?.description).toBe(
      "The Lane plan, seats, next bill, invoices and the Free Requests left.",
    );
    for (const query of [...PILOT_HIDDEN, "free requests", "plan"])
      expect(
        searchSettings(entries, query).map((result) => result.def.id),
        query,
      ).toContain("billing");
    expect(searchSettings(settingsEntries("member", { billingEnforced: true }), "invoices")).toEqual([]);
  });
});

describe("Settings → Metrics (#196)", () => {
  // #666 (spec #660): every role reads the Metrics library.
  it.each(WORKSPACE_ROLES)("is a Workspace section for a %s, found by search", (role) => {
    expect(settingsNavigation(role).find((entry) => entry.id === "metrics")).toMatchObject({
      group: "Workspace",
      label: "Metrics",
    });
    expect(searchSettings(settingsEntries(role), "metrics")[0].def.id).toBe("metrics");
  });
  it("is found by search", () => {
    expect(searchSettings(settingsEntries("member"), "metrics")[0].def.id).toBe("metrics");
    expect(searchSettings(settingsEntries("member"), "conversion rate")[0].def.id).toBe("metrics");
  });
  it("lives at its own address; other sections at Profile's", () => {
    expect(settingsHref("metrics")).toBe("/settings/metrics");
    expect(settingsHref("members")).toBe("/settings/profile?section=members");
  });
  it("opens in place only where its page is already shown", () => {
    expect(showsSettingsInPlace("/settings/metrics", "/settings/metrics")).toBe(true);
    expect(showsSettingsInPlace("/settings/metrics", "/settings/profile")).toBe(false);
    expect(showsSettingsInPlace("/settings/profile?section=members", "/settings/metrics")).toBe(true);
    expect(showsSettingsInPlace("/settings/profile?section=members", "/settings/members")).toBe(true);
    expect(showsSettingsInPlace("/settings/profile?section=members", "/")).toBe(false);
  });
  it("goes back to the list from one definition's page (#197)", () => {
    expect(showsSettingsInPlace("/settings/metrics", "/settings/metrics/3f0c2a4e-1111-4222-8333-944445555666")).toBe(
      false,
    );
  });
  it("names the section a page shows, one definition's page included (#197)", () => {
    expect(settingsSectionAt("/settings/metrics")).toBe("metrics");
    expect(settingsSectionAt("/settings/metrics/3f0c2a4e-1111-4222-8333-944445555666")).toBe("metrics");
    expect(settingsSectionAt("/settings/metricsx")).toBeNull();
    expect(settingsSectionAt("/settings/profile")).toBeNull();
  });
});

describe("Settings catalog cleanup (#287)", () => {
  const soon = (role: string) =>
    settingsEntries(role)
      .filter((entry) => entry.soon)
      .map((entry) => `${entry.group} → ${entry.label}`);

  it.each(WORKSPACE_ROLES)("finds each of a %s's account rows in Profile by its own words (#394, D32)", (role) => {
    const entries = settingsEntries(role);
    for (const [query, target] of [
      ["google", "account-google"],
      ["Google", "account-google"],
      ["connected accounts", "account-google"],
      ["login", "account-google"],
      ["password", "account-password"],
      ["name", "account-name"],
      ["email", "account-email"],
      ["devices", "devices-heading"],
      ["sessions", "devices-heading"],
      ["sign out", "devices-heading"],
    ])
      expect(searchSettings(entries, query)[0].def, `${role}: ${query}`).toMatchObject({
        section: "profile",
        target,
      });
  });

  it("still finds AI data use in Security & access, and promises no photo, avatar or Manage account (#394)", () => {
    for (const role of WORKSPACE_ROLES) {
      const entries = settingsEntries(role);
      for (const query of ["ai data", "anthropic", "privacy"])
        expect(searchSettings(entries, query)[0].def, `${role}: ${query}`).toMatchObject({
          id: "ai-data",
          section: "account-security",
          target: "ai-data",
        });
      for (const entry of entries)
        expect([entry.label, entry.description, ...(entry.keywords ?? [])].join(" ")).not.toMatch(
          /photo|avatar|picture|manage account/i,
        );
      for (const query of ["photo", "avatar"]) expect(searchSettings(entries, query), query).toEqual([]);
    }
  });

  // #666 (spec #660): the planned rows a Viewer saw before are shown to every role.
  it.each(WORKSPACE_ROLES)(
    "plans Integrations and the workspace's Fiscal year and Member onboarding for a %s",
    (role) => {
      expect(soon(role)).toEqual(
        expect.arrayContaining([
          "Integrations → Integrations",
          "Workspace → Fiscal year",
          "Workspace → Member onboarding",
        ]),
      );
    },
  );

  it("no longer plans Display names or Request labels; Project labels stay planned (D25)", () => {
    for (const role of ["admin", "member"]) {
      expect(soon(role)).not.toContain("Preferences → Display names");
      expect(soon(role)).not.toContain("Requests → Labels");
      expect(soon(role)).toContain("Projects → Labels");
      expect(soon(role)).toEqual(
        expect.arrayContaining([
          "Preferences → Send comments on",
          "Requests → Intake templates",
          "Projects → Templates",
        ]),
      );
    }
    expect(searchSettings(settingsEntries("member"), "display names")).toEqual([]);
    expect(searchSettings(settingsEntries("member"), "labels").map((result) => result.def.id)).toEqual([
      "project-labels",
    ]);
  });

  it("describes Members by what each person can do there (D29)", () => {
    const members = (role: string) => settingsNavigation(role).find((entry) => entry.id === "members")?.description;
    expect(members("member")).toBe("People in this workspace and their roles.");
    expect(members("admin")).toBe("Manage workspace members and invitations.");
    expect(settingsEntries("member").find((entry) => entry.id === "members")?.description).toBe(
      "People in this workspace and their roles.",
    );
  });
});

describe("Leaving the workspace (#395)", () => {
  it("is found by every role, on the Leave row in Workspace details", () => {
    for (const role of WORKSPACE_ROLES) {
      expect(
        settingsNavigation(role).map((entry) => entry.id),
        role,
      ).toContain("workspace");
      expect(searchSettings(settingsEntries(role), "leave")[0].def, role).toMatchObject({
        section: "workspace",
        target: "leave-workspace",
      });
    }
  });
  it("isn't said to be in Clerk by any entry", () => {
    expect(
      settingsCatalog.filter((entry) => /clerk/i.test(JSON.stringify(entry)) && /leav/i.test(JSON.stringify(entry))),
    ).toEqual([]);
  });
});

describe("A section someone's role can't open (#288, D30)", () => {
  it("says who it is for, from the catalog", () => {
    expect(sectionNotForRole("billing", "member")).toBe("Billing is for Admins of this workspace.");
    expect(sectionNotForRole("slack", "viewer")).toBe("Slack is for Admins of this workspace.");
    expect(sectionNotForRole("members", "viewer")).toBe("Members is for Admins and Members of this workspace.");
  });
  it("says nothing when the section opens, doesn't exist, or is only planned", () => {
    expect(sectionNotForRole("billing", "admin")).toBeNull();
    expect(sectionNotForRole("members", "member")).toBeNull();
    expect(sectionNotForRole("workspace", "viewer")).toBeNull();
    expect(sectionNotForRole("metrics", "viewer")).toBeNull();
    expect(sectionNotForRole("nonsense", "member")).toBeNull();
    expect(sectionNotForRole("api", "member")).toBeNull();
    expect(sectionNotForRole("role", "member")).toBeNull();
    expect(sectionNotForRole(null, "member")).toBeNull();
  });
});

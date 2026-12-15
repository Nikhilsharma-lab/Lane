import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppMotionFeatures } from "@/components/motion/app-motion-features";
import type { WorkspacePermission } from "@/lib/auth-guard";
import { OfflineError } from "@/lib/offline-error";
import { withoutHidden } from "@/test/exposed-markup";
import type { NotificationSettingsControl } from "./notification-settings-state";
import { NotificationSettingsForm, type NotificationSettingsFormProps } from "./notification-settings-form";

// #624 (spec #620, copy from #616): Settings → Notifications' switches, every row state in the copy table. No DOM
// here: the test drives the settings the form made, the way flipping a switch or picking from the menu would.
const made = vi.hoisted(() => ({ control: undefined as NotificationSettingsControl | undefined }));
vi.mock("./notification-settings-state", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./notification-settings-state")>();
  return {
    ...actual,
    createNotificationSettings: (...args: Parameters<typeof actual.createNotificationSettings>) =>
      (made.control ??= actual.createNotificationSettings(...args)),
  };
});
const control = () => {
  if (!made.control) throw new Error("The form made no settings.");
  return made.control;
};

// The worst-case lengths from the prototype, so long words stay whole.
const EMAIL = "priyanka.raghunathan-oconnell@acme-design-studio.co.uk";
const WORKSPACE = "Acme Design Systems & Research (EMEA)";
const saved = async () => ({ success: true });
const base: NotificationSettingsFormProps = {
  settings: { where: "email", returnChannel: "email", allActivity: false },
  email: EMAIL,
  workspaceName: WORKSPACE,
  severalWorkspaces: false,
  slackConnected: false,
  role: "member",
  save: { allow: saved, channel: saved, allActivity: saved },
};

/** Renders the form again, with the settings it made the first time (a re-render after a change). */
function render(props: Partial<NotificationSettingsFormProps> = {}) {
  // Motion refuses a full `motion.*` component only in a browser: the render is told it is in one.
  vi.stubGlobal("window", new EventTarget());
  try {
    return withoutHidden(
      renderToStaticMarkup(
        createElement(AppMotionFeatures, null, createElement(NotificationSettingsForm, { ...base, ...props })),
      ),
    );
  } finally {
    vi.unstubAllGlobals();
  }
}
/** Renders the form as a new page load would, with settings made from these props. */
function fresh(props: Partial<NotificationSettingsFormProps> = {}) {
  made.control = undefined;
  return render(props);
}
const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
const switches = (html: string) =>
  [...html.matchAll(/<button[^>]*role="switch"[^>]*>/g)].map((match) => ({
    name: /aria-label="([^"]*)"/.exec(match[0])?.[1],
    on: /aria-checked="(true|false)"/.exec(match[0])?.[1] === "true",
  }));

const BY_EMAIL = `By email to ${EMAIL}, a few minutes after something happens.`;
const OFF = "Lane sends you nothing about Requests, not even when a result is due.";
const SEVERAL = `For ${WORKSPACE} only. Each workspace you’re in has its own.`;
const BY_SLACK = "A Slack message from Lane, as soon as something happens.";
const THINGS_FOR_YOU = "Only things for you, like reviews, Concerns, results due and mentions.";
const MENTIONS_ONLY = "Only comments that mention you.";
const ALL_ON = "Also every comment and change on Requests you’re subscribed to.";
const UNDER = "Your Inbox always shows everything. Sign-in codes and invitations always send.";
const SLACK_GONE =
  "You chose Slack DM, but Slack isn’t connected to this workspace now, so notifications come by email.";

describe("Settings → Notifications", () => {
  beforeEach(() => {
    made.control = undefined;
  });

  it("starts on, by email, with All activity off, as two switches over the line under the group", () => {
    const html = fresh();
    expect(switches(html)).toEqual([
      { name: "Allow notifications", on: true },
      { name: "All activity", on: false },
    ]);
    expect(words(html)).toBe(`Allow notifications ${BY_EMAIL} All activity ${THINGS_FOR_YOU} ${UNDER}`);
  });

  it.each<WorkspacePermission>(["admin", "member"])("tells an %s that only things for them leave Lane", (role) => {
    expect(words(fresh({ role }))).toContain(`All activity ${THINGS_FOR_YOU}`);
  });

  it.each<WorkspacePermission>(["viewer", "guest"])("tells a %s that only mentions leave Lane", (role) => {
    const html = fresh({ role });
    expect(words(html)).toContain(`All activity ${MENTIONS_ONLY}`);
    expect(words(html)).not.toContain(THINGS_FOR_YOU);
  });

  it("says what All activity adds once it is on, for any role", () => {
    for (const role of ["member", "guest"] as const) {
      const html = fresh({ role, settings: { ...base.settings, allActivity: true } });
      expect(switches(html)).toContainEqual({ name: "All activity", on: true });
      expect(words(html)).toContain(`All activity ${ALL_ON}`);
    }
  });

  it("names the workspace for someone in several, and not for someone in one", () => {
    expect(words(fresh({ severalWorkspaces: true }))).toContain(`Allow notifications ${BY_EMAIL} ${SEVERAL}`);
    expect(words(fresh())).not.toContain("Each workspace");
    const off = fresh({ severalWorkspaces: true, settings: { ...base.settings, where: "off" } });
    expect(words(off)).toBe(`Allow notifications ${OFF} ${SEVERAL} ${UNDER}`);
  });

  it("shows only the main switch while notifications are off, saying nothing is sent", () => {
    const html = fresh({ settings: { where: "off", returnChannel: "slack", allActivity: true }, slackConnected: true });
    expect(switches(html)).toEqual([{ name: "Allow notifications", on: false }]);
    expect(words(html)).toBe(`Allow notifications ${OFF} ${UNDER}`);
  });

  it("offers Send to while Slack is connected, its line following the channel", () => {
    const email = fresh({ slackConnected: true });
    expect(words(email)).toBe(
      `Allow notifications Send to ${BY_EMAIL} Send to Email All activity ${THINGS_FOR_YOU} ${UNDER}`,
    );
    expect(email).toMatch(/<label[^>]*>Send to<\/label>/);
    const slack = fresh({
      slackConnected: true,
      settings: { ...base.settings, where: "slack", returnChannel: "slack" },
    });
    expect(words(slack)).toBe(
      `Allow notifications Send to ${BY_SLACK} Send to Slack DM All activity ${THINGS_FOR_YOU} ${UNDER}`,
    );
    expect(words(fresh({ slackConnected: true, severalWorkspaces: true }))).toContain(
      `Allow notifications ${SEVERAL} Send to ${BY_EMAIL}`,
    );
  });

  it("says notifications come by email while a chosen Slack DM can't be used, and not when Slack was never chosen", () => {
    const gone = fresh({ settings: { where: "slack", returnChannel: "slack", allActivity: false } });
    expect(switches(gone)).toContainEqual({ name: "Allow notifications", on: true });
    expect(words(gone)).toBe(`Allow notifications ${BY_EMAIL} ${SLACK_GONE} All activity ${THINGS_FOR_YOU} ${UNDER}`);
    expect(words(fresh())).not.toContain("You chose Slack DM");
  });

  it("never calls the smaller choice Needs you and mentions", () => {
    for (const props of [{}, { slackConnected: true }, { role: "viewer" as const }, { severalWorkspaces: true }])
      expect(fresh(props)).not.toMatch(/Needs you and mentions/i);
  });

  it("keeps every switch on its row's right at phone width", () => {
    const rows = [...fresh({ slackConnected: true }).matchAll(/<div class="([^"]*groupRow[^"]*)"/g)].map((m) => m[1]);
    expect(rows).toHaveLength(3);
    expect(rows.filter((names) => names.includes("switchRow"))).toHaveLength(2);
  });
});

describe("saving a change", () => {
  beforeEach(() => {
    made.control = undefined;
  });

  it("shows the change at once and keeps it when it saves", async () => {
    const allow = vi.fn(saved);
    render({ save: { ...base.save, allow } });
    const saving = control().allow(false);
    expect(switches(render())).toEqual([{ name: "Allow notifications", on: false }]);
    await saving;
    expect(allow).toHaveBeenCalledWith(false);
    expect(words(render())).toBe(`Allow notifications ${OFF} ${UNDER}`);
  });

  it("turns notifications back on to the channel they last went by", async () => {
    const page = {
      slackConnected: true,
      settings: { where: "off", returnChannel: "slack", allActivity: false },
    } as const;
    render(page);
    await control().allow(true);
    expect(words(render(page))).toContain(`Send to ${BY_SLACK} Send to Slack DM`);
  });

  it("puts a switch back and says why when the save is refused", async () => {
    const refused = async () => ({ error: "You do not have access to this workspace." });
    render({ save: { ...base.save, allActivity: refused } });
    await control().allActivity(true);
    const html = render();
    expect(switches(html)).toContainEqual({ name: "All activity", on: false });
    expect(html).toMatch(/role="alert"[\s\S]*You do not have access to this workspace\./);
  });

  it("puts the menu back with Settings' failed-save message when the save throws", async () => {
    const thrown = async (): Promise<{ success: boolean }> => {
      throw new Error("Failed to fetch");
    };
    render({ slackConnected: true, save: { ...base.save, channel: thrown } });
    await control().sendTo("slack");
    const html = render({ slackConnected: true });
    expect(words(html)).toContain(`Send to ${BY_EMAIL} Couldn’t save your choice. Try again. Send to Email`);
    expect(html).not.toContain("Failed to fetch");
  });

  it("says the shared offline words when the browser is offline", async () => {
    const offline = async (): Promise<{ success: boolean }> => {
      throw new OfflineError();
    };
    render({ save: { ...base.save, allow: offline } });
    await control().allow(false);
    const html = render();
    expect(switches(html)).toContainEqual({ name: "Allow notifications", on: true });
    expect(words(html)).toContain("You’re offline. Try again once you’re back online.");
  });

  it("lets a later change own the screen when an earlier one fails after it", async () => {
    let refuse!: () => void;
    const slow = () =>
      new Promise<{ error?: string; success?: boolean }>((resolve) => {
        refuse = () => resolve({ error: "Refused." });
      });
    const calls: boolean[] = [];
    render({
      save: {
        ...base.save,
        allow: (allowed) => {
          calls.push(allowed);
          return allowed ? saved() : slow();
        },
      },
    });
    const first = control().allow(false);
    await Promise.resolve();
    await control().allow(true);
    refuse();
    await first;
    const html = render();
    expect(calls).toEqual([false, true]);
    expect(switches(html)).toContainEqual({ name: "Allow notifications", on: true });
    expect(html).not.toContain("Refused.");
  });
});

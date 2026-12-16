/**
 * #635: the Request side panel's server read. The Requester's card (name and profile label, a waiting Guest
 * submission's Guest, "Former member" once they've left), the follow-ups or the Request it follows up, and the
 * Requester's five most recent other Requests, all under `seeable`: a Guest never sees another person's Request there.
 *
 * ISOLATION: its own workspace, which the test database reset removes; every Request id is fresh, so a rerun adds
 * rows apart.
 */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { db, organizations, profiles, requests } from "@/db";
import type { MemberAuth } from "@/lib/auth-guard";
import { addMembers } from "@/test/member-fixtures";
import { loadRequestSidePanel } from "./request-side-panel";

const ORG = "org_request_side_panel";
const ANA = "user_side_panel_ana",
  MINA = "user_side_panel_mina",
  GUS = "user_side_panel_gus",
  VIC = "user_side_panel_vic",
  LEO = "user_side_panel_leo";
const as = (userId: string, role: MemberAuth["role"]): MemberAuth => ({ userId, orgId: ORG, role });
const admin = as(ANA, "admin"),
  member = as(MINA, "member"),
  guest = as(GUS, "guest"),
  viewer = as(VIC, "viewer");

// Mina's Requests, oldest first; `current` is the one read. Two newer ones and four older ones, so the five most
// recent others leave out the oldest.
const mina = Array.from({ length: 7 }, () => randomUUID());
const current = mina[4];
const ids = {
  waiting: randomUUID(),
  waitingToo: randomUUID(),
  takenOn: randomUUID(),
  leosRequest: randomUUID(),
  followUp: randomUUID(),
  closedFollowUp: randomUUID(),
};

beforeAll(async () => {
  await db.insert(organizations).values({ id: ORG, name: "Side panel", slug: ORG }).onConflictDoNothing();
  await db
    .insert(profiles)
    .values([
      { id: ANA, fullName: "Ana Admin", email: "side-panel-ana@test.local", role: "pm" },
      { id: MINA, fullName: "Mina Member", email: "side-panel-mina@test.local", role: "designer" },
      { id: GUS, fullName: "Gus Guest", email: "side-panel-gus@test.local", role: "developer" },
      { id: VIC, fullName: "Vic Viewer", email: "side-panel-vic@test.local", role: "pm" },
      // Leo filed a Request and has since left the workspace: a profile, no member row.
      { id: LEO, fullName: "Leo Left", email: "side-panel-leo@test.local", role: "developer" },
    ])
    .onConflictDoNothing();
  await addMembers(ORG, { [ANA]: "admin", [MINA]: "member", [GUS]: "guest", [VIC]: "viewer" });
  const row = (id: string, day: number, facts: Partial<typeof requests.$inferInsert> = {}) => ({
    id,
    orgId: ORG,
    title: `Request ${day}`,
    description: "Seeded by request-side-panel.test.ts",
    createdBy: MINA,
    createdAt: new Date(Date.UTC(2097, 1, day)),
    ...facts,
  });
  await db.insert(requests).values([
    ...mina.map((id, index) =>
      row(id, 10 + index, index === 6 ? { status: "in_progress", assignedTo: LEO, pickedUpAt: new Date() } : {}),
    ),
    row(ids.waiting, 20, { createdBy: GUS, guestSubmission: true }),
    row(ids.waitingToo, 21, { createdBy: GUS, guestSubmission: true }),
    // A Guest submission Mina took on: Mina is its Requester.
    row(ids.takenOn, 22, { createdBy: GUS, guestSubmission: true, takenOnBy: MINA, takenOnAt: new Date() }),
    row(ids.leosRequest, 23, { createdBy: LEO }),
  ]);
  await db
    .insert(requests)
    .values([
      row(ids.followUp, 24, { createdBy: ANA, followUpOf: current }),
      row(ids.closedFollowUp, 25, { createdBy: ANA, followUpOf: current, status: "done" }),
    ]);
});

const codesOf = (refs: { id: string }[]) => refs.map((ref) => ref.id);

describe("the Request side panel (#635)", () => {
  it("shows the Requester's card with their profile label, and no email", async () => {
    const panel = await loadRequestSidePanel(member, current);
    expect(panel?.requester).toEqual({ name: "Mina Member", label: "Designer", guest: false, former: false });
    expect(JSON.stringify(panel)).not.toContain("@test.local");
  });

  it("lists the Requester's five most recent other Requests, newest first, with code, title and status", async () => {
    const panel = await loadRequestSidePanel(member, current);
    // Mina's own five newest others: the taken-on Guest submission, then her own Requests, without the one read.
    expect(codesOf(panel!.others)).toEqual([ids.takenOn, mina[6], mina[5], mina[3], mina[2]]);
    expect(panel!.others[1]).toMatchObject({ title: "Request 16", status: "in_progress" });
    expect(panel!.others[1].requestNumber).toEqual(expect.any(Number));
  });

  it("gives an Admin and a Viewer the same panel as a Member", async () => {
    const seen = await loadRequestSidePanel(member, current);
    expect(await loadRequestSidePanel(admin, current)).toEqual(seen);
    expect(await loadRequestSidePanel(viewer, current)).toEqual(seen);
  });

  it("lists the follow-ups with their status, and the Request a follow-up follows up", async () => {
    const panel = await loadRequestSidePanel(member, current);
    expect(panel!.followUps.map((ref) => [ref.id, ref.status])).toEqual([
      [ids.followUp, "open"],
      [ids.closedFollowUp, "done"],
    ]);
    expect(panel!.followUpOf).toBeNull();
    const followUp = await loadRequestSidePanel(member, ids.followUp);
    expect(followUp!.followUpOf).toMatchObject({ id: current, title: "Request 14", status: "open" });
    expect(followUp!.followUps).toEqual([]);
  });

  it("shows a waiting Guest submission's Guest, marked as a Guest, with their other submissions", async () => {
    const panel = await loadRequestSidePanel(member, ids.waiting);
    expect(panel!.requester).toEqual({ name: "Gus Guest", label: "Developer", guest: true, former: false });
    expect(codesOf(panel!.others)).toEqual([ids.waitingToo]);
  });

  it("says Former member for a Requester who has left, with no profile label", async () => {
    const panel = await loadRequestSidePanel(member, ids.leosRequest);
    expect(panel!.requester).toEqual({ name: "Former member", label: null, guest: false, former: true });
  });

  it("says when the assignee has left, so the bar waits on someone", async () => {
    expect((await loadRequestSidePanel(member, mina[6]))!.assigneeLeft).toBe(true);
    expect((await loadRequestSidePanel(member, current))!.assigneeLeft).toBe(false);
  });

  it("never shows a Guest another person's Request", async () => {
    // The submission Mina took on: Mina is its Requester, and the Guest sees none of Mina's own Requests.
    const takenOn = await loadRequestSidePanel(guest, ids.takenOn);
    expect(takenOn!.requester).toMatchObject({ name: "Mina Member", guest: false });
    expect(takenOn!.others).toEqual([]);
    // Their own waiting submission: only their own other submissions.
    expect(codesOf((await loadRequestSidePanel(guest, ids.waiting))!.others)).toEqual([ids.waitingToo]);
    // A Request they can't see reads as missing.
    expect(await loadRequestSidePanel(guest, current)).toBeNull();
  });

  it("names the same Requester on the list's rows as on the card (#636)", async () => {
    const { loadRequestList } = await import("./requests");
    const rows = (await loadRequestList(member)).rows;
    const named = (id: string) => rows.find((row) => row.id === id)?.requesterName;
    for (const id of [current, ids.takenOn, ids.waiting, ids.leosRequest])
      expect(named(id), id).toBe((await loadRequestSidePanel(member, id))!.requester.name);
    // The Guest submission Mina took on names Mina, not the Guest who filed it; Leo, who left, is a Former member.
    expect(named(ids.takenOn)).toBe("Mina Member");
    expect(named(ids.waiting)).toBe("Gus Guest");
    expect(named(ids.leosRequest)).toBe("Former member");
  });

  it("reads nothing for a Request outside the workspace or a malformed id", async () => {
    expect(await loadRequestSidePanel({ ...member, orgId: "org_side_panel_elsewhere" }, current)).toBeNull();
    expect(await loadRequestSidePanel(member, "not-a-uuid")).toBeNull();
  });
});

/**
 * #635: the Request side panel's server read. The Requester's card (name and profile label of whoever an Admin
 * handed it over to, else whoever filed it; "Former member" once they've left), the follow-ups or the Request it follows up, and the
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
import type { ReleaseState } from "@/lib/request-release";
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
  gusFiled: randomUUID(),
  gusFiledToo: randomUUID(),
  handedOver: randomUUID(),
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
    row(ids.gusFiled, 20, { createdBy: GUS }),
    row(ids.gusFiledToo, 21, { createdBy: GUS }),
    // Gus filed it and an Admin handed it over to Mina: Mina is its Requester.
    row(ids.handedOver, 22, {
      createdBy: GUS,
      status: "in_progress",
      assignedTo: ANA,
      pickedUpAt: new Date(),
      releaseState: handedOverTo(MINA),
    }),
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

/** A release record holding only an Admin's handover to `ownerId`, before any release. */
function handedOverTo(ownerId: string): ReleaseState {
  return {
    version: 1,
    ownerId,
    release: null,
    history: [
      {
        operationId: randomUUID(),
        fingerprint: "a".repeat(64),
        actorId: ANA,
        at: "2097-02-22T00:00:00Z",
        input: { kind: "transfer", recipientId: ownerId, reason: "Gus left the work to Mina" },
        previousRelease: null,
        release: null,
        previousOwnerId: GUS,
        ownerId,
        revision: 1,
      },
    ],
  };
}

describe("the Request side panel (#635)", () => {
  it("shows the Requester's card with their profile label, and no email", async () => {
    const panel = await loadRequestSidePanel(member, current);
    expect(panel?.requester).toEqual({ name: "Mina Member", label: "Designer", guest: false, former: false });
    expect(JSON.stringify(panel)).not.toContain("@test.local");
  });

  it("lists the Requester's five most recent other Requests, newest first, with code, title and status", async () => {
    const panel = await loadRequestSidePanel(member, current);
    // Mina's own five newest others: the one handed over to her, then her own Requests, without the one read.
    expect(codesOf(panel!.others)).toEqual([ids.handedOver, mina[6], mina[5], mina[3], mina[2]]);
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

  it("shows whoever filed it when nothing was handed over, with the other Requests they're the Requester of", async () => {
    const panel = await loadRequestSidePanel(member, ids.gusFiled);
    expect(panel!.requester).toEqual({ name: "Gus Guest", label: "Developer", guest: false, former: false });
    expect(codesOf(panel!.others)).toEqual([ids.gusFiledToo]);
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
    // The one handed over to Mina: Mina is its Requester, and the Guest sees none of Mina's own Requests.
    const handedOver = await loadRequestSidePanel(guest, ids.handedOver);
    expect(handedOver!.requester).toMatchObject({ name: "Mina Member", guest: false });
    expect(handedOver!.others).toEqual([]);
    // Their own Request: only their own other Requests.
    expect(codesOf((await loadRequestSidePanel(guest, ids.gusFiled))!.others)).toEqual([ids.gusFiledToo]);
    // A Request they can't see reads as missing.
    expect(await loadRequestSidePanel(guest, current)).toBeNull();
  });

  it("names the same Requester on the list's rows as on the card (#636)", async () => {
    const { loadRequestList } = await import("./requests");
    const rows = (await loadRequestList(member)).rows;
    const named = (id: string) => rows.find((row) => row.id === id)?.requesterName;
    for (const id of [current, ids.handedOver, ids.gusFiled, ids.leosRequest])
      expect(named(id), id).toBe((await loadRequestSidePanel(member, id))!.requester.name);
    // The one handed over to Mina names Mina, not Gus who filed it; Leo, who left, is a Former member.
    expect(named(ids.handedOver)).toBe("Mina Member");
    expect(named(ids.gusFiled)).toBe("Gus Guest");
    expect(named(ids.leosRequest)).toBe("Former member");
  });

  it("reads nothing for a Request outside the workspace or a malformed id", async () => {
    expect(await loadRequestSidePanel({ ...member, orgId: "org_side_panel_elsewhere" }, current)).toBeNull();
    expect(await loadRequestSidePanel(member, "not-a-uuid")).toBeNull();
  });
});

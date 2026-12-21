// #662: the Guest deletion's two outside ends. The database through the cutover kit's Postgres connection, and the
// attachment files through Lane's server env, the Supabase project's URL and secret key.
import { readFileSync } from "node:fs";
import path from "node:path";
import type { Sql } from "../cutover/database.mts";
import type { AttachmentStorage, GuestDatabase, WorkspaceCounts } from "./deletion.mts";

/** The deletion itself: one plain SQL file, which the test setup also loads before the Guest-only schema goes. */
export const DELETION_SQL = path.join(import.meta.dirname, "delete-guests.sql");

// The Requests the deletion takes, as delete-guests.sql picks them: every Guest submission and every Follow-up of one,
// the whole chain. The Guest columns are read from the row as JSON, as that file reads them: once 0066 has dropped
// them they read as null, so a run after it finds no Guest submission instead of stopping on a missing column.
const GOING = `
  WITH RECURSIVE chain AS (
    SELECT r.org_id, r.id FROM public.requests r WHERE (to_jsonb(r) ->> 'guest_submission')::boolean
    UNION
    SELECT f.org_id, f.id FROM chain JOIN public.requests f ON f.org_id = chain.org_id AND f.follow_up_of = chain.id
  )`;

// A Guest submission's state: Closed, else released, else taken on, else waiting.
const COUNTS = `${GOING},
  going AS (
    SELECT r.org_id, coalesce((to_jsonb(r) ->> 'guest_submission')::boolean, false) AS guest_submission,
      CASE
        WHEN r.outcome_closure IS NOT NULL OR r.exception_closure IS NOT NULL THEN 'closed'
        WHEN r.release_state->'release' IS NOT NULL AND r.release_state->'release' <> 'null'::jsonb THEN 'released'
        WHEN to_jsonb(r) ->> 'taken_on_by' IS NOT NULL THEN 'taken_on'
        ELSE 'waiting'
      END AS state,
      (SELECT count(*) FROM public.request_attachments a WHERE a.request_id = r.id) AS files
    FROM public.requests r JOIN chain ON chain.org_id = r.org_id AND chain.id = r.id
  ),
  guests AS (SELECT organization_id AS org_id, user_id FROM public.member WHERE role = 'guest'),
  personal AS (
    SELECT g.org_id,
      (SELECT count(*) FROM public.saved_views x WHERE x.org_id = g.org_id AND x.owner_id = g.user_id) AS saved_views,
      (SELECT count(*) FROM public.delivery_preferences x WHERE x.org_id = g.org_id AND x.user_id = g.user_id) AS settings,
      (SELECT count(*) FROM public.first_run_progress x WHERE x.org_id = g.org_id AND x.user_id = g.user_id) AS first_run,
      (SELECT count(*) FROM public.request_subscriptions x WHERE x.org_id = g.org_id AND x.user_id = g.user_id) AS subscriptions,
      (SELECT count(*) FROM public.notifications x WHERE x.org_id = g.org_id AND x.user_id = g.user_id) AS notifications
    FROM guests g
  ),
  workspaces AS (
    SELECT org_id FROM going
    UNION SELECT org_id FROM guests
    UNION SELECT organization_id FROM public.invitation WHERE role = 'guest'
  )
  SELECT o.id AS "orgId", o.name,
    (SELECT count(*) FROM guests g WHERE g.org_id = o.id)::int AS "guestMembers",
    (SELECT count(*) FROM public.invitation i WHERE i.organization_id = o.id AND i.role = 'guest')::int AS "guestInvitations",
    (SELECT count(*) FROM going g WHERE g.org_id = o.id AND g.guest_submission AND g.state = 'waiting')::int AS waiting,
    (SELECT count(*) FROM going g WHERE g.org_id = o.id AND g.guest_submission AND g.state = 'taken_on')::int AS "takenOn",
    (SELECT count(*) FROM going g WHERE g.org_id = o.id AND g.guest_submission AND g.state = 'released')::int AS released,
    (SELECT count(*) FROM going g WHERE g.org_id = o.id AND g.guest_submission AND g.state = 'closed')::int AS closed,
    (SELECT count(*) FROM going g WHERE g.org_id = o.id AND NOT g.guest_submission)::int AS "followUps",
    (SELECT coalesce(sum(g.files), 0) FROM going g WHERE g.org_id = o.id)::int AS "attachmentFiles",
    (SELECT coalesce(sum(p.saved_views), 0) FROM personal p WHERE p.org_id = o.id)::int AS "savedViews",
    (SELECT coalesce(sum(p.settings), 0) FROM personal p WHERE p.org_id = o.id)::int AS "notificationSettings",
    (SELECT coalesce(sum(p.first_run), 0) FROM personal p WHERE p.org_id = o.id)::int AS "firstRunProgress",
    (SELECT coalesce(sum(p.subscriptions), 0) FROM personal p WHERE p.org_id = o.id)::int AS subscriptions,
    (SELECT coalesce(sum(p.notifications), 0) FROM personal p WHERE p.org_id = o.id)::int AS notifications
  FROM public.organizations o JOIN workspaces w ON w.org_id = o.id
  ORDER BY o.name, o.id`;

const PATHS = `${GOING}
  SELECT a.storage_path AS path FROM public.request_attachments a JOIN chain ON chain.id = a.request_id
  ORDER BY a.storage_path`;

export function postgresGuests(sql: Sql, description: string): GuestDatabase {
  return {
    description,
    async counts() {
      return [...(await sql.unsafe<WorkspaceCounts[]>(COUNTS))];
    },
    async attachmentPaths() {
      return (await sql.unsafe<{ path: string }[]>(PATHS)).map((row) => row.path);
    },
    async deleteRows() {
      try {
        await sql.unsafe(readFileSync(DELETION_SQL, "utf8"));
      } catch (error) {
        // An error leaves the file's transaction open and failed; nothing it did is kept.
        await sql.unsafe("rollback").catch(() => {});
        throw error;
      }
    },
  };
}

/** The one call of supabase-js's bucket API (`createClient(…).storage.from(bucket)`) the deletion uses. */
export type RemoveApi = {
  remove(paths: string[]): Promise<{ data: unknown; error: { message: string } | null }>;
};

/** Storage takes at most this many paths in one call. */
const REMOVE_AT_ONCE = 1000;

export function storageAttachments(api: RemoveApi, description: string): AttachmentStorage {
  return {
    description,
    // Storage answers a path it doesn't hold with no error, so a file a stopped run already removed is no error.
    async remove(paths) {
      for (let start = 0; start < paths.length; start += REMOVE_AT_ONCE) {
        const { error } = await api.remove(paths.slice(start, start + REMOVE_AT_ONCE));
        if (error) throw new Error(error.message);
      }
    },
  };
}

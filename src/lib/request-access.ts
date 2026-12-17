import { and, eq, sql, type AnyColumn, type SQL } from "drizzle-orm";
import { requests } from "@/db";
import type { MemberAuth } from "./auth-guard";

export { canChange, canSee } from "./request-access-rules";

/**
 * Who can see a Request and who can change it. Every query, statement and
 * permission flag reads these, so the rules live in one place:
 *
 * - **See:** everyone in the Request's workspace, a Viewer included (#665).
 *   A Request in another workspace reads as missing.
 * - **Change:** its Requester (whoever an Admin handed it over to, else whoever
 *   filed it) or a workspace admin, never a Viewer (#210). Which status allows
 *   which change stays with each change.
 *
 * Each rule comes as a Drizzle condition (`seeable`, `changeable`), a raw SQL
 * fragment for hand-written statements (`seeableSql`), and a check on a row
 * already loaded (`canSee`, `canChange`), all built from the same facts.
 */

type Access = Pick<MemberAuth, "orgId" | "userId" | "role">;
/** The `requests` table or an alias of it. */
type RequestColumns = { orgId: AnyColumn; createdBy: AnyColumn; releaseState: AnyColumn };

/** The Requester as SQL on `table`: the twin of `requesterOf`. */
const requesterOn = (table: RequestColumns) => sql`coalesce(${table.releaseState}->>'ownerId', ${table.createdBy})`;

/** Requests `auth` can see, as a condition on `table` (the requests table or an alias). */
export function seeable(auth: Pick<Access, "orgId">, table: Pick<RequestColumns, "orgId"> = requests): SQL {
  return eq(table.orgId, auth.orgId);
}

/** `seeable` for a hand-written statement, as an `and …` clause on `table`'s columns. */
export function seeableSql(auth: Pick<Access, "orgId">, table: Pick<RequestColumns, "orgId"> = requests): SQL {
  return sql`and ${table.orgId} = ${auth.orgId}`;
}

/** Requests `auth` can change, as a condition on `table`. */
export function changeable(auth: Access, table: RequestColumns = requests): SQL {
  if (auth.role === "viewer") return sql`false`;
  return and(
    eq(table.orgId, auth.orgId),
    auth.role === "admin" ? undefined : sql`${requesterOn(table)} = ${auth.userId}`,
  )!;
}

/** `changeable` as a boolean column, for a list or detail query to offer edits. */
export function changeableColumn(auth: Access, table: RequestColumns = requests): SQL<boolean> {
  if (auth.role === "viewer") return sql<boolean>`false`;
  return sql<boolean>`(${auth.role === "admin"} or ${requesterOn(table)} = ${auth.userId})`;
}

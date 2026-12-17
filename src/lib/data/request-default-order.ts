import "server-only";

import type { MemberAuth } from "@/lib/auth-guard";
import { LIST_DISPLAY_DEFAULTS } from "@/lib/request-workspace";
import { listViewModel } from "@/components/requests/list-view-model";
import { loadRequestList } from "./requests";

/**
 * #635: the Requests list's default order, for a Request opened from a link or after a reload: the Requests the reader
 * may see (loadRequestList, so `seeable` and the list's caps), grouped by status, newest first, each once, a follow-up
 * after its Original Request. The list's own model draws it, so it can't drift from the list.
 */
export async function loadDefaultRequestOrder(auth: MemberAuth): Promise<string[]> {
  const { rows } = await loadRequestList(auth);
  const model = listViewModel(
    {
      ...LIST_DISPLAY_DEFAULTS,
      status: "all",
      project: "all",
      title: "",
      columnVisibility: {},
      localFilters: [],
    },
    rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })),
  );
  return model.matching.map((row) => row.id);
}

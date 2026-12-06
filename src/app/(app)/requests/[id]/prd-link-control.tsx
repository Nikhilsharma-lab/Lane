"use client";
import { PrdLinkPopover } from "@/components/requests/prd-link-popover";
import { useServerRefresh } from "@/components/requests/use-optimistic-action";
import { callAction } from "@/lib/action-call";
import { OFFLINE_LINE, isOfflineError } from "@/lib/failure-messages";
import { setRequestPrdLink } from "./prd-actions";

/** The Request page's PRD button (#532): sets, replaces or removes the link, then shows the saved Request. */
export function PrdLinkControl({ requestId, orgId, value }: { requestId: string; orgId: string; value: string }) {
  const refresh = useServerRefresh();
  return (
    <PrdLinkPopover
      value={value}
      onSave={async (link) => {
        try {
          const result = await callAction(() => setRequestPrdLink(requestId, link, { orgId }));
          if ("error" in result) return result.error;
          refresh();
          return null;
        } catch (error) {
          return isOfflineError(error) ? OFFLINE_LINE : "Couldn’t save the PRD or brief. Try again.";
        }
      }}
    />
  );
}

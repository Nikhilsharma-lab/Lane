"use client";
import { PrdLinkPopover } from "@/components/requests/prd-link-popover";
import { useServerRefresh } from "@/components/requests/use-optimistic-action";
import { callAction } from "@/lib/action-call";
import { OFFLINE_LINE, isOfflineError } from "@/lib/failure-messages";
import { setRequestPrdLink } from "./prd-actions";
import { uploadPrdFile } from "./prd-file-upload";

/** The Request page's PRD button (#532, #533): sets, replaces or removes the link or the file, then shows the saved Request. */
export function PrdLinkControl({
  requestId,
  orgId,
  value,
  fileName = null,
}: {
  requestId: string;
  orgId: string;
  value: string;
  fileName?: string | null;
}) {
  const refresh = useServerRefresh();
  return (
    <PrdLinkPopover
      value={value}
      fileName={fileName}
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
      onFile={async (file) => {
        const failure = await uploadPrdFile(requestId, file, orgId);
        if (!failure) refresh();
        return failure;
      }}
    />
  );
}

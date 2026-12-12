"use client";
import { useToastStack } from "@/components/arc/toast-stack/toast-stack";
import { PrdLinkPopover } from "@/components/requests/prd-link-popover";
import { PrdRemoveButton } from "@/components/requests/prd-remove-button";
import { useServerRefresh } from "@/components/requests/use-optimistic-action";
import { callAction } from "@/lib/action-call";
import { thrownMessage } from "@/lib/failure-messages";
import { setRequestPrdLink } from "./prd-actions";
import { uploadPrdFile } from "./prd-file-upload";

/** The Request page's PRD button's id, where Remove on the PRD's row puts focus. */
const BUTTON_ID = "prd-button";

/** Saves the link (an empty one removes the PRD), then shows the saved Request; answers an error to show, or null. */
function useSavePrdLink(requestId: string, orgId: string) {
  const refresh = useServerRefresh();
  return async (link: string) => {
    try {
      const result = await callAction(() => setRequestPrdLink(requestId, link, { orgId }));
      if ("error" in result) return result.error;
      refresh();
      return null;
    } catch (error) {
      return thrownMessage(error, "Couldn’t save the PRD or brief. Try again.");
    }
  };
}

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
  const save = useSavePrdLink(requestId, orgId);
  return (
    <PrdLinkPopover
      id={BUTTON_ID}
      value={value}
      fileName={fileName}
      onSave={save}
      onFile={async (file) => {
        const failure = await uploadPrdFile(requestId, file, orgId);
        if (!failure) refresh();
        return failure;
      }}
    />
  );
}

/** Remove on the Request page's PRD row, beside a file's download: given with the PRD button, to the same people. */
export function PrdRemoveControl({ requestId, orgId }: { requestId: string; orgId: string }) {
  const save = useSavePrdLink(requestId, orgId);
  const { toast } = useToastStack();
  return (
    <PrdRemoveButton
      focusId={BUTTON_ID}
      onRemove={async () => {
        const failure = await save("");
        if (failure) toast({ type: "error", title: "Couldn’t remove the PRD or brief", description: failure });
        return !failure;
      }}
    />
  );
}

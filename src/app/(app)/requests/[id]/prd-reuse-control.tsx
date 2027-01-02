"use client";
import { useState } from "react";
import { Button } from "@/components/arc/button/button";
import { useToastStack } from "@/components/arc/toast-stack/toast-stack";
import { useServerRefresh } from "@/components/requests/use-optimistic-action";
import { callAction } from "@/lib/action-call";
import { thrownMessage } from "@/lib/failure-messages";
import { originalPrdOffer } from "@/lib/request-prd";
import { copyParentPrd } from "./prd-reuse-actions";

/** A Follow-up's "Use ‹code›’s PRD" on its Request page (#535, #719): copies its Original Request's PRD, then shows it. */
export function OriginalPrdControl({
  requestId,
  orgId,
  requestNumber,
}: {
  requestId: string;
  orgId: string;
  requestNumber: number;
}) {
  const [copying, setCopying] = useState(false);
  const refresh = useServerRefresh();
  const { toast } = useToastStack();
  async function copy() {
    setCopying(true);
    const failure = await callAction(() => copyParentPrd(requestId, { orgId }))
      .then((result) => ("error" in result ? result.error : null))
      .catch((error: unknown) => thrownMessage(error, "Couldn’t copy the PRD or brief. Try again."));
    setCopying(false);
    if (failure) toast({ type: "error", title: "Couldn’t use that PRD or brief", description: failure });
    else refresh();
  }
  return (
    <Button type="button" variant="secondary" size="sm" loading={copying} onClick={() => void copy()}>
      {originalPrdOffer(requestNumber)}
    </Button>
  );
}

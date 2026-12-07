"use client";

import { useEffect } from "react";

import type { Stage } from "./intake-form-model";

export function useIntakeFormLeaveGuard({
  active,
  stage,
  hasPendingUploads,
}: {
  active: boolean;
  stage: Stage;
  hasPendingUploads: boolean;
}) {
  useEffect(() => {
    if (active || stage === "complete" || !hasPendingUploads) return;
    // The hidden composer retains File objects across in-app navigation, but a
    // full reload would still discard unfinished uploads and their retry state.
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [active, hasPendingUploads, stage]);
}

"use client";

import { useEffect, type RefObject } from "react";
import type { UseFormSetFocus } from "react-hook-form";

import type { RequestInput } from "@/lib/request-schema";

import type { GateFailure } from "./gate-failure";
import type { Stage } from "./intake-form-model";

export function useIntakeFormFocus({
  active,
  draftReady,
  focusOnShowRef,
  stage,
  headingRef,
  focusAfterComposeRef,
  composeFormRef,
  setFocus,
  submitRef,
  failureRef,
  failure,
  reviewFailureRef,
}: {
  active: boolean;
  draftReady: boolean;
  focusOnShowRef: RefObject<(() => void) | null>;
  stage: Stage;
  headingRef: RefObject<HTMLHeadingElement | null>;
  focusAfterComposeRef: RefObject<"title" | "submit" | "none">;
  composeFormRef: RefObject<HTMLFormElement | null>;
  setFocus: UseFormSetFocus<RequestInput>;
  submitRef: RefObject<HTMLButtonElement | null>;
  failureRef: RefObject<HTMLDivElement | null>;
  failure: GateFailure | null;
  reviewFailureRef: RefObject<HTMLDivElement | null>;
}) {
  useEffect(() => {
    if (!active || !draftReady) return;
    const focusField = focusOnShowRef.current;
    focusOnShowRef.current = null;
    if (focusField) {
      focusField();
      return;
    }
    if (stage !== "compose") {
      headingRef.current?.focus();
      return;
    }
    const target = focusAfterComposeRef.current;
    focusAfterComposeRef.current = "title";
    if (target === "title") {
      if (window.matchMedia("(pointer: coarse)").matches) composeFormRef.current?.focus({ preventScroll: true });
      else setFocus("title");
    } else if (target === "submit") {
      submitRef.current?.focus();
      failureRef.current?.scrollIntoView({ block: "nearest" });
    }
  }, [active, draftReady, setFocus, stage]);

  useEffect(() => {
    if (active && failure && stage === "framing") reviewFailureRef.current?.scrollIntoView({ block: "nearest" });
  }, [active, failure, stage]);
}

"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { JourneyAction } from "@/lib/request-journey";
import { Dialog, DialogContent } from "@/components/popup/adaptive-dialog";
import { couldNotOpen, popupCode, usePopupCode } from "@/components/popup/lazy-popup";
import { focusWithoutScroll } from "@/components/popup/focus";
import { Placeholder } from "@/components/loading/placeholder";
import { actionButton } from "./journey-step-actions";
import type { FormProps } from "./request-timeline-forms";
import type { CurrentStep } from "./request-timeline-model";
import { ACTION_LABELS, journeyPopupDescription } from "./request-timeline-model-step-actions";
import type { RequestJourneyView } from "@/lib/data/request-journey";

// The forms, their checks and the date picker load when a Journey popup first opens, or a moment earlier, when the
// pointer or focus reaches one of the step's action buttons after the Activity stream or its More button.
const formsCode = popupCode(() => import("./journey-popup-forms"));
type FormsCode = NonNullable<ReturnType<typeof formsCode.current>>;

/**
 * #277: the one Journey popup, on Lane's adaptive popup (#263): centred on desktop, the bottom panel on a phone. Every
 * Journey action opens its form here, titled with the action's name, while the action is still available on its step.
 * Focus moves to the form's first field and goes back to the action's button on Cancel, Escape or the ×; Escape, the ×
 * and a press outside ask "Discard what you typed?" before dropping typed text. After a save, focus goes to the
 * Activity heading (#721), which stays while the step's buttons after the stream change.
 */
export function JourneyStepForm({
  mode,
  request,
  step,
  views,
  form,
}: {
  mode: JourneyAction | null;
  /** The Request the popup acts on, as saved: the follow-up popup names it under its heading (#563). */
  request: { requestNumber: number; title: string };
  step: Pick<CurrentStep, "actions" | "more"> | null;
  views: RequestJourneyView;
  form: FormProps;
}) {
  const open = mode !== null && !!step && [...step.actions, ...step.more].some((action) => action.action === mode);
  useEffect(() => {
    const ahead = (event: Event) => {
      if (
        event.target instanceof Element &&
        event.target.closest("#activity :is([data-journey-action], [data-journey-more])")
      )
        formsCode.preload();
    };
    document.addEventListener("pointerover", ahead);
    document.addEventListener("focusin", ahead);
    return () => {
      document.removeEventListener("pointerover", ahead);
      document.removeEventListener("focusin", ahead);
    };
  }, []);
  return (
    <JourneyPopup
      action={mode}
      open={open}
      request={request}
      onCancel={form.onCancel}
      returnFocus={actionButton}
      // The action's button may be about to go: the saved step moves on once the journey re-reads.
      focusAfterSave={() => document.getElementById("activity-heading")}
      retry={(shown) => actionButton(shown)?.click()}
    >
      {(code, shown, saved) => (
        <code.JourneyForm
          key={shown}
          action={shown}
          views={views}
          form={{
            ...form,
            onSaved: () => {
              saved();
              form.onSaved();
            },
          }}
        />
      )}
    </JourneyPopup>
  );
}

/**
 * The Journey popup itself, wherever it opens: on the Request page and the list's preview (JourneyStepForm above), and
 * over the Requests list for a follow-up from a row's menu (#565). `returnFocus` is where Cancel, Escape and the × hand
 * focus when what opened the popup is gone; `focusAfterSave` is where a save hands it (without one, as Cancel does).
 * Its forms load the first time one opens; if they can't, the popup closes as Cancel does, and Lane says so.
 */
export function JourneyPopup({
  action,
  open,
  request,
  onCancel,
  returnFocus,
  focusAfterSave,
  retry,
  children,
}: {
  action: JourneyAction | null;
  open: boolean;
  request: { requestNumber: number; title: string };
  onCancel: () => void;
  returnFocus: (action: JourneyAction) => HTMLElement | null;
  focusAfterSave?: () => HTMLElement | null;
  /** Try again, when the forms couldn't load. */
  retry: (action: JourneyAction) => void;
  /** The form, once its code is here. It calls `saved` as its save succeeds. */
  children: (code: FormsCode, action: JourneyAction, saved: () => void) => ReactNode;
}) {
  // The action shown stays while the popup closes, so its content leaves with it.
  const [shown, setShown] = useState(action);
  if (open && action !== shown) setShown(action);
  // Whether this opening ended in a save. Reset as each opening starts: Radix skips its open-focus event when the form
  // has already taken focus. The close handler reads it through a ref: a closing popup keeps the content (and the
  // handler) it had while open, from before the save.
  const [saved, setSaved] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setSaved(false);
  }
  const savedNow = useRef(saved);
  useLayoutEffect(() => {
    savedNow.current = saved;
  });
  const markSaved = useCallback(() => setSaved(true), []);
  // Forms that can't load close the popup, as Cancel does, and Lane says so; Try again opens it again.
  const code = usePopupCode(formsCode, open, () =>
    couldNotOpen(
      "journey",
      (next) => {
        if (!next) onCancel();
      },
      { retry: shown ? () => retry(shown) : null },
    ),
  );
  const description = shown ? journeyPopupDescription(shown, request) : undefined;

  return (
    <Dialog
      guardTypedText
      open={open}
      onOpenChange={(next) => {
        if (!next) onCancel();
      }}
    >
      {shown && (
        <DialogContent
          title={ACTION_LABELS[shown]}
          description={description}
          // Without a line under the heading, the popup has nothing to be described by.
          {...(description ? {} : { "aria-describedby": undefined })}
          data-journey-popup={shown}
          returnFocus={() => returnFocus(shown)}
          onCloseAutoFocus={(event) => {
            if (!savedNow.current || !focusAfterSave) return;
            event.preventDefault();
            focusWithoutScroll(focusAfterSave());
          }}
        >
          {code ? children(code, shown, markSaved) : <Placeholder label="Loading form" lines={4} />}
        </DialogContent>
      )}
    </Dialog>
  );
}

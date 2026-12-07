"use client";

import { InfoIcon } from "lucide-react";
import { Alert } from "@/components/arc/alert/alert";
import type { RequestInput } from "@/lib/request-schema";
import styles from "./intake-form.module.css";
import { OFFLINE_LINE } from "@/lib/failure-messages";
import { useOffline } from "@/lib/connection-status";
import { earlierDraftFields } from "./intake-form-model";

export function EarlierDraftDetails({
  values,
  error,
}: {
  values: Pick<RequestInput, (typeof earlierDraftFields)[number]["name"]>;
  error?: string;
}) {
  const details = earlierDraftFields.filter(({ name }) => values[name]);
  if (!details.length && !error) return null;

  return (
    <section
      id="intake-earlier-details"
      aria-labelledby="intake-earlier-details-heading"
      tabIndex={-1}
      className="space-y-3 border-t pt-4"
    >
      <div className="space-y-1">
        <h2 id="intake-earlier-details-heading" className="text-sm font-medium">
          Details from your earlier draft
        </h2>
        <p className="text-sm text-muted-foreground">These details will be included with your Request.</p>
      </div>
      <dl className="grid gap-4 text-sm sm:grid-cols-2">
        {details.map(({ name, label }) => (
          <div key={name} className="min-w-0 space-y-1">
            <dt className="font-medium">{label}</dt>
            <dd className="whitespace-pre-wrap break-words text-muted-foreground">{values[name]}</dd>
          </div>
        ))}
      </dl>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}

/** #217: one line of the first-run guide, beside the part of the composer it explains. #285 (C25): it reads as a hint,
 * muted with an info icon, across the form's full width. */
export function FirstRunHint({ children }: { children: React.ReactNode }) {
  return (
    <p className={styles.hint} data-first-run-hint="">
      <InfoIcon data-icon-size="sm" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

/** #285 (C1): the app frame's offline line, at the top of the composer, which covers the frame while it is open. */
export function ComposerOfflineLine() {
  return <Alert open={useOffline()} tone="warning" title={OFFLINE_LINE} />;
}

export function IntakeNotice({
  error = false,
  attention = false,
  title,
  children,
}: {
  error?: boolean;
  attention?: boolean;
  title?: string;
  children: React.ReactNode;
}) {
  // The restored-draft notice is not a live region. It arrives with its text
  // while focus moves, which NVDA and JAWS often skip, so the composer's
  // always-mounted live region says the restore once instead.
  return (
    <Alert
      tone={error ? "danger" : attention ? "warning" : "info"}
      role={attention ? "note" : undefined}
      title={title ?? (error ? "Action needed" : attention ? "Draft restored" : "Request update")}
    >
      {children}
    </Alert>
  );
}

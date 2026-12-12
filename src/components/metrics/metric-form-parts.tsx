import { useState } from "react";
import { Button } from "@/components/arc/button/button";
import { metricUnitName, type MetricChoice } from "@/lib/metric-definition-rules";
import type { MetricDefinitionValues, MetricFormResult } from "./metric-definition-form";
import styles from "./metric-definition-form.module.css";

/**
 * What the one-page Add (#528) and a Standard metric's questions (#529) share: the definition the library already has
 * under the name, or the counting line Lane will save; the note; and the actions bar (Cancel and the save). On a phone
 * the bar must stay the form's last child: the metric popup pins it.
 */
export function NameOutcome({ known, howCounted }: { known: MetricChoice | null; howCounted: string | null }) {
  if (known)
    return (
      <div className={styles.known} role="status">
        <strong>Your team already measures this.</strong>
        <span>
          {known.name} · {metricUnitName(known.unit)}
        </span>
        {known.howCounted && <span>{known.howCounted}</span>}
      </div>
    );
  if (!howCounted) return null;
  return (
    <section className={styles.savedDefinition} aria-label="Definition preview">
      <strong>Your team will measure</strong>
      <p>{howCounted}</p>
    </section>
  );
}

/**
 * Saving, as both forms do once their own answers check out: pending while `onSubmit` runs (and told to
 * `onPendingChange`), then `onSaved`, or the refusal shown, with a refused name handed to `onNameRefused`. A throw
 * keeps the answers and says so. What is sent is the form's: the one-page Add sends the definition, a Standard metric
 * its answers.
 */
export function useMetricSave<Values = MetricDefinitionValues>(
  {
    onSubmit,
    onSaved,
    onPendingChange,
  }: {
    onSubmit: (values: Values) => Promise<MetricFormResult>;
    onSaved?: () => void;
    onPendingChange?: (pending: boolean) => void;
  },
  onNameRefused: (message: string) => void,
) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function save(values: Values) {
    setPending(true);
    onPendingChange?.(true);
    setError("");
    try {
      const saved = await onSubmit(values);
      if ("error" in saved) {
        setError(saved.error);
        if (saved.fields?.name) onNameRefused(saved.fields.name);
      } else onSaved?.();
    } catch {
      setError("The metric couldn’t be saved. Your answers are still here. Try again.");
    } finally {
      setPending(false);
      onPendingChange?.(false);
    }
  }
  return { pending, error, save };
}

export function NumbersLaterNote() {
  return (
    <p className={styles.note}>
      You don’t need any numbers yet. You’ll enter them on the Request. Lane doesn’t collect them for you.
    </p>
  );
}

export function MetricFormActions({
  pending,
  submitLabel,
  onCancel,
}: {
  pending: boolean;
  submitLabel: string;
  onCancel: () => void;
}) {
  return (
    <div className={styles.actions}>
      <Button type="button" variant="secondary" disabled={pending} onClick={onCancel}>
        Cancel
      </Button>
      <Button type="submit" loading={pending}>
        {submitLabel}
      </Button>
    </div>
  );
}

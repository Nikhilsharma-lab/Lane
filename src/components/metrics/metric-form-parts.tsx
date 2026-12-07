import { Button } from "@/components/arc/button/button";
import { metricUnitName, type MetricChoice } from "@/lib/metric-definition-rules";
import styles from "./metric-definition-form.module.css";

/**
 * What the one-page Add (#528) and a Standard metric's questions (#529) share: the definition the library already has
 * under the name, or the counting line Lane will save; the note; and the actions bar (Back where the view opened from
 * a list in Settings, Cancel, and the save). On a phone the bar must stay the form's last child: the metric popup pins it.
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
  onBack,
  onCancel,
}: {
  pending: boolean;
  submitLabel: string;
  onBack?: () => void;
  onCancel: () => void;
}) {
  return (
    <div className={styles.actions}>
      {onBack && (
        <Button type="button" variant="ghost" className={styles.back} disabled={pending} onClick={onBack}>
          Back
        </Button>
      )}
      <Button type="button" variant="secondary" disabled={pending} onClick={onCancel}>
        Cancel
      </Button>
      <Button type="submit" loading={pending}>
        {submitLabel}
      </Button>
    </div>
  );
}

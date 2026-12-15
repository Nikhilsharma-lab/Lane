import type { HTMLAttributes, ReactNode } from "react";
import { Alert } from "@/components/arc/alert/alert";
import { Button } from "@/components/arc/button/button";
import { TRY_AGAIN } from "@/lib/failure-messages";
import styles from "./settings.module.css";

const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ");

/**
 * #287 (D23, D31): one bordered row group in a Settings section, following the Arc Pro `settings-page` block's
 * Group on Lane tokens. An optional small label (and a line under it), then the rows and any content under them,
 * each set apart by a hairline. There is no footer: what a footer said is a row's hint, or it is gone. An optional
 * `action` (one button for the whole group, such as Custom metrics' "Add metric") sits at the end of the label's line.
 */
export function SettingsGroup({
  label,
  labelId,
  description,
  action,
  children,
  className,
  as: Tag = "section",
  ...props
}: {
  /** The small group label, smaller than the section heading (with a count beside it, for a list). */
  label?: ReactNode;
  /** The label's id: it names the group, or a form around it. */
  labelId?: string;
  /** A line under the label, for what the whole group is about. */
  description?: ReactNode;
  /** One action for the whole group, at the end of the label's line. */
  action?: ReactNode;
  children: ReactNode;
  /** `div` inside a form the label already names, so the page doesn't get two landmarks with one name. */
  as?: "section" | "div";
} & Omit<HTMLAttributes<HTMLElement>, "children">) {
  const heading = (
    <>
      {label && <h3 id={labelId}>{label}</h3>}
      {description && <p>{description}</p>}
    </>
  );
  return (
    <Tag
      {...props}
      className={cx(styles.group, className)}
      aria-labelledby={Tag === "section" && label && labelId ? labelId : props["aria-labelledby"]}
    >
      {(label || description) && (
        <header className={cx(styles.groupHead, !!action && styles.groupHeadWithAction)}>
          {action ? (
            <>
              <div className={styles.groupHeadText}>{heading}</div>
              <div className={styles.groupAction}>{action}</div>
            </>
          ) : (
            heading
          )}
        </header>
      )}
      <div className={styles.groupBox}>{children}</div>
    </Tag>
  );
}

/**
 * One row of a group: its label and hint on the left, its control (a button, a select, or a value) on the right.
 * `leading` sits before the label (an avatar). `children` sit under the hint. With `id`, search can land on the row.
 * At 480px and narrower the control moves under the label, except in a `switch` row (#624), whose switch stays on
 * the right, as in a phone's own settings.
 */
export function SettingsRow({
  label,
  hint,
  control,
  leading,
  children,
  id,
  as: Tag = "div",
  variant,
  className,
}: {
  label: ReactNode;
  hint?: ReactNode;
  control?: ReactNode;
  leading?: ReactNode;
  children?: ReactNode;
  id?: string;
  /** `li` inside a `SettingsRowList`. */
  as?: "div" | "li";
  /** `switch`: the control is a switch, which stays on the row's right at any width. */
  variant?: "switch";
  className?: string;
}) {
  return (
    <Tag
      id={id}
      tabIndex={id ? -1 : undefined}
      className={cx(
        styles.groupRow,
        !!leading && styles.groupRowLeading,
        variant === "switch" && styles.switchRow,
        className,
      )}
    >
      {leading}
      <div className={styles.rowText}>
        <strong className={styles.rowLabel}>{label}</strong>
        {hint && <p className={styles.rowHint}>{hint}</p>}
        {children}
      </div>
      {control !== undefined && control !== null && control !== false && (
        <div className={styles.rowControl}>{control}</div>
      )}
    </Tag>
  );
}

/** A list of rows (people, invitations, invoices), named for assistive technology. Its rows are `SettingsRow as="li"`. */
export function SettingsRowList({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ul className={styles.groupList} aria-label={label}>
      {children}
    </ul>
  );
}

/** Content under the rows: alerts, forms, lists and longer text, padded like a row. */
export function SettingsBlock({
  children,
  className,
  ...props
}: { children: ReactNode } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...props} className={cx(styles.groupBlock, className)}>
      {children}
    </div>
  );
}

/** A row's failed change, under its hint: what went wrong (`children` for more), and Try again, which sends it once more. */
export function SettingsRowFailure({
  title,
  children,
  onRetry,
}: {
  title: string;
  children?: ReactNode;
  onRetry: () => void;
}) {
  return (
    <div className={styles.rowFailure}>
      <Alert role="alert" tone="danger" title={title}>
        {children}
      </Alert>
      <Button variant="secondary" size="sm" onClick={onRetry}>
        {TRY_AGAIN}
      </Button>
    </div>
  );
}

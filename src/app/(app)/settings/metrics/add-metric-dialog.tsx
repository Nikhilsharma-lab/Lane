"use client";

import { useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { Plus } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import type { MetricFormResult } from "@/components/metrics/metric-definition-form";
import { Dialog, DialogContent, DialogTrigger } from "@/components/popup/adaptive-dialog";
import { callAction } from "@/lib/action-call";
import { standardMetric, suggestedStandardName, type StandardMetricKey } from "@/lib/standard-metrics";
import { addMetricDefinition, addStandardMetricDefinition } from "./actions";
import styles from "./metrics.module.css";

const Loading = () => <p role="status">Loading metric setup…</p>;
const GuidedMetricForm = dynamic(
  () => import("@/components/metrics/guided-metric-form").then((module) => module.GuidedMetricForm),
  { loading: Loading },
);
const StandardMetricForm = dynamic(
  () => import("@/components/metrics/standard-metric-form").then((module) => module.StandardMetricForm),
  { loading: Loading },
);

type Form = (props: {
  /** Waits for `saving`; once saved, the status line names `name`. */
  onSubmit: (saving: Promise<MetricFormResult>, name: string) => Promise<MetricFormResult>;
  onPendingChange: (pending: boolean) => void;
  onCancel: () => void;
  onSaved: () => void;
}) => ReactNode;

/**
 * The dialog both adds open (#197): its trigger, then a form that saves through the library's actions. The new
 * definition appears under Custom metrics once saved, a status line says so, and focus returns to the trigger. A name
 * the library already has is refused here, as before: "Use this metric" belongs to the metric popup.
 */
function AddDialog({ title, trigger, form }: { title: string; trigger: ReactNode; form: Form }) {
  const [open, setOpen] = useState(false);
  const [added, setAdded] = useState("");
  const [pending, setPending] = useState(false);
  return (
    <>
      <Dialog
        guardTypedText
        dismissible={!pending}
        open={open}
        onOpenChange={(next) => {
          if (pending) return;
          setOpen(next);
          if (next) setAdded("");
        }}
      >
        <DialogTrigger asChild>{trigger}</DialogTrigger>
        <DialogContent
          className={styles.createDialog}
          title={title}
          description="Define it once so your team can reuse it on Requests."
        >
          {form({
            onPendingChange: setPending,
            onCancel: () => setOpen(false),
            onSaved: () => setOpen(false),
            onSubmit: async (saving, name) => {
              const result = await saving;
              if ("ok" in result) setAdded(`Added ${name.trim()}.`);
              return result;
            },
          })}
        </DialogContent>
      </Dialog>
      <span className="sr-only" role="status">
        {added}
      </span>
    </>
  );
}

/** Custom metrics' "Add metric" (Admins only, 2026-12-12): straight to "Describe your own", the one-page Add (#528). */
export function AddMetricDialog({ orgId }: { orgId: string }) {
  return (
    <AddDialog
      title="Add metric"
      trigger={
        <Button>
          <Plus data-icon-size="sm" aria-hidden="true" />
          Add metric
        </Button>
      }
      form={({ onSubmit, ...props }) => (
        <GuidedMetricForm
          {...props}
          onSubmit={(values) =>
            onSubmit(
              callAction(() => addMetricDefinition(values, { orgId })),
              values.name,
            )
          }
        />
      )}
    />
  );
}

/**
 * A Standard metric's Add (Members and Admins): its questions (#529), saved as an ordinary Metric definition under
 * Custom metrics. Nothing records which Standard metric it came from.
 */
export function AddStandardMetricDialog({ orgId, metricKey }: { orgId: string; metricKey: StandardMetricKey }) {
  const metric = standardMetric(metricKey);
  return (
    <AddDialog
      title={metric.name}
      trigger={
        <Button variant="secondary" size="sm">
          Add<span className="sr-only"> {metric.name}</span>
        </Button>
      }
      form={({ onSubmit, ...props }) => (
        <StandardMetricForm
          {...props}
          metric={metric}
          onSubmit={(answers) =>
            onSubmit(
              callAction(() => addStandardMetricDefinition(answers, { orgId })),
              answers.name ?? suggestedStandardName(metric, answers.answers),
            )
          }
        />
      )}
    />
  );
}

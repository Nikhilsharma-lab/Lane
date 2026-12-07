"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { Plus } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/popup/adaptive-dialog";
import { callAction } from "@/lib/action-call";
import { addMetricDefinition } from "./actions";
import styles from "./metrics.module.css";

const AddMetricStart = dynamic(
  () => import("@/components/metrics/add-metric-start").then((module) => module.AddMetricStart),
  { loading: () => <p role="status">Loading metric setup…</p> },
);

/**
 * "Add metric" and its dialog (#197). It opens on the Standard metrics, then "Describe your own" (#529). The new
 * definition appears in the list once saved; focus returns to the button. A name the library already has is refused
 * here, as before: "Use this metric" belongs to the metric popup, where there is something to pick.
 */
export function AddMetricDialog({ orgId }: { orgId: string }) {
  const [open, setOpen] = useState(false);
  const [added, setAdded] = useState("");
  const [pending, setPending] = useState(false);
  const [title, setTitle] = useState<string | null>(null);
  return (
    <>
      <Dialog
        guardTypedText
        dismissible={!pending}
        open={open}
        onOpenChange={(next) => {
          if (pending) return;
          setOpen(next);
          if (next) {
            setAdded("");
            setTitle(null);
          }
        }}
      >
        <DialogTrigger asChild>
          <Button>
            <Plus data-icon-size="sm" aria-hidden="true" />
            Add metric
          </Button>
        </DialogTrigger>
        <DialogContent
          className={styles.createDialog}
          title={title ?? "Add metric"}
          description="Define it once so your team can reuse it on Requests."
        >
          <AddMetricStart
            onPendingChange={setPending}
            onView={(metric) => setTitle(metric?.name ?? null)}
            onCancel={() => setOpen(false)}
            onSubmit={async (values) => {
              const result = await callAction(() => addMetricDefinition(values, { orgId }));
              if ("ok" in result) setAdded(`Added ${values.name.trim()}.`);
              return result;
            }}
            onSaved={() => setOpen(false)}
          />
        </DialogContent>
      </Dialog>
      <span className="sr-only" role="status">
        {added}
      </span>
    </>
  );
}

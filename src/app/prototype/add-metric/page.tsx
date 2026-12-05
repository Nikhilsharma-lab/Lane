// PROTOTYPE (#495), throwaway: what should Add metric look like for a beginner? Four Add views, switchable via
// `?variant=A|B|C|D`, in the metric popup over the Request form or in Settings → Metrics. Lives on
// `prototype/add-metric-beginner` only; never merged. No database or server calls: the library is in memory.
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { AddMetricPrototype } from "./prototype";

export const metadata = { title: "Prototype: Add metric" };

export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense>
      <AddMetricPrototype />
    </Suspense>
  );
}

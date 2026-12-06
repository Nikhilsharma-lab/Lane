// PROTOTYPE (#510), throwaway: how the "Standard metrics" section of Settings → Metrics looks, and whether a
// switched-off Standard metric also leaves Settings' "Add metric" list. Three shapes via `?variant=A|B|C`. Lives on
// `prototype/standard-metric-switches` only; never merged. No database or server calls.
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { StandardMetricsPrototype } from "./prototype";

export const metadata = { title: "Prototype: Standard metrics" };

export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense>
      <StandardMetricsPrototype />
    </Suspense>
  );
}

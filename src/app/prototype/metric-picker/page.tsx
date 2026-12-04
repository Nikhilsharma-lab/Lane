// PROTOTYPE (#492), throwaway: should the metric picker open as a popup over the Request form? Four shapes for
// choosing a metric, switchable via `?variant=A|B|C|D`, inside a stand-in for the New Request composer. Lives on
// `prototype/metric-picker-popup` only; never merged. No database or server calls: the library is in memory.
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { MetricPickerPrototype } from "./prototype";

export const metadata = { title: "Prototype: metric picker" };

export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense>
      <MetricPickerPrototype />
    </Suspense>
  );
}

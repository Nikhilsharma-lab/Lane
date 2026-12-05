// PROTOTYPE (#505), throwaway: how does the metric popup behave on a phone? Four shapes, switchable via `?variant=A|B|C|D`,
// over the New Request form as a phone sheet. Lives on `prototype/metric-popup-phone` only; never merged. No database or
// server calls: the library is in memory.
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { PhonePrototype } from "./prototype";

export const metadata = { title: "Prototype: metric popup on a phone" };

export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense>
      <PhonePrototype />
    </Suspense>
  );
}

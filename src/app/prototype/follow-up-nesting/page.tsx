// PROTOTYPE (#555), throwaway: how a Follow-up Request sits under its Original Request on the Requests list. Four
// shapes, switchable via `?variant=A|B|C|D`, on a stand-in list that reuses the real row styles. Lives on
// `prototype/follow-up-nesting` only; never merged. No database or server calls: the rows are in memory.
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { FollowUpNestingPrototype } from "./prototype";

export const metadata = { title: "Prototype: follow-up nesting" };

export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense>
      <FollowUpNestingPrototype />
    </Suspense>
  );
}

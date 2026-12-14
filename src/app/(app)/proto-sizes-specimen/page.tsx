// PROTOTYPE (#618), throwaway: Arc's controls at the picked sizes, the size names and the spacing derivation.
// Never merge; never deploy.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Specimen } from "./specimen";

export const metadata: Metadata = { title: "Sizes specimen" };

export default function SizesSpecimen() {
  if (process.env.NODE_ENV === "production" && process.env.LANE_E2E_LOCAL_DATABASE !== "1") notFound();
  return <Specimen />;
}

// PROTOTYPE (#617), throwaway: Arc's controls, alerts, badges and the seven tones in one page, plus the contrast pairs
// measured from what the browser paints. Opened inside /proto-colours. Never merge; never deploy.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Specimen } from "./specimen";

export const metadata: Metadata = { title: "Colours specimen" };

export default function ColoursSpecimen() {
  if (process.env.NODE_ENV === "production" && process.env.LANE_E2E_LOCAL_DATABASE !== "1") notFound();
  return <Specimen />;
}

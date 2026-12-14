"use client";
// PROTOTYPE (#617), throwaway: loads the colour picker in the browser only, so it can read this browser's last choice
// as it starts. Mounted from the root layout's fenced block.
import dynamic from "next/dynamic";

export const ProtoColoursMount = dynamic(() => import("./harness").then((m) => m.ProtoColours), { ssr: false });

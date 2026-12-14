"use client";
// PROTOTYPE (#618), throwaway: loads the sizes picker in the browser only, so it can read this browser's last choice
// as it starts. Mounted from the root layout's fenced block.
import dynamic from "next/dynamic";

export const ProtoSizesMount = dynamic(() => import("./harness").then((m) => m.ProtoSizes), { ssr: false });

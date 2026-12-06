"use client";
// PROTOTYPE (#510), throwaway: which Standard metrics this person has switched off, and whether Settings → Metrics'
// "Add metric" list leaves them out too (?addlist=hide) or keeps all seven (?addlist=keep). In memory only.

import { createContext, useContext } from "react";

export type AddList = "hide" | "keep";
export type Hidden = { off: ReadonlySet<string>; addList: AddList };

export const HiddenStandards = createContext<Hidden>({ off: new Set(), addList: "keep" });
export const useHiddenStandards = () => useContext(HiddenStandards);

"use client";
// PROTOTYPE (#688), throwaway: the reading column's directions, mounted in place in RequestDetailView (the preview and
// the Request page draw the same column). In place, not on a /proto route: the column's Journey, forms, pickup rules
// and pending comments hang on the live Request and the reader's role, which a fake route would only imitate.
// Never merge, never deploy. NOT THE FINAL UI: the chosen direction is rebuilt from Arc's components in the spec.
import "./proto.css";
import type { ReactNode } from "react";
import type { RequestComment, RequestDetail } from "../detail-view";
import { useProto688 } from "./variant";
import { Proto689Picker } from "../proto-689/picker";
import { OneThread } from "./one-thread";
import { StandsFirst } from "./stands-first";
import { TabsColumn } from "./tabs";

/** What the server already rendered for the column, handed to each direction to rank. */
export type ColumnParts = {
  request: RequestDetail;
  comments: RequestComment[];
  peek: boolean;
  title: ReactNode;
  problem: ReactNode;
  goal: ReactNode;
  noImpact: ReactNode;
  prd: ReactNode;
  iterations: ReactNode;
  files: ReactNode;
  design: ReactNode;
  commentForm: ReactNode;
};

export function Proto688Column({ baseline, ...parts }: ColumnParts & { baseline: ReactNode }) {
  const variant = useProto688();
  return (
    <>
      {/* PROTO-689: #689's picker owns the keys, mounted with the column so it shows while the panel is folded. */}
      <Proto689Picker />
      {variant === 1 ? (
        baseline
      ) : (
        <div className="proto688" data-direction={variant}>
          {variant === 2 && <OneThread key={parts.request.id} {...parts} />}
          {variant === 3 && <StandsFirst key={parts.request.id} {...parts} />}
          {variant === 4 && <TabsColumn key={parts.request.id} {...parts} />}
        </div>
      )}
    </>
  );
}

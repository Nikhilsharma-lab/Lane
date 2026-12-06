"use client";
// Adapted from licensed Arc Pro search-results (https://uiarc.dev).
// Arc Pro source is licensed for Lane, not for redistribution outside this app.

import { useWorkspaceLabels } from "@/components/requests/workspace-labels";

function useLabelOptions() {
  const { labels } = useWorkspaceLabels();
  return [
    ...labels.map((label) => ({ value: label.id, label: label.name, colour: label.colour })),
    { value: "none", label: "No labels", colour: "grey" as const },
  ];
}

export { useLabelOptions };

import { CornerLeftUp } from "lucide-react";
import type { ContextMenuItem } from "@/components/arc/context-menu/context-menu";

/**
 * #562 (Nikhil, 2026-12-10): "Go to LAN-n", the keyboard's way to the "Follow-up of LAN-n" button's jump, on exactly
 * the rows that show the button (`goTo` null elsewhere). It sits with the follow-up item: after Create follow-up
 * Request, or, where the row offers none (a Viewer's menu, one the follow-up rule leaves it off), in its own section
 * before Copy.
 */
export function withGoToOriginal(
  items: ContextMenuItem[],
  goTo: { code: string; show: () => void } | null,
): ContextMenuItem[] {
  if (!goTo) return items;
  const item: ContextMenuItem = {
    id: "go-to-original",
    label: `Go to ${goTo.code}`,
    icon: <CornerLeftUp />,
    onSelect: goTo.show,
  };
  const followUp = items.findIndex((entry) => entry.id === "follow-up");
  if (followUp >= 0) return [...items.slice(0, followUp + 1), item, ...items.slice(followUp + 1)];
  const copy = items.findIndex((entry) => entry.id === "copy");
  const at = copy < 0 ? items.length : copy;
  return [
    ...items.slice(0, at),
    { ...item, separatorBefore: true },
    ...items.slice(at).map((entry, index) => (index === 0 ? { ...entry, separatorBefore: true } : entry)),
  ];
}

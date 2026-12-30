"use client";

import { useEffect, useState, type ReactNode, type RefObject } from "react";
import { Bell, BellOff, ChevronDown, ChevronUp, Ellipsis, Hash, Link2, Maximize2, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { DropdownMenu, type DropdownItem } from "@/components/arc/dropdown-menu/dropdown-menu";
import { useDetailRequest } from "./detail-context";
import { useDetailSequence } from "./detail-sequence";
import type { Subscription } from "./subscribe-button";
import { requestLink, useCopy } from "./use-copy";
import styles from "./detail.module.css";

/**
 * Whether the bar's stylesheet has hidden `target` at this width: More actions then holds what it would have done.
 * The stylesheet stays the one place that decides; this only reads it, on every change of the bar's size.
 */
export function useHiddenByBar(target: RefObject<HTMLElement | null>) {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const element = target.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setHidden(element.getClientRects().length === 0));
    observer.observe(element);
    const bar = element.closest('[data-slot="page-strip"]');
    if (bar) observer.observe(bar);
    return () => observer.disconnect();
  }, [target]);
  return hidden;
}

/**
 * The bar's unseen controls (#718): Edit Request and Delete keep their own dialogs, and the preview's Open full page
 * keeps its link and the list's order. More actions presses them, so each opens its one dialog or page, and a dialog
 * hands focus back to More actions when it closes.
 */
export function BarHiddenControls({ children, ref }: { children: ReactNode; ref: RefObject<HTMLSpanElement | null> }) {
  return (
    <span ref={ref} className={styles.barEdit} data-detail-bar-edit="">
      {children}
    </span>
  );
}

/**
 * #718 (spec #715): one More actions menu at every width. Copy link and Copy code, Open full page in the preview, then
 * Edit Request and Delete Request apart, last and destructive, for whoever may change the Open Request (today's rule).
 * #696: where the bar folds Subscribe or the stepper (phones, a narrow preview), they are here too.
 */
export function BarMoreActions({
  controls,
  editable,
  openFullPage = false,
  subscription,
  subscribeFolded,
  sequenceFolded = false,
}: {
  /** Where the bar keeps Edit Request, Delete and Open full page unseen. */
  controls: RefObject<HTMLSpanElement | null>;
  editable: boolean;
  openFullPage?: boolean;
  subscription: Subscription;
  subscribeFolded: boolean;
  sequenceFolded?: boolean;
}) {
  const { request, code } = useDetailRequest();
  const { position, go } = useDetailSequence(request.id);
  const copy = useCopy();
  const press = (selector: string) => () => controls.current?.querySelector<HTMLElement>(selector)?.click();
  const neighbours: DropdownItem[] = sequenceFolded
    ? [
        ...(position?.previousId
          ? [{ label: "Previous Request", icon: <ChevronUp />, onSelect: () => void go("previous") }]
          : []),
        ...(position?.nextId
          ? [{ label: "Next Request", icon: <ChevronDown />, onSelect: () => void go("next") }]
          : []),
      ]
    : [];
  const items: DropdownItem[] = [
    { label: "Copy link", icon: <Link2 />, onSelect: () => void copy(requestLink(request.id), "Link copied.") },
    ...(code ? [{ label: "Copy code", icon: <Hash />, onSelect: () => void copy(code, `${code} copied.`) }] : []),
    ...(openFullPage
      ? [{ label: "Open full page", icon: <Maximize2 />, onSelect: press("[data-request-peek-open]") }]
      : []),
    ...(subscribeFolded
      ? [
          {
            label: subscription.subscribed ? "Unsubscribe" : "Subscribe",
            icon: subscription.subscribed ? <BellOff /> : <Bell />,
            separatorBefore: true,
            onSelect: subscription.toggle,
          },
        ]
      : []),
    ...neighbours.map((item, index) => ({ ...item, separatorBefore: index === 0 })),
    ...(editable
      ? [
          {
            label: "Edit Request",
            icon: <Pencil />,
            separatorBefore: true,
            onSelect: press('[aria-label="Edit Request"]'),
          },
          {
            label: "Delete Request",
            icon: <Trash2 />,
            destructive: true,
            separatorBefore: true,
            onSelect: press('[aria-label="Delete Request"]'),
          },
        ]
      : []),
  ];
  return (
    <DropdownMenu
      label="More actions"
      items={items}
      trigger={
        <Button variant="ghost" size="sm" morph="plain" className={styles.iconButton} aria-label="More actions">
          <Ellipsis strokeWidth={1.75} aria-hidden="true" />
        </Button>
      }
    />
  );
}

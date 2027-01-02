"use client";

import { useRef, type ReactElement, type ReactNode } from "react";
import { Bell, BellOff, Ellipsis, Hash, Link2, Maximize2, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { DropdownMenu, type DropdownItem } from "@/components/arc/dropdown-menu/dropdown-menu";
import { useDetailRequest } from "./detail-context";
import type { Subscription } from "./subscribe-button";
import { requestLink, useCopy } from "./use-copy";
import styles from "./detail.module.css";

type EditName = "Edit Request" | "Delete Request";

/**
 * A control the bar acts through, in the Request `from` belongs to: Edit Request's and Delete's hidden triggers, the
 * PRD section's button, the step's actions after the Activity stream. Null while it isn't there.
 */
export function controlIn(from: Element | null, selector: string) {
  return from?.closest("[data-detail]")?.querySelector<HTMLElement>(selector) ?? null;
}

/** Presses Edit Request's or Delete's own trigger in the Request `from` belongs to, so it opens its one dialog. */
export function pressEdit(from: Element | null, name: EditName) {
  controlIn(from, `[data-detail-edit] [aria-label="${name}"]`)?.click();
}

/** Edit Request and Delete, under today's rule (an Open Request's creator, or an Admin): their dialogs' triggers,
 * never shown. More actions presses them. Outside the bar, so the bar holds only what a person sees in it. */
export function HiddenEdit({ editAction }: { editAction?: ReactNode }) {
  if (!editAction) return null;
  return (
    <span className={styles.hiddenEdit} data-detail-edit="">
      {editAction}
    </span>
  );
}

export const menuIcon = (Icon: typeof Link2) => <Icon strokeWidth={1.75} />;

/** Subscribe or Unsubscribe, for a bar too narrow to show its button (#696). */
export const subscribeItem = (subscription: Subscription): DropdownItem => ({
  label: subscription.subscribed ? "Unsubscribe" : "Subscribe",
  icon: menuIcon(subscription.subscribed ? BellOff : Bell),
  separatorBefore: true,
  onSelect: subscription.toggle,
});

/**
 * #718 (spec #715): the bar's one More actions menu: Copy link, Copy code, Open full page (the preview's), then Edit
 * Request, then Delete Request, last and apart in the destructive style. `items(folded)` puts what a narrow bar folds
 * (#696: Subscribe, and on a phone Previous and Next Request) after the copies.
 */
export function useMoreActions({
  editable,
  fullPage,
}: {
  /** The Request holds Edit Request and Delete (HiddenEdit). */
  editable: boolean;
  /** The preview's Open full page: a real link, so a modified click opens a new tab. */
  fullPage?: ReactElement<{ children?: ReactNode }>;
}) {
  const { request, code } = useDetailRequest();
  const copy = useCopy();
  // Edit Request and Delete open once the menu has closed and handed focus back to More actions: a dialog opened from
  // the item itself lost focus to that hand-back as the menu left, which blurred a field mid-typing.
  const queued = useRef<EditName | null>(null);
  const press = (name: EditName) => () => {
    queued.current = name;
  };
  const afterClose = () => {
    const name = queued.current;
    queued.current = null;
    if (name) pressEdit(document.querySelector(`[data-detail][data-request-id="${CSS.escape(request.id)}"]`), name);
  };
  const items = (folded: DropdownItem[] = []): DropdownItem[] => [
    { label: "Copy link", icon: menuIcon(Link2), onSelect: () => void copy(requestLink(request.id), "Link copied.") },
    ...(code ? [{ label: "Copy code", icon: menuIcon(Hash), onSelect: () => void copy(code, `${code} copied.`) }] : []),
    ...(fullPage ? [{ label: "Open full page", icon: menuIcon(Maximize2), link: fullPage }] : []),
    ...folded,
    ...(editable
      ? [
          { label: "Edit Request", icon: menuIcon(Pencil), separatorBefore: true, onSelect: press("Edit Request") },
          {
            label: "Delete Request",
            icon: menuIcon(Trash2),
            separatorBefore: true,
            destructive: true,
            onSelect: press("Delete Request"),
          },
        ]
      : []),
  ];
  return { items, afterClose };
}

export function MoreActions({ items, afterClose }: { items: DropdownItem[]; afterClose: () => void }) {
  return (
    <DropdownMenu
      label="More actions"
      items={items}
      onCloseAutoFocus={afterClose}
      trigger={
        <Button variant="ghost" size="sm" morph="plain" className={styles.iconButton} aria-label="More actions">
          <Ellipsis strokeWidth={1.75} aria-hidden="true" />
        </Button>
      }
    />
  );
}

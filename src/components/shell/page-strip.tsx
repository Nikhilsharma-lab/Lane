"use client";

import { createContext, useContext, useEffect, useRef, type ElementType, type ReactNode } from "react";
import styles from "./page-strip.module.css";

/** One ancestor in the strip's trail. */
export type PageStripCrumb = { label: string; href: string };
type PageStripFrame = {
  trail: readonly PageStripCrumb[];
  expand: ReactNode;
  /** The shell's client link (next/link) for the trail. */
  link: ElementType<{ href: string; title: string; children: ReactNode }>;
};

const PageStripContext = createContext<PageStripFrame | null>(null);

/** The shell supplies the trail, its link component and the expand control, so
 * this file depends only on React and its CSS module. The root boundaries render
 * the strip with no provider (no trail, no expand control) and so never ship a
 * copy of next/link or the shell in every route's first load. */
export function PageStripProvider({ value, children }: { value: PageStripFrame; children: ReactNode }) {
  return <PageStripContext value={value}>{children}</PageStripContext>;
}

/**
 * #696: a crumb squeezed to less than two letters' room is marked, and the stylesheet hides it, so the trail never
 * shows a sliver of a name and Tab never lands on a link nobody can see. Hiding keeps its box, so the mark can't flip.
 */
function useSqueezedCrumbs(crumbs: number) {
  const trailRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const list = trailRef.current;
    if (!list || typeof ResizeObserver === "undefined") return;
    const ancestors = [...list.querySelectorAll<HTMLElement>("li:not([aria-current])")];
    const observer = new ResizeObserver(() => {
      for (const crumb of ancestors) {
        const link = crumb.firstElementChild;
        if (!link) continue;
        const letters = Number.parseFloat(getComputedStyle(link).fontSize) * 2;
        crumb.toggleAttribute("data-squeezed", link.scrollWidth > link.clientWidth && link.clientWidth < letters);
      }
    });
    for (const crumb of ancestors) observer.observe(crumb);
    return () => observer.disconnect();
  }, [crumbs]);
  return trailRef;
}

export interface PageStripProps {
  /** The current page. A string, except in skeletons, which pass an Arc Skeleton while the name is unknown. */
  title: ReactNode;
  /** Renders the title as the page h1 (list, ProjectUnavailable, error and not-found frames). Pages whose h1 is in the content leave it off. */
  heading?: boolean;
  /** One quiet line after the title, hidden at 640px and below (a saved view's changed filters). */
  note?: string;
  /** Before the crumbs: a back or close link (Request detail). */
  leading?: ReactNode;
  /** After the title: Request detail's title once its heading scrolls out of view (#635). */
  aside?: ReactNode;
  /** Right-aligned before the action: small buttons and read-only state. */
  tools?: ReactNode;
  /** The one action slot: one filled Button or link, or one quiet line saying who owes the next step (2.5). */
  action?: ReactNode;
  /** An Arc DropdownMenu. Pass it only when it has items; nothing renders otherwise. */
  overflow?: ReactNode;
  /** Replaces the shell's last ancestor (Request detail names the Request's own Project). null drops it. Omit to keep the shell trail. */
  parent?: PageStripCrumb | null;
  /** At 640px and below, show only the current crumb. Request detail's leading back link stands in for the rest. */
  compactTrail?: boolean;
}

/** Plan item 2.0: each page owns one 44px strip. Crumbs, tools, one action
 * slot and overflow; skeletons render the same strip. */
export function PageStrip({
  title,
  heading = false,
  note,
  leading,
  aside,
  tools,
  action,
  overflow,
  parent,
  compactTrail = false,
}: PageStripProps) {
  const frame = useContext(PageStripContext);
  const shellTrail = frame?.trail ?? [];
  // Plan item 2.5: a page may name its own parent in place of the shell's section crumb.
  const trail = parent === undefined ? shellTrail : [...shellTrail.slice(0, 1), ...(parent ? [parent] : [])];
  const CrumbLink = frame?.link ?? "a";
  const Current = heading ? "h1" : "span";
  const label = typeof title === "string" ? title : undefined;
  const trailRef = useSqueezedCrumbs(trail.length);
  return (
    <header className={styles.strip} data-slot="page-strip" data-compact-trail={compactTrail || undefined}>
      {frame?.expand !== null && <span className={styles.expandSlot}>{frame?.expand}</span>}
      {leading}
      {trail.length > 0 ? (
        <nav aria-label="Breadcrumb" className={styles.crumbs}>
          <ol ref={trailRef}>
            {trail.map((crumb, index) => (
              <li key={index}>
                <CrumbLink href={crumb.href} title={crumb.label}>
                  {crumb.label}
                </CrumbLink>
              </li>
            ))}
            <li aria-current="page">
              <Current className={styles.current} title={label}>
                {title}
              </Current>
            </li>
          </ol>
        </nav>
      ) : (
        <Current className={styles.title} title={label}>
          {title}
        </Current>
      )}
      {aside}
      {note && (
        <p className={styles.note} title={note}>
          {note}
        </p>
      )}
      {(tools || action || overflow) && (
        <div className={styles.end}>
          {tools && <div className={styles.tools}>{tools}</div>}
          {action && <div className={styles.action}>{action}</div>}
          {overflow}
        </div>
      )}
    </header>
  );
}

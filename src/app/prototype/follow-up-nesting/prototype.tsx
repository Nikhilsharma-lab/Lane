"use client";
// PROTOTYPE (#555), throwaway. A stand-in Requests list on the real row styles, with the nesting variant chosen in
// the bar. Right-click a Measuring or Closed row to create a follow-up; nothing is saved.

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, CornerDownRight, GitBranchPlus } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Dialog, DialogContent } from "@/components/popup/adaptive-dialog";
import { Textarea } from "@/components/arc/textarea/textarea";
import { ContextMenu, type ContextMenuItem } from "@/components/arc/context-menu/context-menu";
import { useToastStack } from "@/components/arc/toast-stack/toast-stack";
import { PriorityGlyph, StatusGlyph } from "@/components/requests/row-presentation";
import { JOURNEY_STATUSES } from "@/lib/request-journey";
import rowStyles from "@/components/requests/request-rows.module.css";
import { HIDDEN_ORIGINALS, ROWS, type ProtoRow } from "./rows";
import s from "./prototype.module.css";

const VARIANTS = {
  A: "Under the Original Request only",
  B: "In both places",
  C: "In its own group, with a marker",
  D: "Nest only when not grouped by status",
} as const;
type Variant = keyof typeof VARIANTS;
/** What to compare on screen, per variant. */
const LOOK_AT: Record<Variant, string> = {
  A: "Look at Open, In progress and Done: LAN-29, LAN-26, LAN-27 and LAN-19 are gone from them. They show only nested under LAN-12, LAN-15 and LAN-9, wherever those are.",
  B: 'Look at Open, In progress and Done: LAN-29, LAN-26, LAN-27 and LAN-19 stay there, tagged "Also under…", and show again nested under their originals, tagged "Also in…".',
  C: 'Nothing moves. Follow-ups stay in their own status, tagged "Follow-up of…"; originals say how many follow-ups they have. Click a tag to jump.',
  D: "Grouped by status, the list is exactly today's. Switch Group to none or project to see the nesting.",
};
type Grouping = "status" | "none" | "project";

type Marker = { text: string; target: string };
type Entry = { row: ProtoRow; depth: number; parentId?: string; kids: number; markers: Marker[] };
/** `elsewhere`: this group's own rows that show nested under an Original Request in another group (variant A). */
type Group = { key: string; label: string; entries: Entry[]; elsewhere: number };

const code = (row: ProtoRow) => `LAN-${row.number}`;
const keyOf = (row: ProtoRow, grouping: Grouping) =>
  grouping === "status" ? row.status : grouping === "project" ? row.project : "all";

/** Where each row shows for a variant: its group, its depth, and any marker pointing at a row elsewhere. */
function layout(rows: ProtoRow[], variant: Variant, grouping: Grouping, collapsed: Set<string>, flatChain: boolean) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const originalOf = (row: ProtoRow) => (row.followUpOf ? byId.get(row.followUpOf) : undefined);
  const followUpsOf = (row: ProtoRow) => rows.filter((item) => item.followUpOf === row.id);
  const nests = variant !== "D" || grouping !== "status";
  const labelOf = (row: ProtoRow) =>
    grouping === "status" ? (JOURNEY_STATUSES.find(({ status }) => status === row.status)?.label ?? "") : row.project;

  const groupKeys =
    grouping === "status"
      ? JOURNEY_STATUSES.map(({ status, label }) => ({ key: status as string, label: label as string }))
      : grouping === "project"
        ? [...new Set(rows.map((row) => row.project))].sort().map((key) => ({ key, label: key }))
        : [{ key: "all", label: "Requests" }];

  return groupKeys
    .map(({ key, label }): Group => {
      const members = rows.filter((row) => keyOf(row, grouping) === key);
      const entries: Entry[] = [];
      // Which follow-ups nest under a row in this group.
      const nestedUnder = (row: ProtoRow) =>
        followUpsOf(row).filter(
          (kid) => variant === "A" || variant === "B" || variant === "D" || keyOf(kid, grouping) === key,
        );
      const walk = (row: ProtoRow, depth: number, parentId?: string) => {
        const kids = nests ? nestedUnder(row) : [];
        const markers: Marker[] = [];
        // B: each copy says where the other one is.
        if (variant === "B" && grouping !== "none") {
          const original = originalOf(row);
          if (depth === 0 && original && keyOf(original, grouping) !== key)
            markers.push({ text: `Also under ${code(original)}`, target: original.id });
          if (depth > 0 && keyOf(row, grouping) !== key)
            markers.push({ text: `Also in ${labelOf(row)}`, target: row.id });
        }
        if (variant === "C" && grouping !== "none") {
          const original = originalOf(row);
          if (original && keyOf(original, grouping) !== key)
            markers.push({ text: `Follow-up of ${code(original)}`, target: original.id });
          const away = followUpsOf(row).filter((kid) => keyOf(kid, grouping) !== key);
          if (away.length)
            markers.push({
              text: away.length === 1 ? `Follow-up ${code(away[0])}` : `${away.length} follow-ups`,
              target: away[0].id,
            });
        }
        entries.push({ row, depth: flatChain ? Math.min(depth, 1) : depth, parentId, kids: kids.length, markers });
        if (!collapsed.has(row.id)) for (const kid of kids) walk(kid, depth + 1, row.id);
      };
      for (const row of members) {
        const original = originalOf(row);
        const top = !nests
          ? true
          : variant === "A" || (variant === "D" && grouping !== "status")
            ? !original
            : !original || keyOf(original, grouping) !== key;
        if (top) walk(row, 0);
      }
      const shown = new Set(entries.map((entry) => entry.row.id));
      return { key, label, entries, elsewhere: members.filter((row) => !shown.has(row.id)).length };
    })
    .filter((group) => group.entries.length > 0 || group.elsewhere > 0);
}

export function FollowUpNestingPrototype() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { toast } = useToastStack();
  const variant = (params.get("variant") ?? "A") as Variant;
  const grouping = (params.get("grouping") ?? "status") as Grouping;
  const fold = params.get("fold") ?? "open";
  const flatChain = params.get("chain") === "flat";
  const hidden = params.get("hidden") === "1";

  const [rows, setRows] = useState<ProtoRow[]>(ROWS);
  // `?fold=closed` starts every Original Request folded; a click flips one away from that default.
  const [flipped, setFlipped] = useState<Set<string>>(new Set());
  const [flash, setFlash] = useState<string | null>(null);
  const [creating, setCreating] = useState<ProtoRow | null>(null);
  const [reason, setReason] = useState("");
  const collapsed = new Set(rows.filter((row) => (fold === "closed") !== flipped.has(row.id)).map((row) => row.id));

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    next.set(key, value);
    router.replace(`${pathname}?${next}`, { scroll: false });
  };
  const keys = Object.keys(VARIANTS) as Variant[];
  const cycle = (by: number) => set("variant", keys[(keys.indexOf(variant) + by + keys.length) % keys.length]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement).closest("input, textarea, [contenteditable], [role=dialog], [role=menu]"))
        return;
      if (event.key === "ArrowLeft") cycle(-1);
      if (event.key === "ArrowRight") cycle(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const visible = hidden ? rows.filter((row) => !HIDDEN_ORIGINALS.has(row.id)) : rows;
  const groups = layout(visible, variant, grouping, collapsed, flatChain);

  const reveal = (id: string) => {
    setFlash(id);
    requestAnimationFrame(() =>
      document.querySelector(`[data-row-id="${id}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" }),
    );
    window.setTimeout(() => setFlash((current) => (current === id ? null : current)), 2400);
  };
  const toggle = (id: string) =>
    setFlipped((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const create = () => {
    if (!creating || !reason.trim()) return;
    const number = Math.max(...rows.map((row) => row.number)) + 1;
    const id = `r${number}`;
    // createFollowUpRequest copies the original's title, Project and priority-free content; it starts Open.
    const row: ProtoRow = {
      id,
      number,
      title: creating.title,
      status: "open",
      priority: "none",
      project: creating.project,
      followUpOf: creating.id,
    };
    setRows((current) => [row, ...current]);
    // The original unfolds so the new row shows.
    if (collapsed.has(creating.id)) toggle(creating.id);
    toast({
      type: "success",
      title: `Follow-up Request ${code(row)} created`,
      description: `Follow-up of ${code(creating)}.`,
      action: { label: "Open", onClick: () => reveal(id) },
    });
    setCreating(null);
    setReason("");
    reveal(id);
  };

  const menuFor = (row: ProtoRow): ContextMenuItem[] => [
    ...(row.status === "measuring" || row.status === "closed"
      ? [
          {
            id: "follow-up",
            label: "Create follow-up Request",
            icon: <GitBranchPlus />,
            onSelect: () => setCreating(row),
          },
        ]
      : []),
    {
      id: "open",
      label: "Open Request",
      icon: <ArrowUpRight />,
      separatorBefore: row.status === "measuring" || row.status === "closed",
      onSelect: () => reveal(row.id),
    },
  ];

  return (
    <div className={s.page}>
      <header className={s.header}>
        <h1 className={s.heading}>Requests</h1>
        <p className={s.note}>
          Prototype: {variant} · {VARIANTS[variant]}. Right-click a Measuring or Closed row to create a follow-up.
          {hidden && " LAN-12 and LAN-8 are hidden by a filter."}
        </p>
        <p className={s.look}>{LOOK_AT[variant]}</p>
      </header>

      <div className={rowStyles.records} role="treegrid" aria-label="Requests">
        {groups.map((group) => (
          <div key={group.key} role="rowgroup" className={rowStyles.group} aria-label={`${group.label} Requests`}>
            {grouping !== "none" && (
              <div role="row" aria-level={1} className={`${rowStyles.groupRow} ${rowStyles.groupHeader}`}>
                <div role="gridcell" className={rowStyles.groupCell}>
                  <h2 className={rowStyles.groupHeading}>
                    <span className={rowStyles.groupButton}>
                      {grouping === "status" && <StatusGlyph status={group.key as ProtoRow["status"]} />}
                      <span>{group.label}</span>
                      {group.elsewhere > 0 && (
                        <span className={s.elsewhere}>{group.elsewhere} more shown under their Original Request</span>
                      )}
                      <span className={rowStyles.groupCount}>
                        {group.entries.filter((entry) => keyOf(entry.row, grouping) === group.key).length}
                      </span>
                    </span>
                  </h2>
                </div>
              </div>
            )}
            <div>
              {group.entries.map((entry) => (
                <ContextMenu
                  key={`${group.key}:${entry.row.id}:${entry.parentId ?? ""}`}
                  label={`Request ${code(entry.row)}`}
                  items={menuFor(entry.row)}
                  asChild
                  openOnClick={false}
                >
                  <div
                    role="row"
                    aria-level={(grouping === "none" ? 1 : 2) + entry.depth}
                    aria-expanded={entry.kids ? !collapsed.has(entry.row.id) : undefined}
                    data-row-id={entry.row.id}
                    tabIndex={-1}
                    className={`${rowStyles.row} ${s.row}`}
                    data-compact-row="true"
                    data-depth={entry.depth}
                    data-flash={flash === entry.row.id || undefined}
                    style={{ "--depth": entry.depth } as React.CSSProperties}
                  >
                    <div role="gridcell" className={`${rowStyles.rowContent} ${s.content}`}>
                      {entry.depth > 0 && <CornerDownRight className={s.corner} aria-hidden="true" />}
                      <span className={rowStyles.requestCode}>{code(entry.row)}</span>
                      <span className={rowStyles.identityControl} data-status={entry.row.status}>
                        <StatusGlyph status={entry.row.status} />
                      </span>
                      <span className={rowStyles.title}>{entry.row.title}</span>
                      <span className={rowStyles.identityControl} data-priority={entry.row.priority} data-readonly="">
                        <PriorityGlyph priority={entry.row.priority} />
                      </span>
                      <div className={`${rowStyles.properties} ${s.properties}`}>
                        {entry.markers.map((marker) => (
                          <button
                            key={marker.text}
                            type="button"
                            className={s.marker}
                            onClick={() => reveal(marker.target)}
                          >
                            {marker.text}
                          </button>
                        ))}
                        {entry.kids > 0 && (
                          <button
                            type="button"
                            className={s.marker}
                            onClick={() => toggle(entry.row.id)}
                            aria-label={`${collapsed.has(entry.row.id) ? "Show" : "Hide"} follow-ups`}
                          >
                            {entry.kids === 1 ? "1 follow-up" : `${entry.kids} follow-ups`}
                            <ChevronDown
                              className={s.chevron}
                              data-folded={collapsed.has(entry.row.id) || undefined}
                              aria-hidden="true"
                            />
                          </button>
                        )}
                        {grouping !== "project" && <span className={s.project}>{entry.row.project}</span>}
                      </div>
                    </div>
                  </div>
                </ContextMenu>
              ))}
            </div>
          </div>
        ))}
      </div>

      <Dialog open={creating !== null} onOpenChange={(open) => !open && setCreating(null)}>
        {creating && (
          <DialogContent
            title="Create follow-up Request"
            description={`A new Open Request linked to ${code(creating)}. Reviewers answer it again.`}
          >
            <form
              className={s.form}
              onSubmit={(event) => {
                event.preventDefault();
                create();
              }}
            >
              <Textarea
                label="What changed and why"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                autoFocus
                rows={4}
              />
              <div className={s.formActions}>
                <Button type="button" variant="secondary" onClick={() => setCreating(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={!reason.trim()}>
                  Create follow-up Request
                </Button>
              </div>
            </form>
          </DialogContent>
        )}
      </Dialog>

      <nav className={s.bar} aria-label="Prototype controls">
        <button type="button" className={s.arrow} onClick={() => cycle(-1)} aria-label="Previous variant">
          <ChevronLeft />
        </button>
        <span className={s.variant}>
          {variant} · {VARIANTS[variant]}
        </span>
        <button type="button" className={s.arrow} onClick={() => cycle(1)} aria-label="Next variant">
          <ChevronRight />
        </button>
        <Choice
          label="Group"
          value={grouping}
          options={["status", "none", "project"]}
          onPick={(value) => set("grouping", value)}
        />
        <Choice label="Follow-ups" value={fold} options={["open", "closed"]} onPick={(value) => set("fold", value)} />
        <Choice
          label="Chains"
          value={flatChain ? "flat" : "indent"}
          options={["indent", "flat"]}
          onPick={(value) => set("chain", value)}
        />
        <Choice
          label="Originals"
          value={hidden ? "hidden" : "shown"}
          options={["shown", "hidden"]}
          onPick={(value) => set("hidden", value === "hidden" ? "1" : "0")}
        />
      </nav>
    </div>
  );
}

function Choice({
  label,
  value,
  options,
  onPick,
}: {
  label: string;
  value: string;
  options: string[];
  onPick: (value: string) => void;
}) {
  return (
    <span className={s.choice}>
      <span className={s.choiceLabel}>{label}</span>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          className={s.option}
          data-on={option === value || undefined}
          onClick={() => onPick(option)}
        >
          {option}
        </button>
      ))}
    </span>
  );
}

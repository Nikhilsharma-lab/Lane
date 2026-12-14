"use client";
// PROTOTYPE (#616), throwaway. The real Settings frame with its Notifications section in three shapes (?v=1|2|3), or
// the unsubscribe page in two (?host=unsubscribe&v=1|2). ?slack=off, ?several=yes and ?role=viewer set the scenario.
// The choice lives in memory and survives switching variants.

import "./picker.css";
import { useEffect, useLayoutEffect, useRef, useState, type ComponentType } from "react";
import { useSearchParams } from "next/navigation";
import { AppMotionFeatures } from "@/components/motion/app-motion-features";
import { SettingsCommandAdapter } from "@/components/settings/settings-command-adapter";
import { settingsCatalog } from "@/components/settings/settings-catalog";
import { EMAIL, WORKSPACE, type HowMuch, type Scenario, type VariantProps, type Where } from "./state";
import { UNSUBSCRIBE_VARIANTS } from "./unsubscribe";
import { VARIANTS } from "./variants";
import s from "./prototype.module.css";

// The section is renamed and opened to Viewers, as decided in #615. Catalog entries are shared objects, so the frame's
// navigation, heading and search all read these.
const entry = settingsCatalog.find((each) => each.id === "inbox-delivery")!;
entry.label = "Notifications";
entry.description = "Email or Slack messages Lane sends you about Requests in this workspace.";
entry.changersOnly = false;
entry.keywords = ["notifications", "email", "slack", "mentions", "unsubscribe", "off", "inbox"];

function setParam(key: string, value: string | null) {
  const url = new URL(window.location.href);
  if (value === null) url.searchParams.delete(key);
  else url.searchParams.set(key, value);
  window.history.replaceState(null, "", url);
}

export function NotificationsPrototype() {
  const params = useSearchParams();
  const host = params.get("host") === "unsubscribe" ? "unsubscribe" : "settings";
  const scenario: Scenario = {
    slack: params.get("slack") !== "off",
    several: params.get("several") === "yes",
    viewer: params.get("role") === "viewer",
    email: EMAIL,
    workspace: WORKSPACE,
  };
  const list: { name: string; View: ComponentType<VariantProps> | ComponentType<{ scenario: Scenario }> }[] =
    host === "settings" ? VARIANTS : UNSUBSCRIBE_VARIANTS;
  const asked = parseInt(params.get("v") ?? "1", 10) - 1;
  const current = asked >= 0 && asked < list.length ? asked : 0;
  const [where, setWhere] = useState<Where>("email");
  const [howMuch, setHowMuch] = useState<HowMuch>("needs");
  const [mount, setMount] = useState(0);
  const View = list[current].View as ComponentType<VariantProps>;
  const view = (
    <View key={`${host}-${current}-${mount}`} choice={{ where, howMuch, setWhere, setHowMuch }} scenario={scenario} />
  );

  return (
    <AppMotionFeatures>
      {host === "settings" ? (
        <SettingsCommandAdapter
          membership={scenario.viewer ? "viewer" : "member"}
          workspaceName={WORKSPACE}
          initialSection="inbox-delivery"
          delivery={view}
        />
      ) : (
        view
      )}
      <Picker
        names={list.map((variant) => variant.name)}
        current={current}
        onPick={(i) => setParam("v", String(i + 1))}
        onReplay={() => setMount((n) => n + 1)}
      />
      <ScenarioBar host={host} scenario={scenario} />
    </AppMotionFeatures>
  );
}

/** The picker from the emil-prototype skill's PICKER.md: markup, styles and keys as specified. */
function Picker({
  names,
  current,
  onPick,
  onReplay,
}: {
  names: string[];
  current: number;
  onPick: (i: number) => void;
  onReplay: () => void;
}) {
  const nav = useRef<HTMLElement>(null);
  const highlight = useRef<HTMLSpanElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  useLayoutEffect(() => {
    const move = () => {
      const el = items.current[current];
      if (!el || !highlight.current) return;
      highlight.current.style.width = `${el.offsetWidth}px`;
      highlight.current.style.transform = `translateX(${el.offsetLeft}px)`;
    };
    move();
    window.addEventListener("resize", move);
    return () => window.removeEventListener("resize", move);
  }, [current, names]);
  useEffect(() => {
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => nav.current?.setAttribute("data-ready", "")));
    return () => cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable) return;
      // The page's own radio lists, menus and switches take the arrow keys.
      if (
        target.closest(
          "[role=radio], [role=listbox], [role=option], [role=combobox], [aria-pressed], [role=switch], [role=dialog]",
        )
      )
        return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const num = parseInt(event.key, 10);
      if (num >= 1 && num <= names.length) onPick(num - 1);
      else if (event.key === "ArrowRight") onPick((current + 1) % names.length);
      else if (event.key === "ArrowLeft") onPick((current - 1 + names.length) % names.length);
      else if (event.key === "r" || event.key === "R") onReplay();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });
  return (
    <nav ref={nav} className="proto-picker" aria-label="Prototype variants">
      <span ref={highlight} className="proto-picker-highlight" aria-hidden="true" />
      {names.map((name, i) => (
        <button
          key={name}
          ref={(node) => {
            items.current[i] = node;
          }}
          type="button"
          className="proto-picker-item"
          data-active={i === current ? "" : undefined}
          aria-current={i === current ? "true" : undefined}
          onClick={() => onPick(i)}
        >
          {name}
        </button>
      ))}
    </nav>
  );
}

/** Harness chrome, not a contestant: which page, and the facts the copy changes with. */
function ScenarioBar({ host, scenario }: { host: string; scenario: Scenario }) {
  return (
    <aside className={s.scenario} aria-label="Prototype scenario">
      <label>
        <span>Page</span>
        <select
          value={host}
          onChange={(event) => {
            setParam("host", event.target.value);
            setParam("v", "1");
          }}
        >
          <option value="settings">Settings → Notifications</option>
          <option value="unsubscribe">Unsubscribe link</option>
        </select>
      </label>
      <label>
        <input
          type="checkbox"
          checked={scenario.slack}
          onChange={(event) => setParam("slack", event.target.checked ? null : "off")}
        />
        Slack connected
      </label>
      <label>
        <input
          type="checkbox"
          checked={scenario.several}
          onChange={(event) => setParam("several", event.target.checked ? "yes" : null)}
        />
        In more than one workspace
      </label>
      <label>
        <input
          type="checkbox"
          checked={scenario.viewer}
          onChange={(event) => setParam("role", event.target.checked ? "viewer" : null)}
        />
        Viewer
      </label>
    </aside>
  );
}

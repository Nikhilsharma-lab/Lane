"use client";
// PROTOTYPE (#618), throwaway: a picker that floats over the real app and writes one style element that re-values
// Lane's size and spacing names. The picked colours (#617, "Peach, ink buttons") are painted underneath so the
// screens look like Lane will. Mounted in place from the root layout (one fenced block, local runs only). The choice
// is kept in this browser, so it follows you around the app.
// Keys (outside fields): Alt+1 to Alt+3 sizes, Alt+Shift+1 to Alt+Shift+4 spacing, Alt+H touch, Alt+L / Alt+D theme.
import "./picker.css";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import palettes from "@/app/proto-colours/palettes.json";
import data from "./sizes.json";

export const SIZES = [
  { key: "today", name: "Today" },
  { key: "standard", name: "Standard" },
  { key: "compact", name: "Compact" },
] as const;
export const SPACINGS = [
  { key: "today", name: "Today" },
  { key: "grid", name: "Grid" },
  { key: "snug", name: "Snug" },
  { key: "tight", name: "Tight" },
] as const;
type SizeKey = (typeof SIZES)[number]["key"];
type SpacingKey = (typeof SPACINGS)[number]["key"];
type Theme = "light" | "dark";
type Set = Record<string, { value: string; source: string }>;
export const STORE = "proto-618";
const firstSearch = typeof window === "undefined" ? "" : window.location.search;

function block(values: Record<string, string>) {
  return Object.entries(values)
    .map(([name, value]) => `  ${name}: ${value};`)
    .join("\n");
}

export function cssFor(size: SizeKey, spacing: SpacingKey, touch: boolean) {
  const names: Record<string, string> = {};
  if (size !== "today") {
    for (const [n, v] of Object.entries(data[size] as Set)) names[n] = v.value;
    if (touch) for (const [n, v] of Object.entries(data.touch[size] as Set)) names[n] = v.value;
  }
  if (spacing !== "today")
    for (const [step, px] of Object.entries(data.spacing.scales[spacing])) names[`--lane-space-${step}`] = `${px}px`;
  let css = `:root:root, :root:root.dark {\n${block(names)}\n}\n`;
  // On phones and tablets the library's touch sizes apply on their own.
  if (size !== "today" && !touch) {
    const coarse = Object.fromEntries(Object.entries(data.touch[size] as Set).map(([n, v]) => [n, v.value]));
    css += `@media (pointer: coarse) {\n:root:root, :root:root.dark {\n${block(coarse)}\n}\n}\n`;
  }
  return css;
}

function style(id: string) {
  let el = document.getElementById(id) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement("style");
    el.id = id;
  }
  document.head.appendChild(el); // always last, so it wins any tie
  return el;
}

function paintColours() {
  const p = palettes.ink as Record<Theme, Record<string, string>>;
  style("proto-618-colours").textContent = `:root:root {\n${block(p.light)}\n}\n:root.dark {\n${block(p.dark)}\n}\n`;
}

function start() {
  const params = new URLSearchParams(firstSearch);
  const r = params.get("proto-request");
  if (r) localStorage.setItem(`${STORE}-request`, r);
  const s = params.get("proto-s") ?? localStorage.getItem(`${STORE}-size`);
  const g = params.get("proto-g") ?? localStorage.getItem(`${STORE}-spacing`);
  const t = params.get("proto-t");
  return {
    size: (SIZES.find((x) => x.key === s)?.key ?? "standard") as SizeKey,
    spacing: (SPACINGS.find((x) => x.key === g)?.key ?? "grid") as SpacingKey,
    touch: (params.get("proto-touch") ?? localStorage.getItem(`${STORE}-touch`)) === "1",
    theme: t === "light" || t === "dark" ? (t as Theme) : null,
    request: r ?? localStorage.getItem(`${STORE}-request`),
  };
}

export function ProtoSizes() {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [size, setSize] = useState<SizeKey>(() => start().size);
  const [spacing, setSpacing] = useState<SpacingKey>(() => start().spacing);
  const [touch, setTouch] = useState(() => start().touch);
  const [request] = useState(() => start().request);
  const theme: Theme = resolvedTheme === "dark" ? "dark" : "light";

  useEffect(() => {
    const t = start().theme;
    if (t) setTheme(t);
    paintColours();
  }, [setTheme]);

  useEffect(() => {
    localStorage.setItem(`${STORE}-size`, size);
    localStorage.setItem(`${STORE}-spacing`, spacing);
    localStorage.setItem(`${STORE}-touch`, touch ? "1" : "0");
    const el = style("proto-618-sizes");
    el.dataset.size = size;
    el.dataset.spacing = spacing;
    el.dataset.touch = touch ? "1" : "0";
    el.textContent = cssFor(size, spacing, touch);
    window.dispatchEvent(new Event("proto-618"));
  }, [size, spacing, touch]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.altKey || event.metaKey || event.ctrlKey) return;
      const n = Number.parseInt(event.code.replace("Digit", ""), 10);
      if (event.shiftKey && n >= 1 && n <= SPACINGS.length) setSpacing(SPACINGS[n - 1].key);
      else if (!event.shiftKey && n >= 1 && n <= SIZES.length) setSize(SIZES[n - 1].key);
      else if (event.code === "KeyH") setTouch((v) => !v);
      else if (event.code === "KeyL") setTheme("light");
      else if (event.code === "KeyD") setTheme("dark");
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setTheme]);

  const screens = [
    { name: "Requests", path: "/" },
    { name: "Request", path: request ? `/requests/${request}` : "/" },
    { name: "New Request", path: "/intake" },
    { name: "Specimen", path: "/proto-sizes-specimen" },
  ];
  const item = (active: boolean, label: string, onClick: () => void, key = label) => (
    <button
      key={key}
      type="button"
      className="proto-picker-item"
      data-active={active ? "" : undefined}
      aria-pressed={active}
      onClick={onClick}
    >
      {label}
    </button>
  );

  return (
    <nav className="proto-picker" aria-label="Prototype sizes and spacing">
      <span className="proto-picker-label">Sizes</span>
      {SIZES.map((s) => item(s.key === size, s.name, () => setSize(s.key), `s-${s.key}`))}
      <span className="proto-picker-divider" aria-hidden="true" />
      <span className="proto-picker-label">Spacing</span>
      {SPACINGS.map((s) => item(s.key === spacing, s.name, () => setSpacing(s.key), `g-${s.key}`))}
      <span className="proto-picker-divider" aria-hidden="true" />
      {item(touch, "Touch", () => setTouch((v) => !v))}
      <span className="proto-picker-divider" aria-hidden="true" />
      {(["light", "dark"] as const).map((t) => item(t === theme, t === "light" ? "Light" : "Dark", () => setTheme(t)))}
      <span className="proto-picker-divider" aria-hidden="true" />
      {screens.map((s) => item(false, s.name, () => router.push(s.path)))}
    </nav>
  );
}

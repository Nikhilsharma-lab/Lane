"use client";
// PROTOTYPE (#617), throwaway: a picker that floats over the real app and writes one style element that sets every
// colour name theme.css defines, light and dark. Lane's pages refuse to be framed, so this mounts in place from the
// root layout (one fenced block, local runs only). The choice is kept in this browser, so it follows you as you click
// around the app. Keys (outside fields): Alt+1 to Alt+5 pick a palette, Alt+L and Alt+D pick light or dark.
import "./picker.css";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import palettes from "./palettes.json";

const PALETTES = [
  { key: "current", name: "Current" },
  { key: "peach", name: "Peach fill" },
  { key: "ink", name: "Peach, ink buttons" },
  { key: "mixed", name: "Peach + deep controls" },
  { key: "deep", name: "Deep fill" },
] as const;
type PaletteKey = (typeof PALETTES)[number]["key"];
type Theme = "light" | "dark";
const STORE = "proto-617-palette";
// Read when the page loads: the Requests list rewrites its address (dropping unknown parameters) before effects run.
const firstSearch = typeof window === "undefined" ? "" : window.location.search;

function cssFor(key: PaletteKey) {
  if (key === "current") return "";
  const p = (palettes as unknown as Record<string, Record<Theme, Record<string, string>>>)[key];
  const block = (values: Record<string, string>) =>
    Object.entries(values)
      .map(([name, value]) => `  ${name}: ${value};`)
      .join("\n");
  return `:root:root {\n${block(p.light)}\n}\n:root.dark {\n${block(p.dark)}\n}\n`;
}

function apply(key: PaletteKey) {
  let style = document.getElementById("proto-617") as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement("style");
    style.id = "proto-617";
  }
  document.head.appendChild(style); // always last, so it wins any tie
  style.dataset.palette = key;
  style.textContent = cssFor(key);
}

// ?proto-p=, ?proto-t= and ?proto-request= set the starting state; otherwise the last choice in this browser.
// Browser only: the layout mounts this through ProtoColoursMount, which never renders it on the server.
function start() {
  const params = new URLSearchParams(firstSearch);
  const r = params.get("proto-request");
  if (r) localStorage.setItem(`${STORE}-request`, r);
  const t = params.get("proto-t");
  const p = params.get("proto-p") ?? localStorage.getItem(STORE);
  return {
    palette: (PALETTES.find((x) => x.key === p)?.key ?? "peach") as PaletteKey,
    theme: t === "light" || t === "dark" ? (t as Theme) : null,
    request: r ?? localStorage.getItem(`${STORE}-request`),
  };
}

export function ProtoColours() {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [palette, setPalette] = useState<PaletteKey>(() => start().palette);
  const [request] = useState(() => start().request);
  const pickerRef = useRef<HTMLElement>(null);
  const highlightRef = useRef<HTMLSpanElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const theme: Theme = resolvedTheme === "dark" ? "dark" : "light";

  // ?proto-t= sets the starting theme (palette and request are read in start(), below).
  useEffect(() => {
    const t = start().theme;
    if (t) setTheme(t);
  }, [setTheme]);

  useEffect(() => {
    localStorage.setItem(STORE, palette);
    apply(palette);
  }, [palette]);

  const screens = [
    { name: "Requests", path: "/" },
    { name: "Request", path: request ? `/requests/${request}` : "/" },
    { name: "New Request", path: "/intake" },
    { name: "Profile", path: "/settings/profile" },
    { name: "Specimen", path: "/proto-colours-specimen" },
  ];

  useLayoutEffect(() => {
    const move = () => {
      const el = itemRefs.current[PALETTES.findIndex((p) => p.key === palette)];
      if (!el || !highlightRef.current) return;
      highlightRef.current.style.width = `${el.offsetWidth}px`;
      highlightRef.current.style.transform = `translateX(${el.offsetLeft}px)`;
    };
    move();
    window.addEventListener("resize", move);
    return () => window.removeEventListener("resize", move);
  }, [palette]);
  useEffect(() => {
    const id = requestAnimationFrame(() =>
      requestAnimationFrame(() => pickerRef.current?.setAttribute("data-ready", "")),
    );
    return () => cancelAnimationFrame(id);
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.altKey || event.metaKey || event.ctrlKey) return;
      const n = Number.parseInt(event.code.replace("Digit", ""), 10);
      if (n >= 1 && n <= PALETTES.length) setPalette(PALETTES[n - 1].key);
      else if (event.code === "KeyL") setTheme("light");
      else if (event.code === "KeyD") setTheme("dark");
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setTheme]);

  return (
    <nav ref={pickerRef} className="proto-picker" aria-label="Prototype colours">
      <span ref={highlightRef} className="proto-picker-highlight" aria-hidden="true" />
      {PALETTES.map((p, i) => (
        <button
          key={p.key}
          ref={(el) => {
            itemRefs.current[i] = el;
          }}
          type="button"
          className="proto-picker-item"
          data-active={p.key === palette ? "" : undefined}
          aria-pressed={p.key === palette}
          onClick={() => setPalette(p.key)}
        >
          {p.name}
        </button>
      ))}
      <span className="proto-picker-divider" aria-hidden="true" />
      {(["light", "dark"] as const).map((t) => (
        <button
          key={t}
          type="button"
          className="proto-picker-item"
          data-active={t === theme ? "" : undefined}
          aria-pressed={t === theme}
          onClick={() => setTheme(t)}
        >
          {t === "light" ? "Light" : "Dark"}
        </button>
      ))}
      <span className="proto-picker-divider" aria-hidden="true" />
      {screens.map((s) => (
        <button key={s.name} type="button" className="proto-picker-item" onClick={() => router.push(s.path)}>
          {s.name}
        </button>
      ))}
    </nav>
  );
}

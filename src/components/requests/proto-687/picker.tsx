"use client";
// PROTOTYPE (#687), throwaway: the direction picker, PICKER.md's chrome verbatim. Keys: 1–4 pick a direction; ← and →
// cycle, except inside the list (there they fold follow-ups), a menu or a dialog.
import "./picker.css";
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { PROTO_687_ON, PROTO_687_VARIANTS, setProto687, useProto687 } from "./variant";

export function Proto687Picker() {
  const current = useProto687() - 1;
  const pickerRef = useRef<HTMLElement>(null);
  const highlightRef = useRef<HTMLSpanElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  // The portal needs document.body: false on the server and the hydrating render, true after.
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  useLayoutEffect(() => {
    const move = () => {
      const el = itemRefs.current[current];
      if (!el || !highlightRef.current) return;
      highlightRef.current.style.width = `${el.offsetWidth}px`;
      highlightRef.current.style.transform = `translateX(${el.offsetLeft}px)`;
    };
    move();
    window.addEventListener("resize", move);
    return () => window.removeEventListener("resize", move);
  }, [current, mounted]);
  useEffect(() => {
    const id = requestAnimationFrame(() =>
      requestAnimationFrame(() => pickerRef.current?.setAttribute("data-ready", "")),
    );
    return () => cancelAnimationFrame(id);
  }, [mounted]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable) return;
      if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return;
      const number = Number.parseInt(event.key, 10);
      if (number >= 1 && number <= PROTO_687_VARIANTS.length) return setProto687(number);
      if (
        target.closest(
          "[data-request-grid], [role=dialog], [role=menu], [role=tablist], [role=radiogroup], [data-proto-toolbar]",
        )
      )
        return;
      if (event.key === "ArrowRight") setProto687(current + 2);
      if (event.key === "ArrowLeft") setProto687(current);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current]);

  // PROTO-688: #687's picker is off; the bar stays on its pick.
  if (true || !PROTO_687_ON || !mounted) return null;
  return createPortal(
    <nav ref={pickerRef} className="proto-picker" aria-label="Prototype variants">
      <span ref={highlightRef} className="proto-picker-highlight" aria-hidden="true" />
      {PROTO_687_VARIANTS.map((name, index) => (
        <button
          key={name}
          ref={(node) => {
            itemRefs.current[index] = node;
          }}
          type="button"
          className="proto-picker-item"
          data-active={index === current ? "" : undefined}
          aria-current={index === current ? "true" : undefined}
          onClick={() => setProto687(index + 1)}
        >
          {name}
        </button>
      ))}
    </nav>,
    document.body,
  );
}

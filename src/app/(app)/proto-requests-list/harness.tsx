"use client";
// PROTOTYPE (#597), throwaway: one direction at a time, full size inside the real app frame, switched by the picker.
// Keys: 1–3 pick a direction; ← and → cycle, except while focus is in a list (there they fold and unfold follow-ups).
import "./picker.css";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { ProtoProps } from "./shared";
import { TriageVariant } from "./variant-triage";
import { ConversationVariant } from "./variant-conversation";
import { LibraryVariant } from "./variant-library";

const VARIANTS = [
  { name: "Triage", Component: TriageVariant },
  { name: "Conversation", Component: ConversationVariant },
  { name: "Library", Component: LibraryVariant },
] as const;

export function ProtoHarness(props: ProtoProps) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const initial = Math.min(VARIANTS.length, Math.max(1, Number(params.get("v")) || 1)) - 1;
  const [current, setCurrent] = useState(initial);
  const pickerRef = useRef<HTMLElement>(null);
  const highlightRef = useRef<HTMLSpanElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const choose = (index: number) => {
    const next = (index + VARIANTS.length) % VARIANTS.length;
    setCurrent(next);
    router.replace(`${pathname}?v=${next + 1}`, { scroll: false });
  };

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
  }, [current]);
  useEffect(() => {
    const id = requestAnimationFrame(() =>
      requestAnimationFrame(() => pickerRef.current?.setAttribute("data-ready", "")),
    );
    return () => cancelAnimationFrame(id);
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable) return;
      if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return;
      const number = Number.parseInt(event.key, 10);
      if (number >= 1 && number <= VARIANTS.length) return choose(number - 1);
      if (target.closest("[data-proto-list], [role=dialog], [role=menu], [role=tablist]")) return;
      if (event.key === "ArrowRight") choose(current + 1);
      if (event.key === "ArrowLeft") choose(current - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const { Component } = VARIANTS[current];
  return (
    <>
      <Component key={current} {...props} />
      {/* Conversation's composer sits at the bottom centre, so the picker moves to the top there (PICKER.md's one change). */}
      <nav
        ref={pickerRef}
        className="proto-picker"
        data-position={current === 1 ? "top" : undefined}
        aria-label="Prototype variants"
      >
        <span ref={highlightRef} className="proto-picker-highlight" aria-hidden="true" />
        {VARIANTS.map((variant, index) => (
          <button
            key={variant.name}
            ref={(node) => {
              itemRefs.current[index] = node;
            }}
            type="button"
            className="proto-picker-item"
            data-active={index === current ? "" : undefined}
            aria-current={index === current ? "true" : undefined}
            onClick={() => choose(index)}
          >
            {variant.name}
          </button>
        ))}
      </nav>
    </>
  );
}

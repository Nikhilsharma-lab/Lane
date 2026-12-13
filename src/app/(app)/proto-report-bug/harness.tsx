"use client";
// PROTOTYPE (#599), throwaway: one version at a time inside the real app frame, switched by the picker.
// Keys: 1–3 pick a version; ← and → cycle. "Reset" unfolds the cards and brings dismissed bars back.
import "./picker.css";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { clearAnnouncementDismissal } from "./arc/announcement-bar";
import { resetStored, type ProtoProps } from "./shared";
import { CardVariant } from "./variant-card";
import { MorphVariant } from "./variant-morph";
import { BarVariant } from "./variant-bar";

const VARIANTS = ["Card", "Morph", "Bar"] as const;

export function ProtoHarness(props: ProtoProps) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const initial = Math.min(VARIANTS.length, Math.max(1, Number(params.get("v")) || 1)) - 1;
  const [current, setCurrent] = useState(initial);
  const [round, setRound] = useState(0);
  const pickerRef = useRef<HTMLElement>(null);
  const highlightRef = useRef<HTMLSpanElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const choose = (index: number) => {
    const next = (index + VARIANTS.length) % VARIANTS.length;
    setCurrent(next);
    router.replace(`${pathname}?v=${next + 1}`, { scroll: false });
  };
  const reset = () => {
    resetStored();
    for (const id of ["proto-599-card", "proto-599-morph", "proto-599-bar"]) clearAnnouncementDismissal(id);
    setRound((value) => value + 1);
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
      if (target.closest("[role=dialog], [role=menu], [role=tablist], [role=listbox]")) return;
      const number = Number.parseInt(event.key, 10);
      if (number >= 1 && number <= VARIANTS.length) return choose(number - 1);
      if (event.key === "ArrowRight") choose(current + 1);
      if (event.key === "ArrowLeft") choose(current - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const key = `${current}:${round}`;
  return (
    <>
      {current === 0 && <CardVariant key={key} {...props} />}
      {current === 1 && <MorphVariant key={key} {...props} />}
      {current === 2 && <BarVariant key={key} {...props} />}
      <nav ref={pickerRef} className="proto-picker" aria-label="Prototype variants">
        <span ref={highlightRef} className="proto-picker-highlight" aria-hidden="true" />
        {VARIANTS.map((name, index) => (
          <button
            key={name}
            ref={(node) => {
              itemRefs.current[index] = node;
            }}
            type="button"
            className="proto-picker-item"
            data-active={index === current ? "" : undefined}
            aria-current={index === current ? "true" : undefined}
            onClick={() => choose(index)}
          >
            {name}
          </button>
        ))}
        <span className="proto-picker-divider" aria-hidden="true" />
        <button
          type="button"
          className="proto-picker-item proto-picker-replay"
          aria-label="Reset folded cards and bars"
          onClick={reset}
        >
          ↻
        </button>
      </nav>
    </>
  );
}

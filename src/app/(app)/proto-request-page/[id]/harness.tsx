"use client";
// PROTOTYPE (#598), throwaway: one version at a time, full size inside the real app frame, switched by the picker.
// Keys: 1–3 pick a version; ← and → cycle. J and K step through the list in every version.
import "../../proto-requests-list/picker.css";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { ProtoProps } from "./shared";
import { InboxVariant } from "./variant-inbox";
import { ReaderVariant } from "./variant-reader";

const VARIANTS = ["Current", "Inbox", "Reader"] as const;

export function ProtoHarness({ current: currentPage, ...props }: ProtoProps & { current: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const initial = Math.min(VARIANTS.length, Math.max(1, Number(params.get("v")) || 2)) - 1;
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
      if (target.closest("[role=dialog], [role=menu], [role=tablist], [role=listbox]")) return;
      if (event.key === "ArrowRight") choose(current + 1);
      if (event.key === "ArrowLeft") choose(current - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <>
      {current === 0 && currentPage}
      {current === 1 && <InboxVariant key={props.detail.request.id} {...props} />}
      {current === 2 && <ReaderVariant key={props.detail.request.id} {...props} />}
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
      </nav>
    </>
  );
}

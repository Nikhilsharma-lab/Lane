"use client";
// PROTOTYPE (#505), throwaway: how much of the screen the on-screen keyboard covers, as --kb on the page.
// "real" reads the browser's visual viewport (a phone's own keyboard). "sim" draws a 336px stand-in (an iPhone's
// keyboard with its suggestion row) whenever a text field in a popup has focus. Lane sets no interactive-widget, so on
// iOS and Android alike the keyboard covers the page instead of shrinking it: a sheet's bottom sits under it.

import { useEffect, useState } from "react";
import s from "./phone.module.css";

const SIM_HEIGHT = 336;
const typing = (el: Element | null) =>
  !!el?.closest("[role=dialog]") &&
  (el.matches("textarea") || (el.matches("input") && !el.matches("[type=checkbox], [type=radio], [type=button]")));

export function useKeyboard(mode: "sim" | "real") {
  const [focused, setFocused] = useState(false);
  const [real, setReal] = useState({ inset: 0, viewport: 0 });
  useEffect(() => {
    const update = () => setFocused(typing(document.activeElement));
    const later = () => requestAnimationFrame(update);
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", later);
    return () => {
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", later);
    };
  }, []);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () =>
      setReal({
        inset: Math.max(0, Math.round(document.documentElement.clientHeight - vv.height - vv.offsetTop)),
        viewport: Math.round(vv.height),
      });
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);
  const inset = mode === "sim" ? (focused ? SIM_HEIGHT : 0) : real.inset;
  useEffect(() => {
    document.documentElement.style.setProperty("--kb", `${inset}px`);
    document.documentElement.toggleAttribute("data-kb", inset > 0);
    // The field being typed in stays in sight above the keyboard.
    requestAnimationFrame(() => document.activeElement?.scrollIntoView?.({ block: "nearest" }));
  }, [inset]);
  return { inset, showSim: mode === "sim" && focused, viewport: real.viewport };
}

/** The stand-in keyboard. Taps pass through it, so treat what's under it as hidden. */
export function SimKeyboard() {
  const rows = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
  return (
    <div className={s.keyboard} style={{ height: SIM_HEIGHT }} aria-hidden="true" data-proto-chrome="">
      <div className={s.suggestions}>Simulated keyboard · taps pass through</div>
      {rows.map((row) => (
        <div key={row} className={s.keyRow}>
          {[...row].map((key) => (
            <span key={key} className={s.key}>
              {key}
            </span>
          ))}
        </div>
      ))}
      <div className={s.keyRow}>
        <span className={s.key} data-wide="">
          space
        </span>
      </div>
    </div>
  );
}

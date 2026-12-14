"use client";
// PROTOTYPE (#618), throwaway. Arc's controls at the picked sizes, each measured from what the browser paints, then
// every Lane name the picker re-values with its value in each set and the library record it came from, and how the
// spacing scale was derived from the library's observed values. Never merge; never deploy.
import "./specimen.css";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { Textarea } from "@/components/arc/textarea/textarea";
import { Checkbox } from "@/components/arc/checkbox/checkbox";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import data from "@/app/proto-sizes/sizes.json";

type Set = Record<string, { value: string; source: string }>;
const NAMES = Object.keys(data.current);
const STEPS = Object.keys(data.spacing.today);

// Reads the picker's style element after mount only, so the server's HTML and the first client render agree.
function useStyleChange() {
  const [tick, bump] = useState(0);
  useEffect(() => {
    const on = () => requestAnimationFrame(() => bump((n) => n + 1));
    window.addEventListener("proto-618", on);
    on();
    return () => window.removeEventListener("proto-618", on);
  }, []);
  const el = tick === 0 ? null : document.getElementById("proto-618-sizes");
  return { size: el?.dataset.size ?? "?", spacing: el?.dataset.spacing ?? "?", touch: el?.dataset.touch === "1" };
}

function Measured({ label, children }: { label: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [h, setH] = useState("");
  const shown = useStyleChange();
  useEffect(() => {
    const target = ref.current?.querySelector("[data-measure]") ?? ref.current?.firstElementChild;
    if (target) setH(`${Math.round(target.getBoundingClientRect().height * 10) / 10}px`);
  });
  return (
    <div className="proto-measured" ref={ref} data-shown={`${shown.size}-${shown.spacing}`}>
      {children}
      <span className="proto-measure-label">
        {label} · <b>{h}</b>
      </span>
    </div>
  );
}

export function Specimen() {
  const shown = useStyleChange();
  const [segment, setSegment] = useState("open");
  const [ticked, setTicked] = useState(true);
  const resolved = (name: string) =>
    shown.size === "?" ? "" : getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const max = Math.max(...data.spacing.frequencies.map(([, n]) => n));

  return (
    <main className="proto-specimen">
      <header>
        <h1>Sizes and spacing specimen</h1>
        <p>
          Showing sizes <b>{shown.size}</b>, spacing <b>{shown.spacing}</b>
          {shown.touch ? ", touch" : ""}. Heights are measured from what the browser paints.
        </p>
      </header>

      <section>
        <h2>Controls</h2>
        <div className="proto-row">
          <Measured label="Button sm">
            <Button variant="secondary" size="sm">
              Edit
            </Button>
          </Measured>
          <Measured label="Button md">
            <Button variant="primary">Pick up</Button>
          </Measured>
          <Measured label="Button lg">
            <Button variant="primary" size="lg">
              Submit Request
            </Button>
          </Measured>
          <Measured label="Ghost md">
            <Button variant="ghost">Cancel</Button>
          </Measured>
        </div>
        <div className="proto-fields">
          <Input label="Title" defaultValue="Checkout asks returning customers for their card again" />
          <Textarea
            label="Problem"
            defaultValue="Returning customers on the annual plan give up at the payment step."
          />
          <Checkbox label="Notify the Requester" checked={ticked} onCheckedChange={(v) => setTicked(v === true)} />
          <SegmentedControl
            label="Status"
            value={segment}
            onValueChange={setSegment}
            options={[
              { value: "open", label: "Open" },
              { value: "progress", label: "In progress" },
              { value: "done", label: "Done" },
            ]}
          />
        </div>
      </section>

      <section>
        <h2>Lane&rsquo;s size names</h2>
        <table className="proto-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Today</th>
              <th>Standard</th>
              <th>Compact</th>
              <th>Touch (std / compact)</th>
              <th>Painting now</th>
              <th>Library record (Standard)</th>
            </tr>
          </thead>
          <tbody>
            {NAMES.map((n) => {
              const today = (data.current as Record<string, string>)[n];
              const std = (data.standard as Set)[n];
              const cmp = (data.compact as Set)[n];
              const ts = (data.touch.standard as Set)[n];
              const tc = (data.touch.compact as Set)[n];
              return (
                <tr key={n}>
                  <td>
                    <code>{n}</code>
                  </td>
                  <td>{today.length > 14 ? "calc(…)" : today}</td>
                  <td data-changed={std.value !== today || undefined}>{std.value}</td>
                  <td data-changed={cmp.value !== std.value || undefined}>{cmp.value}</td>
                  <td>{ts ? `${ts.value} / ${tc.value}` : ""}</td>
                  <td>
                    <code>{resolved(n)}</code>
                  </td>
                  <td>
                    <code>{std.source}</code>
                    {cmp.source !== std.source ? (
                      <>
                        <br />
                        <code>compact: {cmp.source}</code>
                      </>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="proto-note">
          Unchanged in every set: icon sizes (12–24px; the library&rsquo;s 14, 16, 18 and 24 are already Lane&rsquo;s),
          the 24–44px inner sizes (already the library&rsquo;s button heights), Request rows at 44px (the
          library&rsquo;s list row is 44px too), badges, popover width, type sizes and weights, radii.
        </p>
        <p className="proto-note">
          Not on the picker: the sidebar&rsquo;s width. Its 256px default is a number in code too (A112: chosen so
          &ldquo;Daniel Okafor&rdquo; fits beside the row&rsquo;s buttons). The library&rsquo;s default is 244px and it
          can be dragged from 192 to 330px; drag Lane&rsquo;s sidebar edge to try it.
        </p>
      </section>

      <section>
        <h2>How the spacing scale was derived</h2>
        <p>
          The library has no scale. Its stylesheets declare padding, margin, gap and inset values; each bar is one
          value, weighted by how often the declaration is used. <b>Kept</b>: even whole pixels used at least 25 times,
          and above 40px multiples of 8 used at least 7 times. Odd values (1, 3, 5, 7…) are nudges beside borders and
          icons.
        </p>
        <div className="proto-bars">
          {data.spacing.frequencies
            .filter(([px]) => px <= 100)
            .map(([px, n]) => (
              <div key={px} className="proto-bar" data-kept={data.spacing.kept.includes(px) || undefined}>
                <span style={{ height: `${(n / max) * 100}%` }} />
                <small>{px}</small>
              </div>
            ))}
        </div>
        <p className="proto-note">
          Kept: {data.spacing.kept.join(", ")}px. Dropped ({data.spacing.dropped.length} values):{" "}
          {data.spacing.dropped
            .filter(([, n]) => n >= 5)
            .map(([px, n]) => `${px} (${n})`)
            .join(", ")}
          , and {data.spacing.dropped.filter(([, n]) => n < 5).length} values used under 5 times.
        </p>
        <table className="proto-table">
          <thead>
            <tr>
              <th>Lane name</th>
              <th>Uses in Lane</th>
              <th>Today</th>
              <th>Grid</th>
              <th>Snug</th>
              <th>Tight</th>
              <th>Painting now</th>
            </tr>
          </thead>
          <tbody>
            {STEPS.map((s) => {
              const today = (data.spacing.today as Record<string, number>)[s];
              const v = (k: "grid" | "snug" | "tight") => (data.spacing.scales[k] as Record<string, number>)[s];
              return (
                <tr key={s}>
                  <td>
                    <code>--space-{s}</code>
                  </td>
                  <td>{USES[s]}</td>
                  <td>{today}px</td>
                  {(["grid", "snug", "tight"] as const).map((k) => (
                    <td key={k} data-changed={v(k) !== today || undefined}>
                      {v(k)}px
                    </td>
                  ))}
                  <td>
                    <code>{resolved(`--space-${s}`)}</code>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="proto-note">
          <code>--space-1</code> stays 4px in every scale: Lane multiplies it in 624 <code>calc()</code>s, row and
          header heights included, so it is a unit rather than a step. Those calcs already give Lane 6px and 10px (1.5
          and 2.5 × 4px), the library&rsquo;s two most-used values that Lane&rsquo;s names lack.
        </p>
      </section>
    </main>
  );
}

// Counted from src/**/*.css on this branch (var(--space-N) uses, calc multiples included).
const USES: Record<string, number> = {
  1: 838,
  2: 297,
  3: 184,
  4: 153,
  5: 46,
  6: 87,
  8: 57,
  10: 6,
  12: 5,
  16: 7,
  20: 1,
  24: 1,
};

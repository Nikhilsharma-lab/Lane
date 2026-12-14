"use client";
// PROTOTYPE (#617), throwaway. Everything here paints from theme names; the contrast table measures what the browser
// actually draws (each colour is drawn on a canvas and read back), so it follows whichever palette the picker set.
import "./specimen.css";
import { useEffect, useState, type CSSProperties } from "react";
import { BookOpen, CreditCard, Bug, Sparkles, Rocket, UserRound, Leaf } from "lucide-react";
import { Alert } from "@/components/arc/alert/alert";
import { Badge } from "@/components/arc/badge/badge";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { Textarea } from "@/components/arc/textarea/textarea";
import { Checkbox } from "@/components/arc/checkbox/checkbox";
import { Switch } from "@/components/arc/switch/switch";
import { RadioGroup } from "@/components/arc/radio-group/radio-group";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import palettes from "@/app/proto-colours/palettes.json";

const TONES = [
  ["teal", "Onboarding", Rocket],
  ["sky", "Account", UserRound],
  ["orchid", "Research", Sparkles],
  ["violet", "Feature", BookOpen],
  ["rose", "Bug", Bug],
  ["amber", "Billing", CreditCard],
  ["green", "Growth", Leaf],
] as const;

const PAIRS: [string, string, string][] = [
  ["Text on the primary fill", "--primary-foreground", "--primary"],
  ["Primary fill against the page", "--primary", "--background"],
  ["Primary fill against the card", "--primary", "--card"],
  ["Link and focus on the card", "--lane-link-ink", "--card"],
  ["Link and focus on the page", "--lane-link-ink", "--background"],
  ["Body text on the card", "--foreground", "--card"],
  ["Body text on the page", "--foreground", "--background"],
  ["Muted text on the card", "--lane-text-muted", "--card"],
  ["Muted text on the muted surface", "--lane-text-muted", "--lane-surface-muted"],
  ["Sidebar text on the sidebar", "--sidebar-foreground", "--sidebar"],
  ["Warning as text on the card", "--lane-warning", "--card"],
  ["Warning as text on the page", "--lane-warning", "--background"],
  ["Warning words on the warning wash", "--lane-warning-ink", "--lane-warning-soft"],
  ["Success as text on the card", "--lane-success", "--card"],
  ["Info as text on the card", "--lane-info", "--card"],
  ["Destructive as text on the card", "--destructive", "--card"],
  ["Text on the destructive fill", "--destructive-foreground", "--destructive"],
  ...TONES.map(([t]) => [`Tone ${t} as text on the card`, `--lane-tone-${t}`, "--card"] as [string, string, string]),
];

const NAMES = Object.keys(palettes.peach.light);

function paint(value: string, under: [number, number, number]) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext("2d", { willReadFrequently: true, colorSpace: "display-p3" })!;
  ctx.fillStyle = `color(display-p3 ${under.map((c) => c / 255).join(" ")})`;
  ctx.fillRect(0, 0, 1, 1);
  const probe = document.createElement("span");
  probe.style.color = value;
  document.body.appendChild(probe);
  ctx.fillStyle = getComputedStyle(probe).color;
  probe.remove();
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1, { colorSpace: "display-p3" }).data;
  return [r, g, b] as [number, number, number];
}
const lum = (rgb: number[]) =>
  rgb
    .map((c) => c / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((s, c, i) => s + c * [0.2289746, 0.6917385, 0.0792869][i], 0);
const contrast = (a: number[], b: number[]) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

type Row = { label: string; ratio: number; fg: string; bg: string };

function measure(): { rows: Row[]; values: Record<string, string>; palette: string } {
  const root = getComputedStyle(document.documentElement);
  const read = (name: string) => root.getPropertyValue(name).trim();
  const card = paint(`var(--card)`, [255, 255, 255]);
  const rows = PAIRS.map(([label, fg, bg]) => {
    if (!read(fg) || !read(bg)) return { label, ratio: Number.NaN, fg, bg };
    const back = paint(read(bg), card);
    const fore = paint(read(fg), back);
    return { label, ratio: contrast(fore, back), fg, bg };
  });
  const values = Object.fromEntries(NAMES.map((n) => [n, read(n)]));
  const palette = (document.getElementById("proto-617") as HTMLStyleElement | null)?.dataset.palette ?? "current";
  return { rows, values, palette };
}

export function Specimen() {
  const [state, setState] = useState<ReturnType<typeof measure> | null>(null);
  const [radio, setRadio] = useState("medium");
  const [segment, setSegment] = useState("open");
  const [on, setOn] = useState(true);
  const [ticked, setTicked] = useState(true);

  useEffect(() => {
    const run = () => setState(measure());
    run();
    const observer = new MutationObserver(() => requestAnimationFrame(run));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    observer.observe(document.head, { childList: true, subtree: true, characterData: true, attributes: true });
    return () => observer.disconnect();
  }, []);

  return (
    <div className="proto-specimen">
      <section>
        <h2>Buttons and links</h2>
        <div className="proto-stack">
          <div className="proto-row">
            <Button variant="primary">Pick up</Button>
            <Button variant="primary" size="sm">
              Create Request
            </Button>
            <Button variant="secondary">Edit Request</Button>
            <Button variant="ghost">Cancel</Button>
            <Button variant="danger">Delete Request</Button>
            <Button variant="primary" disabled>
              Pick up
            </Button>
          </div>
          <p>
            Read the{" "}
            <a className="proto-link" href="#">
              measurement plan
            </a>{" "}
            before you release. Tab here to see the focus ring:{" "}
            <a className="proto-link" href="#">
              Open LAN-128
            </a>
            .
          </p>
        </div>
      </section>

      <div className="proto-cols">
        <section>
          <h2>A form</h2>
          <div className="proto-stack">
            <Input label="Title" defaultValue="Checkout asks returning customers for their card again" />
            <Input
              label="Main metric"
              defaultValue=""
              placeholder="Conversion rate"
              error="Add a main metric before pickup."
            />
            <Textarea
              label="Problem"
              defaultValue="Returning customers on the annual plan give up at the payment step."
            />
            <Checkbox label="Notify the Requester" checked={ticked} onCheckedChange={(v) => setTicked(v === true)} />
            <Switch label="Email me when someone comments" checked={on} onCheckedChange={setOn} />
            <RadioGroup
              label="Priority"
              value={radio}
              onValueChange={setRadio}
              options={[
                { value: "urgent", label: "Urgent" },
                { value: "medium", label: "Medium" },
                { value: "low", label: "Low" },
              ]}
            />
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
          <h2>Alerts and status badges</h2>
          <div className="proto-stack">
            <Alert tone="warning" title="Pick up is blocked">
              Add a goal before pickup. The Requester or an Admin can do this.
            </Alert>
            <Alert tone="danger" title="Couldn't save">
              {"Lane couldn't reach the server. Your changes are still here; try again."}
            </Alert>
            <Alert tone="success" title="Released">
              Measuring starts on 1 December and ends 30 days later.
            </Alert>
            <Alert tone="info" title="Lane's AI checked this Request">
              The problem and goal are clear enough to pick up.
            </Alert>
            <div className="proto-row">
              <Badge>Open</Badge>
              <Badge tone="info">In progress</Badge>
              <Badge tone="warning">Measuring</Badge>
              <Badge tone="success">Done</Badge>
              <Badge tone="danger">Overdue</Badge>
              <Badge tone="warning" size="sm">
                Due today
              </Badge>
            </div>
          </div>
        </section>
      </div>

      <section>
        <h2>{"The seven tones (Arc Pro's tag badges and icon tints; a note on the amber wash)"}</h2>
        <div className="proto-stack">
          <div className="proto-row">
            {TONES.map(([tone, label, Icon]) => (
              <span key={tone} className="proto-tone" style={{ "--t": `var(--lane-tone-${tone})` } as CSSProperties}>
                <Icon data-icon-size="sm" aria-hidden="true" />
                {label}
              </span>
            ))}
          </div>
          <div className="proto-note">Internal note: finance wants the number by plan, not just overall.</div>
          {state && !state.values["--lane-tone-teal"] ? (
            <p>The current theme has no tone names yet, so the badges above fall back to plain text.</p>
          ) : null}
        </div>
      </section>

      <section>
        <h2>Contrast, measured from what the browser paints ({state?.palette ?? "…"})</h2>
        <table className="proto-table">
          <thead>
            <tr>
              <th>Pair</th>
              <th>Sample</th>
              <th>Ratio</th>
            </tr>
          </thead>
          <tbody>
            {state?.rows.map((r) => (
              <tr key={r.label}>
                <td>{r.label}</td>
                <td>
                  <span className="proto-sample" style={{ color: `var(${r.fg})`, background: `var(${r.bg})` }}>
                    Aa Pick up
                  </span>
                </td>
                <td className={r.ratio < (r.label.includes("fill against") ? 3 : 4.5) ? "proto-fail" : undefined}>
                  {Number.isNaN(r.ratio) ? "not set" : `${r.ratio.toFixed(2)}:1`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2>Every colour name the palette sets, as painted now</h2>
        <div className="proto-swatches">
          {NAMES.filter((n) => !n.includes("shadow")).map((n) => (
            <div key={n} className="proto-swatch" title={state?.values[n]}>
              <i style={{ background: `var(${n})` }} />
              <span>
                {n} {state?.values[n] || "not set"}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

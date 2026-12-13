"use client";
// PROTOTYPE (#598), throwaway. Reader: Triage's one next action on Library's long-form reading layout. An
// "On this page" outline that follows the scroll, a wide reading column with the title large, and a Details column
// (the Requester as one row of it) that folds away with ]. Once the title scrolls away, the bar takes it.
import Link from "@/components/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ArrowLeft, ChevronDown, ChevronUp, PanelRight } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Tooltip } from "@/components/arc/tooltip/tooltip";
import { codeOf, journeyOf, nextStep, useStepper, useStubs, when, type ProtoProps } from "./shared";
import {
  ActionButton,
  BlockedReason,
  Conversation,
  Facts,
  Files,
  Goal,
  JourneySteps,
  Prd,
  Problem,
  Related,
  Tags,
} from "./parts";
import styles from "./variant-reader.module.css";

const DETAILS_KEY = "proto-598-reader-details";
const listeners = new Set<() => void>();
function useDetailsColumn() {
  const open = useSyncExternalStore(
    (listener) => (listeners.add(listener), () => void listeners.delete(listener)),
    () => localStorage.getItem(DETAILS_KEY) !== "0",
    () => true,
  );
  const toggle = () => {
    localStorage.setItem(DETAILS_KEY, open ? "0" : "1");
    for (const listener of listeners) listener();
  };
  return { open, toggle };
}

export function ReaderVariant({ detail, rows, viewer }: ProtoProps) {
  const router = useRouter();
  const { request } = detail;
  const journey = journeyOf(detail);
  const step = nextStep(detail, viewer, journey);
  const stepper = useStepper(rows, request.id);
  const stubs = useStubs();
  const details = useDetailsColumn();
  const scroller = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [current, setCurrent] = useState("problem");
  const [titleGone, setTitleGone] = useState(false);
  const outline = [
    { id: "problem", label: "Problem to solve" },
    { id: "goal", label: "Goal" },
    { id: "prd", label: "PRD or brief" },
    ...(detail.attachments.length ? [{ id: "files", label: `Files (${detail.attachments.length})` }] : []),
    { id: "journey", label: "Journey" },
    { id: "conversation", label: `Conversation (${detail.comments.length + stubs.comments.length})` },
  ];

  // "On this page" follows the section nearest the top; the bar takes the title once it scrolls away.
  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    // The current section is the last one whose top has passed a line near the top; at the very bottom, the last one.
    const follow = () => {
      const nodes = [...root.querySelectorAll<HTMLElement>("[data-proto-section]")];
      const line = root.getBoundingClientRect().top + 120;
      const atBottom = root.scrollTop + root.clientHeight >= root.scrollHeight - 4;
      const passed = nodes.filter((node) => node.getBoundingClientRect().top <= line);
      const shown = atBottom ? nodes.at(-1) : (passed.at(-1) ?? nodes[0]);
      if (shown) setCurrent(shown.id);
    };
    root.addEventListener("scroll", follow, { passive: true });
    follow();
    const title = new IntersectionObserver(([entry]) => setTitleGone(!entry.isIntersecting), { root });
    if (titleRef.current) title.observe(titleRef.current);
    return () => (root.removeEventListener("scroll", follow), title.disconnect());
  }, [request.id]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable) return;
      if (event.key === "]") details.toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const open = (id: string) => router.replace(`/proto-request-page/${id}?v=3`, { scroll: false });

  return (
    <div className={styles.root}>
      <header className={styles.bar}>
        <Link href="/proto-requests-list?v=1" className={styles.back} aria-label="Back to Requests">
          <ArrowLeft aria-hidden="true" />
        </Link>
        <span className={styles.barTitle} data-shown={titleGone || undefined} aria-hidden={!titleGone}>
          <span className={styles.code}>{codeOf(request)}</span>
          {request.title}
        </span>
        <span className={styles.spacer} />
        {stepper.index >= 0 && (
          <span className={styles.stepper} role="group" aria-label={`Request ${stepper.index + 1} of ${stepper.total}`}>
            <span aria-hidden="true">
              {stepper.index + 1} / {stepper.total}
            </span>
            <Tooltip content="Previous Request (K)" side="bottom">
              <Button
                variant="ghost"
                size="sm"
                aria-label="Previous Request"
                disabled={!stepper.hasPrevious}
                onClick={() => stepper.go(-1)}
              >
                <ChevronUp aria-hidden="true" />
              </Button>
            </Tooltip>
            <Tooltip content="Next Request (J)" side="bottom">
              <Button
                variant="ghost"
                size="sm"
                aria-label="Next Request"
                disabled={!stepper.hasNext}
                onClick={() => stepper.go(1)}
              >
                <ChevronDown aria-hidden="true" />
              </Button>
            </Tooltip>
          </span>
        )}
        <ActionButton step={step} stubs={stubs} />
        <Tooltip content={`${details.open ? "Hide" : "Show"} details (])`} side="bottom">
          <Button
            variant="ghost"
            size="sm"
            aria-label="Details column"
            aria-pressed={details.open}
            onClick={details.toggle}
          >
            <PanelRight aria-hidden="true" />
          </Button>
        </Tooltip>
      </header>
      <div ref={scroller} className={styles.scroller}>
        <div className={styles.page} data-details={details.open || undefined}>
          <nav className={styles.outline} aria-label="On this page">
            <p className={styles.outlineTitle}>On this page</p>
            <ul>
              {outline.map((item) => (
                <li key={item.id}>
                  <a
                    href={`#${item.id}`}
                    aria-current={current === item.id ? "location" : undefined}
                    onClick={(event) => {
                      event.preventDefault();
                      document.getElementById(item.id)?.scrollIntoView({ block: "start" });
                      setCurrent(item.id);
                    }}
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <article className={styles.article}>
            <header className={styles.titleBlock}>
              <Tags detail={detail} journey={journey} />
              <h1 ref={titleRef} className={styles.title}>
                {request.title}
              </h1>
              <p className={styles.byline}>
                {codeOf(request)}, filed by {request.creatorName ?? "a former member"},{" "}
                {when(String(request.createdAt))}
                {request.projectName ? `, in ${request.projectName}` : ""}
              </p>
            </header>
            <BlockedReason step={step} />
            <Problem detail={detail} />
            <Goal detail={detail} />
            <Prd detail={detail} />
            <Files detail={detail} />
            <JourneySteps detail={detail} journey={journey} />
            <Conversation detail={detail} viewer={viewer} stubs={stubs} />
          </article>
          {details.open && (
            <aside className={styles.details} aria-label="Details">
              <p className={styles.outlineTitle}>Details</p>
              <dl className={styles.requester}>
                <dt>Requester</dt>
                <dd>
                  {request.creatorName ?? "Former member"}
                  {request.guestSubmission &&
                    ` (Guest${request.guestSubmission.takenOnByName ? `, taken on by ${request.guestSubmission.takenOnByName}` : ""})`}
                </dd>
              </dl>
              <Facts detail={detail} journey={journey} />
              <Related detail={detail} rows={rows} onOpen={open} />
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}

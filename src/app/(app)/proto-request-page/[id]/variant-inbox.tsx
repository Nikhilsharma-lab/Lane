"use client";
// PROTOTYPE (#598), throwaway. Inbox: Arc Pro Inbox triage's open item at full width. A bar with the stepper and the
// one next action, the record in one column (Problem and Goal first), the Requester's details in a side panel that
// folds away (] or the panel button) and stays folded in this browser.
import Link from "@/components/link";
import { useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { ArrowLeft, ChevronDown, ChevronUp, PanelRight } from "lucide-react";
import { Avatar } from "@/components/arc/avatar/avatar";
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
  RequesterCard,
  Tags,
} from "./parts";
import styles from "./variant-inbox.module.css";

const PANEL_KEY = "proto-598-inbox-panel";
const listeners = new Set<() => void>();
function usePanel() {
  const open = useSyncExternalStore(
    (listener) => (listeners.add(listener), () => void listeners.delete(listener)),
    () => localStorage.getItem(PANEL_KEY) !== "0",
    () => true,
  );
  const toggle = () => {
    localStorage.setItem(PANEL_KEY, open ? "0" : "1");
    for (const listener of listeners) listener();
  };
  return { open, toggle };
}

export function InboxVariant({ detail, rows, viewer }: ProtoProps) {
  const router = useRouter();
  const { request } = detail;
  const journey = journeyOf(detail);
  const step = nextStep(detail, viewer, journey);
  const stepper = useStepper(rows, request.id);
  const stubs = useStubs();
  const panel = usePanel();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable) return;
      if (event.key === "]") panel.toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const open = (id: string) => router.replace(`/proto-request-page/${id}?v=2`, { scroll: false });

  return (
    <div className={styles.root}>
      <header className={styles.bar}>
        <Link href="/proto-requests-list?v=1" className={styles.back}>
          <ArrowLeft aria-hidden="true" />
          Requests
        </Link>
        <span className={styles.code}>{codeOf(request)}</span>
        {stepper.index >= 0 && (
          <span className={styles.stepper} role="group" aria-label={`Request ${stepper.index + 1} of ${stepper.total}`}>
            <span aria-hidden="true">
              {stepper.index + 1} of {stepper.total}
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
        <span className={styles.spacer} />
        <ActionButton step={step} stubs={stubs} />
        <Tooltip content={`${panel.open ? "Hide" : "Show"} details (])`} side="bottom">
          <Button
            variant="ghost"
            size="sm"
            aria-label="Details panel"
            aria-pressed={panel.open}
            aria-controls="proto-inbox-panel"
            onClick={panel.toggle}
          >
            <PanelRight aria-hidden="true" />
          </Button>
        </Tooltip>
      </header>
      <div className={styles.page} data-panel={panel.open || undefined}>
        <main className={styles.main}>
          <div className={styles.column}>
            <header className={styles.titleBlock}>
              <h1 className={styles.title}>{request.title}</h1>
              <p className={styles.byline}>
                <Avatar name={request.creatorName ?? "Former member"} size="sm" aria-hidden="true" />
                <span>
                  Filed by {request.creatorName ?? "a former member"}, {when(String(request.createdAt))}
                </span>
                <Tags detail={detail} journey={journey} />
              </p>
            </header>
            <BlockedReason step={step} />
            <Problem detail={detail} />
            <Goal detail={detail} />
            <Prd detail={detail} />
            <Files detail={detail} />
            <JourneySteps detail={detail} journey={journey} />
            <Conversation detail={detail} viewer={viewer} stubs={stubs} />
          </div>
        </main>
        {panel.open && (
          <aside id="proto-inbox-panel" className={styles.panel} aria-label="Details">
            <RequesterCard detail={detail} />
            <Facts detail={detail} journey={journey} />
            <Related detail={detail} rows={rows} onOpen={open} />
          </aside>
        )}
      </div>
    </div>
  );
}

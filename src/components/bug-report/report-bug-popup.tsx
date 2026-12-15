"use client";

import { useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Alert } from "@/components/arc/alert/alert";
import { Button } from "@/components/arc/button/button";
import { Textarea } from "@/components/arc/textarea/textarea";
import { useToastStack } from "@/components/arc/toast-stack/toast-stack";
import { Dialog, DialogClose, DialogContent } from "@/components/popup/adaptive-dialog";
import type { ReturnFocus } from "@/components/popup/focus";
import { fileBugReport, prepareBugReport } from "@/app/(app)/bug-report-actions";
import { callAction } from "@/lib/action-call";
import { BUG_REPORT_COPY, BUG_REPORT_EMAIL, BUG_REPORT_MAX, browserName } from "@/lib/bug-report-rules";
import { charactersLeftNote } from "@/lib/character-count";
import { thrownMessage } from "@/lib/failure-messages";
import type { BugReportFrame } from "./report-bug";
import styles from "./report-bug.module.css";

const COPY = BUG_REPORT_COPY;
/** How many characters left the counter is read out at, so a screen reader hears it without hearing every key. */
const SPOKEN_AT = [0, 10, 100, 500, 1_000];

/**
 * #637 (#599, #606): the Report a bug popup, Lane's one popup (#263) with its unsaved-text guard. The note is required
 * and capped at 5,000 characters, with Lane's one counter from 4,000. "Sent with your report" shows what goes with
 * it; the server takes all of it but the page's path from the session and itself. Send report (or ⌘/Ctrl+Enter) makes
 * Prepare's and File's two calls. Sent, the popup closes with a toast; failed, an Alert says why, the text stays and
 * Send report becomes Try again. Cancel discards on purpose; a stray close with text asks first.
 */
export function ReportBugPopup({
  orgId,
  workspaceName,
  fullName,
  email,
  build,
  open,
  onOpenChange,
  returnFocus,
}: BugReportFrame & { open: boolean; onOpenChange: (open: boolean) => void; returnFocus: ReturnFocus }) {
  const { toast } = useToastStack();
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const [failedOnce, setFailedOnce] = useState(false);
  const [sending, setSending] = useState(false);
  const note = useRef<HTMLTextAreaElement>(null);

  const counter = charactersLeftNote(text, BUG_REPORT_MAX);
  const left = BUG_REPORT_MAX - text.length;
  const step = SPOKEN_AT.find((at) => left <= at) ?? null;
  const [spoken, setSpoken] = useState<{ step: number | null; words: string }>({ step: null, words: "" });
  if (spoken.step !== step) setSpoken({ step, words: counter ?? "" });

  const pagePath = open ? window.location.pathname : "";
  const mac = open && /Mac|iPhone|iPad/.test(navigator.userAgent);

  function close(next: boolean) {
    if (next) return onOpenChange(true);
    setText("");
    setError("");
    setFailure(null);
    setFailedOnce(false);
    onOpenChange(false);
  }

  function failed(words: string) {
    setFailure(words);
    setFailedOnce(true);
  }

  async function send() {
    if (sending) return;
    if (!text.trim()) {
      setError(COPY.noteEmpty);
      note.current?.focus();
      return;
    }
    setSending(true);
    setFailure(null);
    try {
      const prepared = await callAction(() => prepareBugReport({ orgId, text }));
      if (!("ok" in prepared)) return failed(prepared.error);
      const filed = await callAction(() => fileBugReport({ orgId, reportId: prepared.reportId, text, pagePath }));
      if (!("ok" in filed)) return failed(filed.error);
      close(false);
      toast({ id: "bug-report-sent", type: "success", title: COPY.sent });
    } catch (thrown) {
      failed(thrownMessage(thrown, COPY.failed));
    } finally {
      setSending(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void send();
  }

  function keyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey) || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void send();
  }

  const facts: [string, string][] = [
    [COPY.facts.page, pagePath],
    [COPY.facts.workspace, workspaceName],
    [COPY.facts.name, fullName],
    [COPY.facts.email, email],
    [COPY.facts.browser, open ? browserName(navigator.userAgent) : ""],
    [COPY.facts.build, build],
  ];

  return (
    <Dialog guardTypedText dismissible={!sending} open={open} onOpenChange={close}>
      <DialogContent title={COPY.title} description={COPY.description} returnFocus={returnFocus} data-bug-report="">
        <form className={styles.form} onSubmit={submit} onKeyDown={keyDown} noValidate>
          <Textarea
            ref={note}
            label={COPY.noteLabel}
            value={text}
            maxLength={BUG_REPORT_MAX}
            rows={5}
            required
            autoFocus
            error={error || undefined}
            description={counter ?? COPY.noteHint}
            onChange={(event) => {
              setText(event.target.value);
              setError("");
            }}
          />
          <p className="sr-only" aria-live="polite">
            {spoken.words}
          </p>
          <section className={styles.sent} aria-labelledby="bug-report-sent-with">
            <h3 id="bug-report-sent-with" className={styles.sentTitle}>
              {COPY.sentWith}
            </h3>
            <dl className={styles.facts}>
              {facts.map(([label, value]) => (
                <div key={label} className={styles.fact}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </section>
          {failure &&
            (failure === COPY.failed ? (
              <Alert tone="danger" title="Couldn’t send your report.">
                <>
                  Try again, or email <a href={`mailto:${BUG_REPORT_EMAIL}`}>{BUG_REPORT_EMAIL}</a>.
                </>
              </Alert>
            ) : (
              <Alert tone="danger" title={failure} />
            ))}
          <div className={styles.actions}>
            <span className={styles.shortcut}>{mac ? COPY.shortcutMac : COPY.shortcutOther}</span>
            <DialogClose asChild>
              <Button type="button" variant="ghost">
                {COPY.cancel}
              </Button>
            </DialogClose>
            <Button type="submit" variant="primary" loading={sending}>
              {failedOnce ? COPY.tryAgain : COPY.send}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

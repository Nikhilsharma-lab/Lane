"use client";

import { useRef, useState, type ClipboardEvent, type DragEvent, type FormEvent, type KeyboardEvent } from "react";
import { Alert } from "@/components/arc/alert/alert";
import { Button } from "@/components/arc/button/button";
import { FileUpload, type FileUploadItem } from "@/components/arc/file-upload/file-upload";
import { Textarea } from "@/components/arc/textarea/textarea";
import { useToastStack } from "@/components/arc/toast-stack/toast-stack";
import { Dialog, DialogClose, DialogContent } from "@/components/popup/adaptive-dialog";
import type { ReturnFocus } from "@/components/popup/focus";
import { fileBugReport, prepareBugReport } from "@/app/(app)/bug-report-actions";
import { uploadToSignedUrl } from "@/app/(app)/intake/intake-uploads-signed-url";
import { callAction } from "@/lib/action-call";
import {
  BUG_REPORT_COPY,
  BUG_REPORT_EMAIL,
  BUG_REPORT_FAILED,
  BUG_REPORT_MAX,
  MAX_SCREENSHOT_BYTES,
  SCREENSHOT_ACCEPT,
  browserName,
  type BugReportFailure,
  screenshotRefusal,
} from "@/lib/bug-report-rules";
import { charactersLeftNote } from "@/lib/character-count";
import { isOfflineError } from "@/lib/failure-messages";
import type { BugReportFrame } from "./report-bug";
import styles from "./report-bug.module.css";

const COPY = BUG_REPORT_COPY;
/** How many characters left the counter is read out at, so a screen reader hears it without hearing every key. */
const SPOKEN_AT = [0, 10, 100, 500, 1_000];

/**
 * Each listed image with Lane's reason beside it, or none. Lane's words replace Arc's own ("This file type is not
 * accepted."), and the first three images Lane takes go; any after them are refused. Read again on every change, so
 * removing one of the three lets the next listed image go.
 */
function withReasons(items: FileUploadItem[]): FileUploadItem[] {
  let taken = 0;
  return items.map((item) => {
    const error = screenshotRefusal(item.file, taken);
    if (!error) taken++;
    return error === item.error ? item : { ...item, error };
  });
}

/** The files a paste or a drop carries, if any; any that isn't an image is listed with its reason. */
const imagesIn = (transfer: DataTransfer | null) => Array.from(transfer?.files ?? []);

/**
 * #637 and #638 (#599, #606): the Report a bug popup, Lane's one popup (#263) with its unsaved-text guard. The note is
 * required and capped at 5,000 characters, with Lane's one counter from 4,000. Up to three screenshots come by Arc's
 * `FileUpload` (its file button and drop target; without `onUpload`, so it only lists and checks them) or by pasting
 * or dropping into the note, which is Lane's own addition. They wait here until Send. "Sent with your report" shows
 * what goes with it; the server takes all of it but the page's path and the screenshots from the session and itself.
 * Send report (or ⌘/Ctrl+Enter) makes Prepare's call, puts each screenshot at its signed address, then makes File's.
 * Sent, the popup closes with a toast; failed (an upload too), an Alert says why, the text and images stay and Send
 * report becomes Try again. Cancel discards on purpose; a stray close with text asks first (the images alone don't).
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
  const [failure, setFailure] = useState<BugReportFailure | null>(null);
  const [failedOnce, setFailedOnce] = useState(false);
  const [sending, setSending] = useState(false);
  const [screenshots, setScreenshots] = useState<FileUploadItem[]>([]);
  /** What the screenshots' own live line says: Lane's reasons, and images pasted or dropped into the note. */
  const [heard, setHeard] = useState("");
  const pasted = useRef(0);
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
    setScreenshots([]);
    setHeard("");
    onOpenChange(false);
  }

  /** The list as Arc's FileUpload (or a paste) leaves it, with Lane's reasons, announcing each new refusal. */
  function list(items: FileUploadItem[], announceTaken = false) {
    const next = withReasons(items);
    const known = new Set(screenshots.map((item) => item.id));
    const added = next.filter((item) => !known.has(item.id));
    const words = added
      .filter((item) => item.error || announceTaken)
      .map((item) => (item.error ? `${item.file.name}: ${item.error}` : `${item.file.name} added.`));
    if (words.length) setHeard(words.join(" "));
    setScreenshots(next);
  }

  /** Images pasted or dropped into the note join the list, as if picked with the file button. */
  function addToList(files: File[]) {
    const items = files.map((file) => ({ id: `note-${pasted.current++}-${file.name}`, file }));
    list([...screenshots, ...items], true);
  }

  function paste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const files = imagesIn(event.clipboardData);
    if (!files.length || sending) return;
    // A clipboard holding text as well (a copied page) pastes its text too.
    if (!event.clipboardData.getData("text/plain")) event.preventDefault();
    addToList(files);
  }

  /** A file dropped anywhere in the popup but Arc's drop target (which takes its own) joins the list too. */
  function dragOver(event: DragEvent<HTMLFormElement>) {
    if (event.dataTransfer.types.includes("Files")) event.preventDefault();
  }
  function drop(event: DragEvent<HTMLFormElement>) {
    if (event.defaultPrevented || !event.dataTransfer.files.length) return;
    event.preventDefault();
    if (!sending) addToList(imagesIn(event.dataTransfer));
  }

  function failed(why: BugReportFailure) {
    setFailure(why);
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
    const going = screenshots.filter((item) => !item.error).map((item) => item.file);
    const images = going.map(({ name, type, size }) => ({ name, type, size }));
    try {
      const prepared = await callAction(() => prepareBugReport({ orgId, text, images }));
      if (!("ok" in prepared)) return failed(prepared);
      // Any upload failing is the one generic failure: nothing is filed, and the text and images stay for Try again.
      await Promise.all(
        prepared.uploads.map((upload, index) => uploadToSignedUrl(upload.signedUrl, going[index], () => {})),
      );
      const filed = await callAction(() =>
        fileBugReport({
          orgId,
          reportId: prepared.reportId,
          text,
          pagePath,
          screenshots: prepared.uploads.map((upload) => upload.file),
        }),
      );
      if (!("ok" in filed)) return failed(filed);
      close(false);
      toast({ id: "bug-report-sent", type: "success", title: COPY.sent });
    } catch (thrown) {
      failed(isOfflineError(thrown) ? { kind: "offline", error: COPY.offline } : BUG_REPORT_FAILED);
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
        <form
          className={styles.form}
          onSubmit={submit}
          onKeyDown={keyDown}
          onDragOver={dragOver}
          onDrop={drop}
          noValidate
        >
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
            onPaste={paste}
          />
          <p className="sr-only" aria-live="polite">
            {spoken.words}
          </p>
          <FileUpload
            label={COPY.screenshots}
            description={COPY.screenshotsHint}
            accept={SCREENSHOT_ACCEPT}
            maxSize={MAX_SCREENSHOT_BYTES}
            disabled={sending}
            value={screenshots}
            onChange={(items) => list(items)}
          />
          <p className="sr-only" aria-live="polite">
            {heard}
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
            (failure.kind === "failed" ? (
              <Alert tone="danger" title={COPY.failedTitle}>
                <>
                  {COPY.failedHint} <a href={`mailto:${BUG_REPORT_EMAIL}`}>{BUG_REPORT_EMAIL}</a>.
                </>
              </Alert>
            ) : (
              <Alert tone="danger" title={failure.error} />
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

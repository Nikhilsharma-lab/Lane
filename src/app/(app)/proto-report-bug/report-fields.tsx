"use client";
// PROTOTYPE (#599), throwaway. The popup's fields for the dialog (Card) and the drawer (Bar-led): Arc's Textarea and
// File upload, the facts, and Send. Images stay in the browser until Send. Not the final UI.
import { useRef, useState, type ReactNode } from "react";
import { Textarea } from "@/components/arc/textarea/textarea";
import { Button } from "@/components/arc/button/button";
import { Alert } from "@/components/arc/alert/alert";
import { FileUpload, type FileUploadItem } from "./arc/file-upload";
import {
  FAILED,
  Facts,
  IMAGE_LIMIT,
  NOTE_HINT,
  NOTE_LABEL,
  SENT_BODY,
  SENT_TITLE,
  sendOnShortcut,
  useSendKeys,
  useStandInSend,
  type ProtoProps,
} from "./shared";
import styles from "./proto.module.css";

export function ReportFields({
  onDone,
  footerSticky,
  cancel,
  ...props
}: ProtoProps & { onDone: () => void; footerSticky?: boolean; cancel?: ReactNode }) {
  const [note, setNote] = useState("");
  const [images, setImages] = useState<FileUploadItem[]>([]);
  const [empty, setEmpty] = useState(false);
  const { state, send } = useStandInSend();
  const sendKeys = useSendKeys();
  const done = useRef<HTMLButtonElement>(null);
  const tooMany = images.length > IMAGE_LIMIT.count;

  const submit = async () => {
    if (state === "sending") return;
    if (!note.trim()) {
      setEmpty(true);
      return;
    }
    if (tooMany) return;
    if (await send(note)) requestAnimationFrame(() => done.current?.focus());
  };

  if (state === "sent")
    return (
      <div className={styles.done} role="status">
        <p>
          <strong>{SENT_TITLE}.</strong> {SENT_BODY}
        </p>
        <Button ref={done} variant="secondary" onClick={onDone}>
          Done
        </Button>
      </div>
    );

  return (
    <div className={footerSticky ? styles.drawerBody : styles.form}>
      <Textarea
        label={NOTE_LABEL}
        description={NOTE_HINT}
        error={empty ? "Say what went wrong before sending." : undefined}
        value={note}
        rows={5}
        maxLength={5000}
        autoFocus
        readOnly={state === "sending"}
        onChange={(event) => {
          setNote(event.target.value);
          setEmpty(false);
        }}
        onKeyDown={(event) => sendOnShortcut(() => void submit())(event)}
        onPaste={(event) => {
          const pasted = [...event.clipboardData.files].filter((file) => file.type.startsWith("image/"));
          if (!pasted.length) return;
          event.preventDefault();
          setImages((current) => [
            ...current,
            ...pasted.map((file) => ({
              id: crypto.randomUUID(),
              file,
              error: file.size > IMAGE_LIMIT.bytes ? "Larger than 10 MB" : undefined,
            })),
          ]);
        }}
      />
      <FileUpload
        accept="image/png,image/jpeg,image/webp,image/gif"
        maxSize={IMAGE_LIMIT.bytes}
        label="Add screenshots"
        description={`Up to ${IMAGE_LIMIT.count} images, 10 MB each. You can also paste one into the note.`}
        value={images}
        onChange={setImages}
        disabled={state === "sending"}
      />
      {tooMany && (
        <p className={styles.thumbError} role="alert">
          Remove {images.length - IMAGE_LIMIT.count} to send; a report takes {IMAGE_LIMIT.count} images.
        </p>
      )}
      <section className={styles.section} aria-labelledby="proto-599-facts">
        <h3 id="proto-599-facts" className={styles.sectionTitle}>
          Sent with your report
        </h3>
        <Facts {...props} />
      </section>
      {state === "failed" && (
        <Alert tone="danger" title="Not sent">
          {FAILED}
        </Alert>
      )}
      <div className={styles.footer}>
        <span className={styles.footerHint} aria-hidden="true">
          {sendKeys}
        </span>
        {cancel ?? (
          <Button variant="ghost" onClick={onDone} disabled={state === "sending"}>
            Cancel
          </Button>
        )}
        <Button
          onClick={() => void submit()}
          loading={state === "sending"}
          aria-keyshortcuts="Meta+Enter Control+Enter"
        >
          {state === "failed" ? "Try again" : "Send report"}
        </Button>
      </div>
    </div>
  );
}

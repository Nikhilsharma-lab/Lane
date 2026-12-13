"use client";
// PROTOTYPE (#599), throwaway. Version 2, Morph: a Linear-style card (line drawing, title, one line) at the sidebar's
// foot that grows up into a small panel, in the spirit of Arc Pro's Feedback morph. The panel doesn't block the page:
// a press outside or Escape folds it back and keeps the draft. Images show as thumbnails; paste or drop them anywhere
// on the panel. The Announcement bar sits at the top of the page pane, beside the sidebar. Not the final UI.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, LayoutGroup, m, useReducedMotion } from "motion/react";
import { CircleCheck, ImagePlus, X } from "lucide-react";
import { Textarea } from "@/components/arc/textarea/textarea";
import { Button } from "@/components/arc/button/button";
import { motionTokens } from "@/components/arc/motion-tokens";
import { AnnouncementBar } from "./arc/announcement-bar";
import {
  BugRow,
  FAILED,
  Facts,
  IMAGE_LIMIT,
  NOTE_HINT,
  NOTE_LABEL,
  SENT_TITLE,
  sendOnShortcut,
  useSlot,
  useSendKeys,
  useStandInSend,
  useStored,
  type ProtoProps,
} from "./shared";
import { BETA_MESSAGE } from "./messages";
import styles from "./proto.module.css";

type Image = { id: string; file: File; url: string; error?: string };
const SHAPE = "proto-599-morph";

function Art() {
  return (
    <svg
      className={styles.morphArt}
      viewBox="0 0 176 52"
      preserveAspectRatio="xMinYMid meet"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      aria-hidden="true"
    >
      <rect x="8" y="6" width="120" height="40" rx="5" />
      <path d="M8 16h120M18 26h52M18 34h80" />
      <circle cx="148" cy="30" r="11" />
      <path d="M148 19v22M137 30h-6M159 30h6M140 22l-4-4M156 22l4-4M140 38l-4 4M156 38l4 4" />
    </svg>
  );
}

export function MorphVariant(props: ProtoProps) {
  const foot = useSlot("sidebar-foot");
  const top = useSlot("main-top");
  const [folded, setFolded] = useStored("morph-folded");
  const [phase, setPhase] = useState<"idle" | "open" | "sent">("idle");
  const [anchor, setAnchor] = useState<{ left: number; bottom: number } | null>(null);
  const [note, setNote] = useState("");
  const [images, setImages] = useState<Image[]>([]);
  const [dragging, setDragging] = useState(false);
  const [empty, setEmpty] = useState(false);
  const { state, send, reset } = useStandInSend();
  const sendKeys = useSendKeys();
  const reduced = useReducedMotion() ?? false;
  const faceRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const transition = reduced ? { duration: 0 } : motionTokens.spring.morph;
  const fadeIn = reduced
    ? { duration: motionTokens.duration.fast }
    : {
        duration: motionTokens.duration.standard,
        delay: 0.08,
        ease: [...motionTokens.ease.enter] as [number, number, number, number],
      };

  const measure = () => {
    const face = faceRef.current?.getBoundingClientRect();
    if (!face) return;
    const width = Math.min(384, window.innerWidth - 16);
    setAnchor({
      left: Math.max(8, Math.min(face.left, window.innerWidth - width - 8)),
      bottom: Math.max(8, window.innerHeight - face.bottom),
    });
  };
  const openPanel = () => {
    measure();
    setEmpty(false);
    if (state !== "failed") reset();
    setPhase("open");
  };
  const close = (returnFocus = true) => {
    setPhase("idle");
    if (returnFocus) requestAnimationFrame(() => faceRef.current?.focus({ preventScroll: true }));
  };

  const addImages = (files: File[]) => {
    const pictures = files.filter((file) => file.type.startsWith("image/"));
    if (!pictures.length) return;
    setImages((current) => [
      ...current,
      ...pictures.map((file) => ({
        id: crypto.randomUUID(),
        file,
        url: URL.createObjectURL(file),
        error: file.size > IMAGE_LIMIT.bytes ? "Over 10 MB" : undefined,
      })),
    ]);
  };
  const removeImage = (id: string) =>
    setImages((current) => {
      const gone = current.find((image) => image.id === id);
      if (gone) URL.revokeObjectURL(gone.url);
      return current.filter((image) => image.id !== id);
    });
  const blocked = images.some((image) => image.error) || images.length > IMAGE_LIMIT.count;

  const submit = async () => {
    if (state === "sending") return;
    if (!note.trim()) return setEmpty(true);
    if (blocked) return;
    if (!(await send(note))) return;
    for (const image of images) URL.revokeObjectURL(image.url);
    setNote("");
    setImages([]);
    setPhase("sent");
  };

  useLayoutEffect(() => {
    if (phase === "open") panelRef.current?.querySelector("textarea")?.focus({ preventScroll: true });
    if (phase === "sent") pillRef.current?.focus({ preventScroll: true });
  }, [phase]);
  useEffect(() => {
    if (phase !== "sent") return;
    const timer = setTimeout(() => close(pillRef.current?.contains(document.activeElement) ?? false), 3200);
    return () => clearTimeout(timer);
  });
  // A press outside folds the open panel back and keeps the draft; Escape does too.
  useEffect(() => {
    if (phase !== "open") return;
    const down = (event: PointerEvent) => {
      if (panelRef.current?.contains(event.target as Node)) return;
      if ((event.target as Element).closest?.(".proto-picker")) return;
      close(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      close();
    };
    const resize = () => measure();
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    window.addEventListener("resize", resize);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
      window.removeEventListener("resize", resize);
    };
  });

  const where = anchor ? ({ left: anchor.left, bottom: anchor.bottom } as CSSProperties) : undefined;
  const shown = phase !== "idle";

  const card = folded ? (
    <m.div
      layoutId={shown ? undefined : SHAPE}
      transition={transition}
      style={{ visibility: shown ? "hidden" : undefined }}
    >
      <BugRow onOpen={openPanel} />
    </m.div>
  ) : (
    <div className={styles.morphCard}>
      <m.div
        layoutId={shown ? undefined : SHAPE}
        transition={transition}
        style={{ borderRadius: 10, visibility: shown ? "hidden" : undefined }}
      >
        <button
          ref={faceRef}
          type="button"
          className={styles.morphFace}
          aria-haspopup="dialog"
          aria-expanded={phase === "open"}
          onClick={openPanel}
        >
          <Art />
          <span className={styles.cardTitle}>Report a bug</span>
          <span className={styles.cardBody}>
            Something broken? Tell the Lane team, with a screenshot if you have one.
          </span>
        </button>
      </m.div>
      <button
        type="button"
        className={styles.cardClose}
        aria-label="Fold into a row"
        hidden={shown}
        onClick={() => {
          setFolded(true);
          requestAnimationFrame(() =>
            document.querySelector<HTMLElement>('[data-proto-slot="sidebar-foot"] button')?.focus(),
          );
        }}
      >
        <X strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );

  // The folded row is the face too, so it is the anchor the panel grows from.
  useEffect(() => {
    if (folded) faceRef.current = document.querySelector<HTMLButtonElement>('[data-proto-slot="sidebar-foot"] button');
  });

  return (
    <LayoutGroup id="proto-599">
      {top &&
        createPortal(<AnnouncementBar id="proto-599-morph" messages={[{ id: "beta", message: BETA_MESSAGE }]} />, top)}
      {foot && createPortal(card, foot)}
      {foot &&
        createPortal(
          <AnimatePresence>
            {phase === "open" && (
              <m.div
                key="panel"
                ref={panelRef}
                layoutId={SHAPE}
                transition={transition}
                className={styles.morphPanel}
                style={{ ...where, borderRadius: 16 }}
                role="dialog"
                aria-labelledby="proto-599-morph-title"
                data-dragging={dragging || undefined}
                onPaste={(event) => {
                  const files = [...event.clipboardData.files];
                  if (files.some((file) => file.type.startsWith("image/"))) {
                    event.preventDefault();
                    addImages(files);
                  }
                }}
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  setDragging(false);
                  addImages([...event.dataTransfer.files]);
                }}
              >
                <m.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0, transition: { duration: 0.08 } }}
                  transition={fadeIn}
                  style={{ display: "grid", gap: "var(--space-3)" }}
                >
                  <div className={styles.morphHeader}>
                    <h2 id="proto-599-morph-title">Report a bug</h2>
                    <button
                      type="button"
                      className={styles.cardClose}
                      style={{ position: "static" }}
                      aria-label="Close, keeping your note"
                      onClick={() => close()}
                    >
                      <X strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </div>
                  <Textarea
                    label={NOTE_LABEL}
                    hideLabel
                    placeholder={NOTE_HINT}
                    error={empty ? "Say what went wrong before sending." : undefined}
                    value={note}
                    rows={4}
                    maxLength={5000}
                    readOnly={state === "sending"}
                    onChange={(event) => {
                      setNote(event.target.value);
                      setEmpty(false);
                    }}
                    onKeyDown={sendOnShortcut(() => void submit())}
                  />
                  <div className={styles.section}>
                    <div className={styles.thumbs}>
                      {images.map((image) => (
                        <div key={image.id} className={styles.thumb} title={image.error ?? image.file.name}>
                          <img src={image.url} alt={image.file.name} />
                          <button
                            type="button"
                            aria-label={`Remove ${image.file.name}`}
                            onClick={() => removeImage(image.id)}
                          >
                            <X strokeWidth={2} aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                      {images.length < IMAGE_LIMIT.count && (
                        <button
                          type="button"
                          className={styles.addImages}
                          aria-label="Add screenshots"
                          onClick={() => fileRef.current?.click()}
                        >
                          <ImagePlus strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      )}
                      <input
                        ref={fileRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        multiple
                        hidden
                        onChange={(event) => {
                          addImages([...(event.target.files ?? [])]);
                          event.target.value = "";
                        }}
                      />
                    </div>
                    {blocked ? (
                      <p className={styles.thumbError} role="alert">
                        {images.length > IMAGE_LIMIT.count
                          ? `A report takes ${IMAGE_LIMIT.count} images; remove ${images.length - IMAGE_LIMIT.count}.`
                          : "An image is over 10 MB; remove it to send."}
                      </p>
                    ) : (
                      <p className={styles.footerHint} style={{ margin: 0 }}>
                        Paste or drop screenshots here, up to {IMAGE_LIMIT.count}.
                      </p>
                    )}
                  </div>
                  <details className={styles.disclosure}>
                    <summary>Also sent: this page, your workspace, your name and email, browser, Lane build</summary>
                    <Facts {...props} />
                  </details>
                  {state === "failed" && (
                    <p className={styles.thumbError} role="alert">
                      {FAILED}
                    </p>
                  )}
                  <div className={styles.footer}>
                    <span className={styles.footerHint} aria-hidden="true">
                      {sendKeys}
                    </span>
                    <Button
                      onClick={() => void submit()}
                      loading={state === "sending"}
                      aria-keyshortcuts="Meta+Enter Control+Enter"
                    >
                      {state === "failed" ? "Try again" : "Send"}
                    </Button>
                  </div>
                </m.div>
              </m.div>
            )}
            {phase === "sent" && (
              <m.div
                key="sent"
                ref={pillRef}
                layoutId={SHAPE}
                transition={transition}
                className={styles.sentPill}
                style={{ ...where, borderRadius: 999 }}
                tabIndex={-1}
                role="status"
              >
                <CircleCheck strokeWidth={1.75} aria-hidden="true" />
                {SENT_TITLE}. Thanks.
              </m.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </LayoutGroup>
  );
}

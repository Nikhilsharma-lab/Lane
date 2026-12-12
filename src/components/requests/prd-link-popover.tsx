"use client";
import { useRef, useState } from "react";
import { CheckIcon, PlusIcon } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/arc/popover/popover";
import { ATTACHMENT_ACCEPT, validateAttachmentMetadata } from "@/lib/request-attachments";
import { PRD_ADD, PRD_CHANGE } from "@/lib/request-prd";
import { httpsLinkSchema, USEFUL_LINK_MAX } from "@/lib/request-schema";
import pickerLayout from "./request-picker-layout.module.css";
import { pickerPopoverProps } from "./request-property-pickers";
import styles from "./prd.module.css";

/**
 * The PRD's own button (#532), apart from Attach files and Add link: it adds, replaces or removes the PRD, a link or
 * a file (#533); one replaces the other. The link is checked with the Related link's rule before `onSave`, and a file
 * with the attachments' size and types before `onFile`; each answers an error to show, or null once done. Removing
 * saves an empty link, which removes either. Once one is set it reads "Change PRD or brief", and the PRD's row has its
 * own Remove (`PrdRemoveButton`), which hands focus back to this button by its `id`.
 */
export function PrdLinkPopover({
  id,
  value,
  fileName = null,
  disabled,
  invalid,
  onSave,
  onFile,
}: {
  /** The button's id, where the row's Remove puts focus. */
  id: string;
  value: string;
  /** The PRD file's name, when the PRD is a file. */
  fileName?: string | null;
  disabled?: boolean;
  invalid?: boolean;
  onSave: (link: string) => Promise<string | null> | string | null;
  onFile: (file: File) => Promise<string | null> | string | null;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  function changeOpen(next: boolean) {
    setOpen(next);
    if (next) {
      setDraft(value);
      setError(null);
    }
  }
  async function finish(run: () => Promise<string | null> | string | null) {
    setSaving(true);
    try {
      const failure = await run();
      if (failure) setError(failure);
      else setOpen(false);
    } finally {
      setSaving(false);
    }
  }
  async function save(link: string) {
    const parsed = httpsLinkSchema.safeParse(link);
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      input.current?.focus();
      return;
    }
    await finish(() => onSave(parsed.data));
  }
  /** Save link with nothing typed keeps a PRD file: only Remove file removes it. */
  async function saveLink() {
    if (!draft.trim() && fileName) setOpen(false);
    else await save(draft);
  }
  async function choose(file: File | undefined) {
    if (!file) return;
    const checked = validateAttachmentMetadata({ fileName: file.name, mimeType: file.type, sizeBytes: file.size });
    if (!checked.valid) setError(checked.message);
    else await finish(() => onFile(file));
  }

  return (
    <Popover open={open && !disabled} onOpenChange={changeOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="secondary"
          size="sm"
          disabled={disabled}
          aria-invalid={invalid || undefined}
        >
          <span className={styles.buttonContent}>
            {value || fileName ? <CheckIcon aria-hidden="true" /> : <PlusIcon aria-hidden="true" />}
            <span>{value || fileName ? PRD_CHANGE : PRD_ADD}</span>
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        {...pickerPopoverProps}
        aria-label="PRD or brief link"
        className={pickerLayout.formPanel}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          input.current?.focus();
        }}
      >
        <Input
          ref={input}
          label="PRD or brief link"
          type="url"
          inputMode="url"
          placeholder="https://…"
          maxLength={USEFUL_LINK_MAX}
          value={draft}
          error={error ?? undefined}
          onChange={(event) => {
            setDraft(event.target.value);
            setError(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void saveLink();
            }
          }}
        />
        <input
          ref={fileInput}
          type="file"
          accept={ATTACHMENT_ACCEPT}
          hidden
          aria-label="PRD or brief file"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            void choose(file);
          }}
        />
        <div className={pickerLayout.formActions}>
          {(value || fileName) && (
            <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={() => void save("")}>
              {value ? "Remove link" : "Remove file"}
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={saving}
            onClick={() => {
              setError(null);
              fileInput.current?.click();
            }}
          >
            {fileName ? "Replace file" : "Choose file"}
          </Button>
          <Button type="button" variant="secondary" size="sm" loading={saving} onClick={() => void saveLink()}>
            Save link
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

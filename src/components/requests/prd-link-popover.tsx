"use client";
import { useRef, useState } from "react";
import { CheckIcon, PlusIcon } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/arc/popover/popover";
import { PRD_ADD } from "@/lib/request-prd";
import { httpsLinkSchema, USEFUL_LINK_MAX } from "@/lib/request-schema";
import pickerLayout from "./request-picker-layout.module.css";
import { pickerPopoverProps } from "./request-property-pickers";
import styles from "./prd.module.css";

/**
 * The PRD's own button (#532), apart from Attach files and Add link: it adds, replaces or removes the PRD link. The
 * link is checked with the Related link's rule before `onSave`, which answers an error to show, or null once saved.
 * "PRD as a file" (#533) adds the file choice here.
 */
export function PrdLinkPopover({
  value,
  disabled,
  invalid,
  onSave,
}: {
  value: string;
  disabled?: boolean;
  invalid?: boolean;
  onSave: (link: string) => Promise<string | null> | string | null;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  function changeOpen(next: boolean) {
    setOpen(next);
    if (next) {
      setDraft(value);
      setError(null);
    }
  }
  async function save(link: string) {
    const parsed = httpsLinkSchema.safeParse(link);
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      input.current?.focus();
      return;
    }
    setSaving(true);
    try {
      const failure = await onSave(parsed.data);
      if (failure) setError(failure);
      else setOpen(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Popover open={open && !disabled} onOpenChange={changeOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="secondary" size="sm" disabled={disabled} aria-invalid={invalid || undefined}>
          <span className={styles.buttonContent}>
            {value ? <CheckIcon aria-hidden="true" /> : <PlusIcon aria-hidden="true" />}
            <span>{PRD_ADD}</span>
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
              void save(draft);
            }
          }}
        />
        <div className={pickerLayout.formActions}>
          {value && (
            <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={() => void save("")}>
              Remove link
            </Button>
          )}
          <Button type="button" variant="secondary" size="sm" loading={saving} onClick={() => void save(draft)}>
            Save link
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

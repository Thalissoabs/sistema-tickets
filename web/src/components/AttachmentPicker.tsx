import { useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { t } from "../i18n/en";
import {
  ATTACHMENT_ACCEPT,
  MAX_ATTACHMENTS,
  MAX_ATTACHMENT_BYTES,
  attachmentIssue,
  formatBytes,
} from "../lib/attachments";

interface AttachmentPickerProps {
  id: string;
  files: File[];
  onChange: (files: File[]) => void;
  disabled?: boolean;
  maxFiles?: number;
}

export function AttachmentPicker({
  id,
  files,
  onChange,
  disabled = false,
  maxFiles = MAX_ATTACHMENTS,
}: AttachmentPickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  function handleChange(event: ChangeEvent<HTMLInputElement>): void {
    setError(null);
    const selected = Array.from(event.target.files ?? []);
    if (inputRef.current) inputRef.current.value = "";
    if (selected.length === 0) return;

    const valid: File[] = [];
    for (const file of selected) {
      const issue = attachmentIssue(file);
      if (issue === "unsupported") {
        setError(t("attachments.unsupported", { name: file.name }));
        continue;
      }
      if (issue === "tooLarge") {
        setError(t("attachments.tooLarge", { name: file.name }));
        continue;
      }
      if (issue === "empty") {
        setError(t("attachments.empty", { name: file.name }));
        continue;
      }
      valid.push(file);
    }

    const next = [...files, ...valid];
    if (next.length > maxFiles) {
      setError(t("attachments.limit", { count: maxFiles }));
      onChange(next.slice(0, maxFiles));
      return;
    }
    if (valid.length > 0) onChange(next);
  }

  function remove(index: number): void {
    setError(null);
    onChange(files.filter((_, current) => current !== index));
  }

  return (
    <div className="field">
      <span className="field__label" id={`${id}-label`}>
        {t("attachments.label")} <span className="muted">({t("common.optional")})</span>
      </span>
      <input
        ref={inputRef}
        id={id}
        type="file"
        multiple
        className="sr-only"
        accept={ATTACHMENT_ACCEPT}
        onChange={handleChange}
        disabled={disabled}
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-hint`}
      />
      <div className="file-picker">
        <label htmlFor={id} className="button button--secondary button--small">
          {t("attachments.choose")}
        </label>
        <span className="file-picker__name">
          {files.length === 0
            ? t("attachments.none")
            : t("attachments.selected", { count: files.length, max: maxFiles })}
        </span>
      </div>
      <p id={`${id}-hint`} className="form__hint">
        {t("attachments.hint", { max: maxFiles, size: formatBytes(MAX_ATTACHMENT_BYTES) })}
      </p>

      {files.length > 0 ? (
        <ul className="attachment-picker__list">
          {files.map((file, index) => (
            <li key={`${file.name}-${file.size}-${index}`}>
              <span className="attachment-picker__name">{file.name}</span>
              <span className="muted">{formatBytes(file.size)}</span>
              <button
                type="button"
                className="button button--ghost button--small"
                onClick={() => remove(index)}
                disabled={disabled}
                aria-label={t("attachments.remove", { name: file.name })}
              >
                {t("attachments.removeLabel")}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {error ? (
        <p className="field__error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

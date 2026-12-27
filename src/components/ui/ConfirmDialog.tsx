"use client";

import React from "react";
import { X } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "primary";
  children?: React.ReactNode;
  confirmDisabled?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  tone = "primary",
  children,
  confirmDisabled = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const { t } = useLanguage();
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/35 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xxl border border-hairline bg-canvas p-6">
        <div className="flex items-start justify-between gap-3">
          <h3 id="confirm-dialog-title" className="text-title font-sans font-medium text-ink tracking-tight">
            {title}
          </h3>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1 text-ink-subtle hover:bg-surface-nav-pill hover:text-ink transition"
            aria-label={t.common.closeDialog}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2 text-sm font-sans leading-relaxed text-ink-muted">{description}</p>

        {children && <div className="mt-4">{children}</div>}

        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-pill border border-hairline bg-canvas px-4 py-[10px] text-button font-sans text-ink hover:bg-surface-nav-pill transition"
          >
            {cancelLabel ?? t.common.cancel}
          </button>
          <button
            type="button"
            disabled={confirmDisabled}
            onClick={onConfirm}
            className={`rounded-pill px-4 py-[10px] text-button font-sans text-on-primary transition disabled:cursor-not-allowed disabled:opacity-50 ${
              tone === "danger"
                ? "bg-accent hover:bg-ink border border-accent-line"
                : "bg-primary hover:bg-ink"
            }`}
          >
            {confirmLabel ?? t.common.confirm}
          </button>
        </div>
      </div>
    </div>
  );
}

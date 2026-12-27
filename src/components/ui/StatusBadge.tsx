"use client";

import React from "react";
import { useLanguage } from "@/context/LanguageContext";
import { MedicineStatus, TaskStatus, UrgencyLevel } from "@/types/expilo";

const MEDICINE_STATUS_STYLE: Record<
  MedicineStatus,
  { className: string; dotClass: string }
> = {
  expired: {
    className: "bg-accent-wash text-accent border-accent-line",
    dotClass: "bg-accent",
  },
  expiring_soon: {
    className: "bg-accent-wash text-accent border-accent-line",
    dotClass: "bg-accent",
  },
  needs_review: {
    className: "bg-accent-wash text-accent border-accent-line",
    dotClass: "bg-accent",
  },
  stock_unconfirmed: {
    className: "bg-surface-chip text-ink border-hairline",
    dotClass: "bg-ink-subtle",
  },
  date_verified: {
    className: "bg-surface-chip text-ink border-hairline",
    dotClass: "bg-ink-subtle",
  },
  removed: {
    className: "bg-surface-chip text-ink-subtle border-hairline",
    dotClass: "bg-ink-subtle",
  },
};

export function MedicineStatusBadge({ status }: { status: MedicineStatus }) {
  const { t } = useLanguage();
  const cfg = MEDICINE_STATUS_STYLE[status];
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-sans font-medium leading-snug ${cfg.className}`}
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${cfg.dotClass}`} />
      <span className="break-words">{t.statuses[status]}</span>
    </span>
  );
}

const TASK_STATUS_STYLE: Record<TaskStatus, string> = {
  pending: "bg-accent-wash text-accent border-accent-line",
  awaiting_confirmation: "bg-surface-chip text-ink border-hairline",
  snoozed: "bg-surface-chip text-ink border-hairline",
  completed: "bg-surface-chip text-ink border-hairline",
  dismissed: "bg-surface-chip text-ink-subtle border-hairline",
};

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  const { t } = useLanguage();
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-sans font-medium leading-snug ${TASK_STATUS_STYLE[status]}`}
    >
      {t.taskStatuses[status]}
    </span>
  );
}

const URGENCY_STYLE: Record<UrgencyLevel, string> = {
  critical: "bg-accent-wash text-accent border-accent-line",
  high: "bg-accent-wash text-accent border-accent-line",
  medium: "bg-accent-wash text-accent border-accent-line",
  low: "bg-surface-chip text-ink-subtle border-hairline",
};

export function UrgencyBadge({ urgency }: { urgency: UrgencyLevel }) {
  const { t } = useLanguage();
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-sans font-semibold tracking-wide ${URGENCY_STYLE[urgency]}`}
    >
      {t.urgencies[urgency]}
    </span>
  );
}

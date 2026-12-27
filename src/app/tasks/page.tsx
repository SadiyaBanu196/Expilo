"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Calendar,
  CheckCircle2,
  Clock,
  History,
  ListTodo,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";
import { useExpilo } from "@/context/ExpiloContext";
import { useLanguage } from "@/context/LanguageContext";
import { daysInMonth, formatIsoDate } from "@/lib/dates/parser";
import {
  formatLocalizedDateTime,
  getLocalizedTaskCopy,
  interpolate,
} from "@/lib/i18n";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { SafetyDisclaimer } from "@/components/ui/SafetyDisclaimer";
import { TaskStatusBadge, UrgencyBadge } from "@/components/ui/StatusBadge";
import { ExpiryPrecision, FollowUpTask } from "@/types/expilo";

type TabFilter = "active" | "snoozed" | "completed" | "dismissed";

function isTabFilter(value: string | null): value is TabFilter {
  return (
    value === "active" ||
    value === "snoozed" ||
    value === "completed" ||
    value === "dismissed"
  );
}

function formatLocalDateInput(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function TasksPageContent() {
  const {
    state,
    classifications,
    effectiveNow,
    confirmStock,
    verifyDate,
    removeMedicine,
    completeDisposal,
    snoozeFollowUpTask,
    rescheduleFollowUpTask,
    dismissFollowUpTask,
  } = useExpilo();
  const { locale, t } = useLanguage();

  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const [tab, setTab] = useState<TabFilter>(() =>
    isTabFilter(tabParam) ? tabParam : "active"
  );

  useEffect(() => {
    if (isTabFilter(tabParam)) {
      setTab(tabParam);
    } else if (tabParam === null) {
      setTab("active");
    }
  }, [tabParam]);

  const rescheduleMinDate = formatLocalDateInput(effectiveNow);

  const [dateTask, setDateTask] = useState<FollowUpTask | null>(null);
  const [datePrecision, setDatePrecision] = useState<ExpiryPrecision>("day");
  const [dayValue, setDayValue] = useState("");
  const [monthValue, setMonthValue] = useState("");

  const [disposalTask, setDisposalTask] = useState<FollowUpTask | null>(null);
  const [disposalChecked, setDisposalChecked] = useState(false);
  const [disposalNote, setDisposalNote] = useState("");

  const [rescheduleTarget, setRescheduleTarget] = useState<FollowUpTask | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState("");

  const counts = useMemo(
    () => ({
      active: state.tasks.filter(
        (item) => item.status === "pending" || item.status === "awaiting_confirmation"
      ).length,
      snoozed: state.tasks.filter((item) => item.status === "snoozed").length,
      completed: state.tasks.filter((item) => item.status === "completed").length,
      dismissed: state.tasks.filter((item) => item.status === "dismissed").length,
    }),
    [state.tasks]
  );

  const visibleTasks = useMemo(() => {
    return state.tasks.filter((item) => {
      if (tab === "active")
        return item.status === "pending" || item.status === "awaiting_confirmation";
      return item.status === tab;
    });
  }, [state.tasks, tab]);

  const handleConfirmDateSubmit = () => {
    if (!dateTask) return;
    let iso: string | null = null;
    if (datePrecision === "day" && dayValue) {
      iso = dayValue;
    } else if (datePrecision === "month" && /^\d{4}-\d{2}$/.test(monthValue)) {
      const [y, m] = monthValue.split("-").map(Number);
      iso = formatIsoDate(y, m, daysInMonth(y, m));
    }
    if (!iso) return;

    verifyDate({
      medicineId: dateTask.medicineId,
      expiryDate: iso,
      precision: datePrecision,
      taskId: dateTask.id,
    });
    setDateTask(null);
    setDayValue("");
    setMonthValue("");
  };

  const handleRescheduleSubmit = () => {
    if (!rescheduleTarget || !rescheduleDate || rescheduleDate < rescheduleMinDate) return;
    const [year, month, day] = rescheduleDate.split("-").map(Number);
    if (!year || !month || !day) return;
    const due = new Date(year, month - 1, day, 9, 0, 0, 0);
    if (Number.isNaN(due.getTime())) return;
    if (due.getTime() <= effectiveNow.getTime()) {
      due.setTime(effectiveNow.getTime() + 3_600_000);
    }
    rescheduleFollowUpTask(rescheduleTarget.id, due.toISOString());
    setRescheduleTarget(null);
  };

  const tabs: Array<{ key: TabFilter; label: string }> = [
    { key: "active", label: interpolate(t.tasks.tabActive, { count: counts.active }) },
    { key: "snoozed", label: interpolate(t.tasks.tabSnoozed, { count: counts.snoozed }) },
    {
      key: "completed",
      label: interpolate(t.tasks.tabCompleted, { count: counts.completed }),
    },
    {
      key: "dismissed",
      label: interpolate(t.tasks.tabDismissed, { count: counts.dismissed }),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-hairline bg-canvas p-6">
        <div className="flex flex-col gap-3">
          <div>
            <span className="text-eyebrow font-mono text-accent">{t.nav.tasks}</span>
            <h1 className="mt-1.5 text-heading-lg font-sans text-ink">
              {t.tasks.title}
            </h1>
            <p className="mt-1 text-body-sm font-sans text-ink-muted">
              {t.tasks.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap gap-2 border-t border-hairline pt-4">
            {tabs.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`rounded-pill border px-3.5 py-1.5 text-caption font-sans transition ${
                  tab === item.key
                    ? "border-transparent bg-primary text-on-primary"
                    : "border-hairline bg-surface-nav-pill text-ink-subtle hover:bg-surface-chip hover:text-ink"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {visibleTasks.length === 0 ? (
        <div className="rounded-xl border border-dashed border-hairline-strong bg-canvas p-10 text-center">
          <ListTodo className="mx-auto h-9 w-9 text-ink-subtle" />
          <p className="mt-3 text-title font-sans text-ink">{t.tasks.emptyTitle}</p>
          <p className="mx-auto mt-1 max-w-md text-body-sm font-sans text-ink-muted">
            {t.tasks.emptyBody}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleTasks.map((task) => {
            const cls = classifications.get(task.medicineId);
            const copy = getLocalizedTaskCopy(task, cls, t);

            return (
              <div
                key={task.id}
                className="rounded-xl border border-hairline bg-canvas p-6"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <UrgencyBadge urgency={task.urgency} />
                    <TaskStatusBadge status={task.status} />
                  </div>

                  <h2 className="pt-1 text-title font-sans text-ink">{copy.title}</h2>
                  <p className="text-body-sm font-sans leading-relaxed text-ink-muted">
                    {copy.reason}
                  </p>

                  <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1 text-caption font-sans text-ink-subtle">
                    <span>
                      {t.tasks.medicineLabel}:{" "}
                      <Link
                        href={`/inventory/${task.medicineId}`}
                        className="gitbook-text-link font-medium"
                      >
                        {task.medicineName}
                      </Link>
                    </span>
                    <span>
                      &middot;{" "}
                      {interpolate(t.tasks.dueLabel, {
                        date: formatLocalizedDateTime(task.dueAt, locale),
                      })}
                    </span>
                    {task.snoozedUntil && (
                      <span className="font-medium text-accent">
                        &middot;{" "}
                        {interpolate(t.tasks.snoozedUntilLabel, {
                          date: formatLocalizedDateTime(task.snoozedUntil, locale),
                        })}
                      </span>
                    )}
                  </div>
                </div>

                {task.status !== "completed" && task.status !== "dismissed" && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-4">
                    <div className="flex flex-wrap gap-2">
                      {task.type === "confirm_stock" && (
                        <>
                          <button
                            type="button"
                            onClick={() => confirmStock(task.medicineId, task.id)}
                            className="inline-flex h-[38px] items-center gap-1.5 rounded-pill bg-primary px-4 text-button font-sans text-on-primary transition hover:opacity-90"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {t.tasks.confirmPresent}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              removeMedicine({
                                medicineId: task.medicineId,
                                reason: "not_present",
                                taskId: task.id,
                              })
                            }
                            className="inline-flex h-[38px] items-center gap-1.5 rounded-pill bg-surface-muted px-4 text-button font-sans text-ink transition hover:bg-surface-chip"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            {t.tasks.markNotPresent}
                          </button>
                        </>
                      )}

                      {task.type === "confirm_date" && (
                        <button
                          type="button"
                          onClick={() => {
                            setDateTask(task);
                            setDatePrecision("day");
                            setDayValue("");
                            setMonthValue("");
                          }}
                          className="inline-flex h-[38px] items-center gap-1.5 rounded-pill bg-primary px-4 text-button font-sans text-on-primary transition hover:opacity-90"
                        >
                          <Calendar className="h-3.5 w-3.5" />
                          {t.tasks.enterExpiryDate}
                        </button>
                      )}

                      {task.type === "disposal_review" && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setDisposalTask(task);
                              setDisposalChecked(false);
                              setDisposalNote("");
                            }}
                            className="inline-flex h-[38px] items-center gap-1.5 rounded-pill bg-primary px-4 text-button font-sans text-on-primary transition hover:opacity-90"
                          >
                            <ShieldCheck className="h-3.5 w-3.5" />
                            {t.tasks.markDisposed}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              removeMedicine({
                                medicineId: task.medicineId,
                                reason: "not_present",
                                taskId: task.id,
                              })
                            }
                            className="inline-flex h-[38px] items-center gap-1.5 rounded-pill bg-surface-muted px-4 text-button font-sans text-ink transition hover:bg-surface-chip"
                          >
                            {t.tasks.alreadyRemoved}
                          </button>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          snoozeFollowUpTask(task.id, state.settings.snoozeDefaultHours)
                        }
                        className="inline-flex h-8 items-center gap-1 rounded-pill border border-hairline bg-canvas px-3 text-caption font-sans text-ink-muted transition hover:bg-surface-nav-pill hover:text-ink"
                      >
                        <Clock className="h-3.5 w-3.5" />
                        {interpolate(t.tasks.snoozeBtn, {
                          hours: state.settings.snoozeDefaultHours,
                        })}
                      </button>
                      <button
                        type="button"
                        onClick={() => snoozeFollowUpTask(task.id, 72)}
                        className="inline-flex h-8 items-center rounded-pill border border-hairline bg-canvas px-3 text-caption font-sans text-ink-muted transition hover:bg-surface-nav-pill hover:text-ink"
                      >
                        {t.tasks.snooze3Days}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRescheduleTarget(task);
                          setRescheduleDate(formatLocalDateInput(new Date(task.dueAt)));
                        }}
                        className="inline-flex h-8 items-center rounded-pill border border-hairline bg-canvas px-3 text-caption font-sans text-ink-muted transition hover:bg-surface-nav-pill hover:text-ink"
                      >
                        {t.tasks.reschedule}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          dismissFollowUpTask(task.id, "Dismissed from task center")
                        }
                        className="inline-flex h-8 items-center gap-1 rounded-pill border border-hairline bg-canvas px-3 text-caption font-sans text-ink-subtle transition hover:border-accent-line hover:text-accent"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        {t.tasks.dismiss}
                      </button>
                    </div>
                  </div>
                )}

                {task.resolutionDetails && (
                  <div className="mt-3 rounded-lg border border-accent-line bg-accent-tint p-3 text-caption font-sans text-ink">
                    <strong className="text-accent">{t.tasks.resolvedPrefix}</strong>{" "}
                    {formatLocalizedDateTime(task.resolutionDetails.resolvedAt, locale)}
                    {task.resolutionDetails.note ? ` — ${task.resolutionDetails.note}` : ""}
                  </div>
                )}

                <details className="mt-3 rounded-lg border border-hairline bg-canvas-soft p-3 text-caption font-sans text-ink-subtle">
                  <summary className="flex cursor-pointer items-center gap-1.5 font-medium text-ink-muted">
                    <History className="h-3.5 w-3.5 text-ink-subtle" />
                    {interpolate(t.tasks.historyToggle, {
                      count: task.reminderHistory.length,
                    })}
                  </summary>
                  <ul className="mt-2 space-y-1 pl-4 text-ink-muted">
                    {task.reminderHistory.map((entry, idx) => (
                      <li key={idx}>
                        <span className="font-mono text-[11px] text-ink">
                          {formatLocalizedDateTime(entry.timestamp, locale)}:
                        </span>{" "}
                        {entry.message}
                      </li>
                    ))}
                  </ul>
                </details>
              </div>
            );
          })}
        </div>
      )}

      <SafetyDisclaimer compact />

      {/* Confirm Date Dialog */}
      <ConfirmDialog
        open={Boolean(dateTask)}
        title={interpolate(t.tasks.dateDialogTitle, {
          name: dateTask?.medicineName ?? "",
        })}
        description={t.tasks.dateDialogDesc}
        confirmLabel={t.tasks.dateDialogConfirm}
        confirmDisabled={
          datePrecision === "day" ? !dayValue : !/^\d{4}-\d{2}$/.test(monthValue)
        }
        onConfirm={handleConfirmDateSubmit}
        onCancel={() => setDateTask(null)}
      >
        <div className="space-y-3">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setDatePrecision("day")}
              className={`rounded-pill border px-3.5 py-1.5 text-button-sm font-sans transition ${
                datePrecision === "day"
                  ? "border-transparent bg-primary text-on-primary"
                  : "border-hairline bg-canvas text-ink-muted hover:bg-surface-nav-pill hover:text-ink"
              }`}
            >
              {t.tasks.exactDateBtn}
            </button>
            <button
              type="button"
              onClick={() => setDatePrecision("month")}
              className={`rounded-pill border px-3.5 py-1.5 text-button-sm font-sans transition ${
                datePrecision === "month"
                  ? "border-transparent bg-primary text-on-primary"
                  : "border-hairline bg-canvas text-ink-muted hover:bg-surface-nav-pill hover:text-ink"
              }`}
            >
              {t.tasks.monthYearBtn}
            </button>
          </div>
          {datePrecision === "day" ? (
            <input
              type="date"
              value={dayValue}
              onChange={(e) => setDayValue(e.target.value)}
              className="h-10 w-full rounded-md border border-input bg-canvas px-3 text-input font-sans text-ink transition focus:border-accent focus:outline-none"
            />
          ) : (
            <input
              type="month"
              value={monthValue}
              onChange={(e) => setMonthValue(e.target.value)}
              className="h-10 w-full rounded-md border border-input bg-canvas px-3 text-input font-sans text-ink transition focus:border-accent focus:outline-none"
            />
          )}
        </div>
      </ConfirmDialog>

      {/* Disposal Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(disposalTask)}
        title={interpolate(t.tasks.disposalDialogTitle, {
          name: disposalTask?.medicineName ?? "",
        })}
        description={t.tasks.disposalDialogDesc}
        confirmLabel={t.tasks.disposalDialogConfirm}
        confirmDisabled={!disposalChecked}
        onConfirm={() => {
          if (disposalTask) {
            completeDisposal(disposalTask.id, disposalNote || undefined);
          }
          setDisposalTask(null);
        }}
        onCancel={() => setDisposalTask(null)}
      >
        <div className="space-y-3 text-caption font-sans">
          <label className="flex items-start gap-2 rounded-lg border border-hairline bg-canvas-soft p-3 text-ink">
            <input
              type="checkbox"
              checked={disposalChecked}
              onChange={(e) => setDisposalChecked(e.target.checked)}
              className="mt-0.5 rounded border-input accent-accent"
            />
            <span className="leading-relaxed">{t.tasks.disposalCheckbox}</span>
          </label>
          <input
            type="text"
            value={disposalNote}
            onChange={(e) => setDisposalNote(e.target.value)}
            placeholder={t.tasks.disposalNotePlaceholder}
            className="h-10 w-full rounded-md border border-input bg-canvas px-3 text-input font-sans text-ink placeholder:text-ink-subtle transition focus:border-accent focus:outline-none"
          />
        </div>
      </ConfirmDialog>

      {/* Reschedule Dialog */}
      <ConfirmDialog
        open={Boolean(rescheduleTarget)}
        title={t.tasks.rescheduleDialogTitle}
        description={t.tasks.rescheduleDialogDesc}
        confirmLabel={t.tasks.rescheduleDialogConfirm}
        confirmDisabled={!rescheduleDate || rescheduleDate < rescheduleMinDate}
        onConfirm={handleRescheduleSubmit}
        onCancel={() => setRescheduleTarget(null)}
      >
        <div className="space-y-2">
          <input
            type="date"
            aria-label={t.tasks.rescheduleAria}
            min={rescheduleMinDate}
            value={rescheduleDate}
            onChange={(e) => setRescheduleDate(e.target.value)}
            className="h-10 w-full rounded-md border border-input bg-canvas px-3 text-input font-sans text-ink transition focus:border-accent focus:outline-none"
          />
          {rescheduleDate && rescheduleDate < rescheduleMinDate && (
            <p className="text-caption font-sans font-medium text-accent" role="alert">
              {t.tasks.reschedulePastError}
            </p>
          )}
        </div>
      </ConfirmDialog>
    </div>
  );
}

export default function TasksPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-xl border border-hairline bg-canvas p-6 text-body-sm font-sans text-ink-muted">
          ...
        </div>
      }
    >
      <TasksPageContent />
    </Suspense>
  );
}

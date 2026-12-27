"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  Package,
  Plus,
  RefreshCw,
} from "lucide-react";
import { useExpilo } from "@/context/ExpiloContext";
import { useLanguage } from "@/context/LanguageContext";
import { AddMedicineModal } from "@/components/AddMedicineModal";
import { MedicineThumbnail } from "@/components/ui/MedicineThumbnail";
import { SafetyDisclaimer } from "@/components/ui/SafetyDisclaimer";
import { MedicineStatusBadge, UrgencyBadge } from "@/components/ui/StatusBadge";
import {
  formatLocalizedCountdown,
  formatLocalizedDateTime,
  formatLocalizedExpiry,
  getLocalizedTaskCopy,
  interpolate,
} from "@/lib/i18n";

export default function DashboardPage() {
  const {
    state,
    classifications,
    confirmStock,
    snoozeFollowUpTask,
    triggerAgentCycle,
  } = useExpilo();
  const { locale, t } = useLanguage();
  const [addOpen, setAddOpen] = useState(false);

  const metrics = useMemo(() => {
    let totalActive = 0;
    let expired = 0;
    let expiringSoon = 0;
    let needsCheck = 0;

    for (const med of state.medicines) {
      const cls = classifications.get(med.id);
      if (!cls || cls.status === "removed") continue;
      totalActive++;
      if (cls.status === "expired") expired++;
      else if (cls.status === "expiring_soon") expiringSoon++;
      else if (cls.status === "needs_review" || cls.status === "stock_unconfirmed") {
        needsCheck++;
      }
    }

    return {
      totalActive,
      expired,
      expiringSoon,
      needsCheck,
    };
  }, [state.medicines, classifications]);

  const attentionTasks = useMemo(
    () =>
      state.tasks
        .filter((task) => task.status !== "completed" && task.status !== "dismissed")
        .slice(0, 4),
    [state.tasks]
  );

  const recentMedicines = useMemo(
    () =>
      [...state.medicines]
        .filter((m) => m.medicineStatus !== "removed" && !m.archived)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 5),
    [state.medicines]
  );

  const lastRun = state.agentRuns[0];

  return (
    <div className="space-y-8">
      {/* Calm GitBook Header with Primary + Secondary Pills */}
      <div className="flex flex-col justify-between gap-6 rounded-xl border border-hairline bg-canvas p-6 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <span className="text-eyebrow font-mono text-accent">
            {t.dashboard.cabinetEyebrow}
          </span>
          <h1 className="mt-2 text-heading-lg font-sans text-ink">
            {t.dashboard.title}
          </h1>
          <p className="mt-1.5 text-body font-sans text-ink-muted">
            {t.dashboard.subtitle}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap gap-2.5">
          <Link
            href="/scanner"
            className="inline-flex h-[38px] items-center gap-2 rounded-pill bg-primary px-4 text-button font-sans text-on-primary transition hover:opacity-90"
          >
            <Camera className="h-4 w-4 shrink-0" />
            <span>{t.dashboard.primaryCta}</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" />
          </Link>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex h-[38px] items-center gap-1.5 rounded-pill bg-surface-muted px-4 text-button font-sans text-ink transition hover:bg-surface-chip"
          >
            <Plus className="h-4 w-4 shrink-0" />
            <span>{t.dashboard.secondaryCta}</span>
          </button>
        </div>
      </div>

      {/* 4 Essential Stat Cards (shadowless 16px-radius hairline cards) */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Link
          href="/inventory"
          className="rounded-xl border border-hairline bg-canvas p-5 transition hover:border-hairline-strong"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-eyebrow font-mono text-ink-subtle">
              <span className="h-2 w-2 rounded-[2px] bg-ink" />
              {t.dashboard.summaryTotal}
            </span>
            <Package className="h-4 w-4 shrink-0 text-ink-subtle" />
          </div>
          <p className="mt-3 text-heading-lg font-sans text-ink">
            {metrics.totalActive}
          </p>
        </Link>

        <Link
          href="/inventory?status=expired"
          className="rounded-xl border border-hairline bg-canvas p-5 transition hover:border-accent-line"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-eyebrow font-mono text-accent">
              <span className="h-2 w-2 rounded-[2px] bg-accent" />
              {t.dashboard.summaryExpired}
            </span>
            <AlertCircle className="h-4 w-4 shrink-0 text-accent" />
          </div>
          <p className="mt-3 text-heading-lg font-sans text-ink">
            {metrics.expired}
          </p>
        </Link>

        <Link
          href="/inventory?status=expiring_soon"
          className="rounded-xl border border-hairline bg-canvas p-5 transition hover:border-accent-line"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-eyebrow font-mono text-accent">
              <span className="h-2 w-2 rounded-[2px] bg-accent" />
              {t.dashboard.summaryExpiringSoon}
            </span>
            <Clock className="h-4 w-4 shrink-0 text-accent" />
          </div>
          <p className="mt-3 text-heading-lg font-sans text-ink">
            {metrics.expiringSoon}
          </p>
        </Link>

        <Link
          href="/inventory?status=needs_review"
          className="rounded-xl border border-hairline bg-canvas p-5 transition hover:border-accent-line"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-eyebrow font-mono text-accent">
              <span className="h-2 w-2 rounded-[2px] bg-accent" />
              {t.dashboard.summaryNeedsCheck}
            </span>
            <AlertTriangle className="h-4 w-4 shrink-0 text-accent" />
          </div>
          <p className="mt-3 text-heading-lg font-sans text-ink">
            {metrics.needsCheck}
          </p>
        </Link>
      </div>

      {/* Main 2-column content: Needs Attention + Recent Medicines */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Needs Attention */}
        <section className="rounded-xl border border-hairline bg-canvas p-6">
          <div className="flex items-end justify-between border-b border-hairline pb-4">
            <div>
              <span className="text-eyebrow font-mono text-accent">
                {t.dashboard.attentionEyebrow}
              </span>
              <h2 className="mt-1.5 text-title font-sans text-ink">
                {t.dashboard.attentionTitle}
              </h2>
            </div>
            <Link
              href="/tasks"
              className="gitbook-text-link inline-flex items-center gap-1 text-body-sm font-sans font-medium"
            >
              <span>{t.dashboard.viewAllTasks}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-4 space-y-3">
            {attentionTasks.length === 0 ? (
              <div className="rounded-xl border border-dashed border-hairline-strong bg-canvas-soft px-4 py-8 text-center">
                <CheckCircle2 className="mx-auto h-7 w-7 text-accent" />
                <p className="mt-2 text-body font-sans text-ink">
                  {t.dashboard.attentionAllClear}
                </p>
                <p className="mt-1 text-caption font-sans text-ink-subtle">
                  {t.dashboard.attentionAllClearSub}
                </p>
              </div>
            ) : (
              attentionTasks.map((task) => {
                const cls = classifications.get(task.medicineId);
                const copy = getLocalizedTaskCopy(task, cls, t);
                return (
                  <div
                    key={task.id}
                    className="rounded-lg border border-hairline bg-canvas-soft p-4"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <UrgencyBadge urgency={task.urgency} />
                      {task.status === "snoozed" && (
                        <span className="rounded-full bg-accent-tint px-2 py-0.5 text-[11px] font-medium text-accent">
                          {t.taskStatuses.snoozed}
                        </span>
                      )}
                    </div>
                    <p className="mt-2 text-body-sm font-sans font-medium text-ink">
                      {copy.title}
                    </p>
                    <p className="mt-0.5 text-caption font-sans leading-relaxed text-ink-muted">
                      {copy.reason}
                    </p>
                    <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                      {task.status !== "snoozed" && (
                        <button
                          type="button"
                          onClick={() =>
                            snoozeFollowUpTask(task.id, state.settings.snoozeDefaultHours)
                          }
                          className="h-7 rounded-pill border border-hairline bg-canvas px-3 text-caption font-sans text-ink-muted transition hover:bg-surface-muted hover:text-ink"
                        >
                          {t.dashboard.snoozeLater}
                        </button>
                      )}
                      {task.type === "confirm_stock" && task.status !== "snoozed" ? (
                        <button
                          type="button"
                          onClick={() => confirmStock(task.medicineId, task.id)}
                          className="h-7 rounded-pill bg-primary px-3.5 text-caption font-sans text-on-primary transition hover:opacity-90"
                        >
                          {t.dashboard.confirmHere}
                        </button>
                      ) : (
                        <Link
                          href="/tasks"
                          className="inline-flex h-7 items-center rounded-pill bg-primary px-3.5 text-caption font-sans text-on-primary transition hover:opacity-90"
                        >
                          {task.type === "confirm_date"
                            ? t.dashboard.reviewNow
                            : t.dashboard.checkDetails}
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Recent Medicines */}
        <section className="rounded-xl border border-hairline bg-canvas p-6">
          <div className="flex items-end justify-between border-b border-hairline pb-4">
            <div>
              <span className="text-eyebrow font-mono text-accent">
                {t.dashboard.cabinetEyebrow}
              </span>
              <h2 className="mt-1.5 text-title font-sans text-ink">
                {t.dashboard.cabinetTitle}
              </h2>
              <p className="mt-0.5 text-caption font-sans text-ink-subtle">
                {t.dashboard.cabinetSubtitle}
              </p>
            </div>
            <Link
              href="/inventory"
              className="gitbook-text-link inline-flex items-center gap-1 text-body-sm font-sans font-medium"
            >
              <span>{t.dashboard.viewAllMedicines}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-4 space-y-2.5">
            {recentMedicines.length === 0 ? (
              <div className="rounded-xl border border-dashed border-hairline-strong bg-canvas-soft px-4 py-8 text-center">
                <Package className="mx-auto h-7 w-7 text-ink-subtle" />
                <p className="mt-2 text-body font-sans text-ink">
                  {t.dashboard.emptyTitle}
                </p>
                <p className="mt-1 text-caption font-sans text-ink-subtle">
                  {t.dashboard.emptyBody}
                </p>
              </div>
            ) : (
              recentMedicines.map((med) => {
                const cls = classifications.get(med.id);
                return (
                  <Link
                    key={med.id}
                    href={`/inventory/${med.id}`}
                    className="flex items-center gap-3.5 rounded-lg border border-hairline bg-canvas-soft p-3 transition hover:border-accent-line hover:bg-canvas"
                  >
                    <MedicineThumbnail medicine={med} size="sm" showSampleTag={false} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <p className="truncate text-body-sm font-sans font-medium text-ink">
                          {med.name}
                        </p>
                        {cls && <MedicineStatusBadge status={cls.status} />}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-caption font-sans text-ink-subtle">
                        <span>
                          {formatLocalizedExpiry(
                            med.expiryDate,
                            med.expiryPrecision,
                            t,
                            locale
                          )}
                        </span>
                        {cls && (
                          <>
                            <span>&middot;</span>
                            <span className="text-ink-muted">
                              {formatLocalizedCountdown(cls, med, t)}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </Link>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* Announcement-pill style Automatic Check Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-full border border-hairline bg-canvas-soft px-4 py-2.5 shadow-[0_1px_5px_rgba(0,0,0,0.05)]">
        <div className="flex items-center gap-2.5 text-body-sm font-sans text-ink-muted">
          <span className="inline-flex h-[22px] items-center rounded-full bg-accent px-2 text-caption font-sans text-on-primary">
            EXPILO
          </span>
          <span>
            {t.dashboard.howItWorksSummary}
            {lastRun
              ? ` · ${interpolate(t.dashboard.lastChecked, {
                  time: formatLocalizedDateTime(lastRun.timestamp, locale),
                })}`
              : ""}
          </span>
        </div>
        <button
          type="button"
          onClick={triggerAgentCycle}
          className="inline-flex h-7 items-center gap-1.5 rounded-full bg-canvas px-3 text-chip font-sans text-ink border border-hairline transition hover:border-accent-line hover:text-accent"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>{t.dashboard.runCheckNow}</span>
        </button>
      </div>

      <SafetyDisclaimer compact />

      <AddMedicineModal open={addOpen} onClose={() => setAddOpen(false)} />
    </div>
  );
}

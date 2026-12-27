"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Cpu,
  Eye,
  Play,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { useExpilo } from "@/context/ExpiloContext";
import { useLanguage } from "@/context/LanguageContext";
import { formatLocalizedDateTime, interpolate } from "@/lib/i18n";
import { SafetyDisclaimer } from "@/components/ui/SafetyDisclaimer";
import { ActivityEventType } from "@/types/expilo";

const EVENT_TYPES: Array<"all" | ActivityEventType> = [
  "all",
  "medicine_scanned",
  "ocr_completed",
  "date_ambiguity_detected",
  "user_corrected_data",
  "expiry_detected",
  "stock_confirmation_requested",
  "task_created",
  "reminder_sent",
  "task_snoozed",
  "disposal_completed",
  "medicine_removed",
  "agent_cycle_run",
];

export default function ActivityPage() {
  const { state, triggerAgentCycle } = useExpilo();
  const { locale, t } = useLanguage();
  const [filter, setFilter] = useState<"all" | ActivityEventType>("all");
  const [detailsOpen, setDetailsOpen] = useState(false);

  const latestRun = state.agentRuns[0];

  const filteredEvents = useMemo(() => {
    if (filter === "all") return state.activity;
    return state.activity.filter((e) => e.type === filter);
  }, [state.activity, filter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-hairline bg-canvas p-6 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <span className="text-eyebrow font-mono text-accent">{t.nav.activity}</span>
          <h1 className="mt-1.5 text-heading-lg font-sans text-ink">
            {t.activity.title}
          </h1>
          <p className="mt-1 text-body-sm font-sans text-ink-muted">
            {t.activity.subtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={triggerAgentCycle}
          className="inline-flex h-[38px] shrink-0 items-center gap-1.5 rounded-pill bg-primary px-4 text-button font-sans text-on-primary transition hover:opacity-90"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          {t.activity.checkNow}
        </button>
      </div>

      {/* Latest Cabinet Check Summary + Progressive Disclosure for 6-step trace */}
      {latestRun && (
        <section className="rounded-xl border border-hairline bg-canvas p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-title font-sans text-ink">
                {t.activity.summaryTitle}
              </h2>
              <p className="mt-0.5 text-caption font-mono text-ink-subtle">
                {interpolate(t.activity.lastChecked, {
                  date: formatLocalizedDateTime(latestRun.timestamp, locale),
                })}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDetailsOpen((v) => !v)}
              className="inline-flex h-8 items-center gap-1 rounded-pill border border-hairline bg-surface-nav-pill px-3.5 text-button-sm font-sans text-ink-subtle transition hover:bg-surface-chip hover:text-ink"
            >
              <span>{t.activity.detailsToggle}</span>
              {detailsOpen ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          <p className="mt-3 text-body-sm font-sans text-ink-muted">
            {interpolate(t.activity.summaryMetrics, {
              active: latestRun.observeSummary.activeMedicines,
              expired: latestRun.observeSummary.expiredCount,
              soon: latestRun.observeSummary.expiringSoonCount,
              review: latestRun.observeSummary.needsReviewCount,
            })}
          </p>

          {detailsOpen && (
            <div className="mt-4 grid grid-cols-1 gap-3 border-t border-hairline pt-4 md:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-lg border border-hairline bg-canvas-soft p-4">
                <div className="flex items-center gap-1.5 text-eyebrow font-mono text-accent">
                  <Eye className="h-3.5 w-3.5" />
                  {t.activity.stepObserve}
                </div>
                <dl className="mt-2.5 grid grid-cols-2 gap-1.5 text-caption font-sans text-ink-muted">
                  <dt>{t.activity.activeItems}:</dt>
                  <dd className="font-medium text-ink">
                    {latestRun.observeSummary.activeMedicines}
                  </dd>
                  <dt>{t.activity.expired}:</dt>
                  <dd className="font-medium text-accent">
                    {latestRun.observeSummary.expiredCount}
                  </dd>
                  <dt>{t.activity.expiringSoon}:</dt>
                  <dd className="font-medium text-accent">
                    {latestRun.observeSummary.expiringSoonCount}
                  </dd>
                  <dt>{t.activity.needsReview}:</dt>
                  <dd className="font-medium text-ink">
                    {latestRun.observeSummary.needsReviewCount}
                  </dd>
                  <dt>{t.activity.pendingTasks}:</dt>
                  <dd className="font-medium text-ink">
                    {latestRun.observeSummary.pendingTasksCount}
                  </dd>
                  <dt>{t.activity.snoozedTasks}:</dt>
                  <dd className="font-medium text-ink">
                    {latestRun.observeSummary.snoozedTasksCount}
                  </dd>
                </dl>
              </div>

              <div className="rounded-lg border border-hairline bg-canvas-soft p-4">
                <div className="flex items-center gap-1.5 text-eyebrow font-mono text-accent">
                  <Cpu className="h-3.5 w-3.5" />
                  {interpolate(t.activity.stepAnalyze, {
                    count: latestRun.analyzeIssues.length,
                  })}
                </div>
                {latestRun.analyzeIssues.length === 0 ? (
                  <p className="mt-2.5 text-caption font-sans text-ink-subtle">
                    {t.activity.noGaps}
                  </p>
                ) : (
                  <ul className="mt-2.5 space-y-1 text-caption font-sans text-ink-muted">
                    {latestRun.analyzeIssues.slice(0, 4).map((iss, i) => (
                      <li key={i} className="leading-snug">
                        &bull; <strong className="text-ink">{iss.medicineName}</strong>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-lg border border-hairline bg-canvas-soft p-4">
                <div className="flex items-center gap-1.5 text-eyebrow font-mono text-accent">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {interpolate(t.activity.stepDecide, {
                    count: latestRun.decisions.length,
                  })}
                </div>
                {latestRun.decisions.length === 0 ? (
                  <p className="mt-2.5 text-caption font-sans text-ink-subtle">
                    {t.activity.noRulesTriggered}
                  </p>
                ) : (
                  <ul className="mt-2.5 space-y-1 text-caption font-sans text-ink-muted">
                    {latestRun.decisions.slice(0, 4).map((d, i) => (
                      <li key={i} className="leading-snug">
                        &bull; <strong className="text-ink">{d.medicineName}</strong>:{" "}
                        {d.rationale}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-lg border border-hairline bg-canvas-soft p-4">
                <div className="flex items-center gap-1.5 text-eyebrow font-mono text-accent">
                  <Play className="h-3.5 w-3.5" />
                  {interpolate(t.activity.stepAct, {
                    count: latestRun.actionsExecuted.length,
                  })}
                </div>
                {latestRun.actionsExecuted.length === 0 ? (
                  <p className="mt-2.5 text-caption font-sans text-ink-subtle">
                    {t.activity.noMutations}
                  </p>
                ) : (
                  <ul className="mt-2.5 space-y-1 text-caption font-sans text-ink-muted">
                    {latestRun.actionsExecuted.slice(0, 4).map((a, i) => (
                      <li key={i} className="leading-snug">
                        &bull; <span className="text-ink">{a.summary}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-lg border border-hairline bg-canvas-soft p-4">
                <div className="flex items-center gap-1.5 text-eyebrow font-mono text-accent">
                  <Clock className="h-3.5 w-3.5" />
                  {t.activity.stepFollowThrough}
                </div>
                <p className="mt-2.5 text-caption font-sans leading-relaxed text-ink-muted">
                  {t.activity.unresolved}:{" "}
                  <strong className="text-ink">
                    {latestRun.followThroughState.unresolvedTaskCount}
                  </strong>
                  <br />
                  {t.activity.awaitingConfirmation}:{" "}
                  <strong className="text-ink">
                    {latestRun.followThroughState.awaitingConfirmationCount}
                  </strong>
                  <br />
                  {t.activity.wokenFromSnooze}:{" "}
                  <strong className="text-ink">
                    {latestRun.followThroughState.wokenFromSnoozeCount}
                  </strong>{" "}
                  &middot; {t.activity.escalated}:{" "}
                  <strong className="text-ink">
                    {latestRun.followThroughState.escalatedCount}
                  </strong>
                </p>
              </div>

              <div className="rounded-lg border border-accent-line bg-accent-tint p-4">
                <div className="flex items-center gap-1.5 text-eyebrow font-mono text-accent">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {t.activity.stepExplain}
                </div>
                <p className="mt-2.5 text-caption font-sans leading-relaxed text-ink">
                  {latestRun.explain.needsFromUser} {latestRun.explain.remainsUnresolved}
                </p>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Chronological Timeline */}
      <section className="rounded-xl border border-hairline bg-canvas p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-4">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-accent" />
            <h2 className="text-title font-sans text-ink">
              {interpolate(t.activity.timelineTitle, { count: filteredEvents.length })}
            </h2>
          </div>

          <select
            value={filter}
            aria-label={t.activity.filterAria}
            onChange={(e) => setFilter(e.target.value as "all" | ActivityEventType)}
            className="h-10 rounded-md border border-input bg-canvas px-3 text-input font-sans text-ink transition focus:border-accent focus:outline-none"
          >
            {EVENT_TYPES.map((typeKey) => (
              <option key={typeKey} value={typeKey}>
                {typeKey === "all"
                  ? t.activity.allEvents
                  : t.activity.eventLabels[typeKey]}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-4 space-y-2.5">
          {filteredEvents.length === 0 ? (
            <p className="py-8 text-center text-body-sm font-sans text-ink-muted">
              {t.activity.noEvents}
            </p>
          ) : (
            filteredEvents.map((ev) => (
              <div
                key={ev.id}
                className="flex flex-col justify-between gap-2 rounded-lg border border-hairline bg-canvas-soft p-4 sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-xs border border-accent-line bg-accent-wash px-2 py-0.5 text-[11px] font-mono text-accent">
                      {t.activity.eventLabels[ev.type]}
                    </span>
                    <span className="text-body-sm font-sans font-medium text-ink">
                      {ev.title}
                    </span>
                  </div>
                  <p className="mt-1 text-caption font-sans leading-relaxed text-ink-muted">
                    {ev.description}
                  </p>
                  {ev.medicineId && (
                    <Link
                      href={`/inventory/${ev.medicineId}`}
                      className="gitbook-text-link mt-1.5 inline-block text-caption font-sans font-medium"
                    >
                      {t.activity.viewMedicine} &rarr;
                    </Link>
                  )}
                </div>
                <span className="shrink-0 text-[11px] font-mono text-ink-subtle">
                  {formatLocalizedDateTime(ev.timestamp, locale)}
                </span>
              </div>
            ))
          )}
        </div>
      </section>

      <SafetyDisclaimer compact />
    </div>
  );
}

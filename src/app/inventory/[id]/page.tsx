"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Edit3,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { useExpilo } from "@/context/ExpiloContext";
import { useLanguage } from "@/context/LanguageContext";
import { AddMedicineModal } from "@/components/AddMedicineModal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { MedicineThumbnail } from "@/components/ui/MedicineThumbnail";
import { SafetyDisclaimer } from "@/components/ui/SafetyDisclaimer";
import {
  MedicineStatusBadge,
  TaskStatusBadge,
  UrgencyBadge,
} from "@/components/ui/StatusBadge";
import {
  formatLocalizedCountdown,
  formatLocalizedDate,
  formatLocalizedDateTime,
  formatLocalizedExpiry,
  getLocalizedExplanation,
  getLocalizedTaskCopy,
  interpolate,
} from "@/lib/i18n";
import { DEMO_MEDICINE_IMAGES } from "@/lib/media/packageCredits";

export default function MedicineDetailPage() {
  const params = useParams<{ id: string }>();
  const { state, classifications, confirmStock, removeMedicine } = useExpilo();
  const { locale, t } = useLanguage();

  const med = state.medicines.find((m) => m.id === params.id);
  const [editOpen, setEditOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  if (!med) {
    return (
      <div className="rounded-xl border border-hairline bg-canvas p-8 text-center">
        <p className="text-title font-sans text-ink">{t.detail.notFoundTitle}</p>
        <p className="mt-1 text-body-sm font-sans text-ink-muted">
          {t.detail.notFoundBody}
        </p>
        <Link
          href="/inventory"
          className="mt-4 inline-flex h-[38px] items-center gap-1.5 rounded-pill bg-primary px-4 text-button font-sans text-on-primary transition hover:opacity-90"
        >
          <ArrowLeft className="h-4 w-4" />
          {t.common.backToMedicines}
        </Link>
      </div>
    );
  }

  const cls = classifications.get(med.id);
  const linkedTasks = state.tasks.filter((task) => task.medicineId === med.id);
  const linkedEvents = state.activity.filter((ev) => ev.medicineId === med.id);
  const resolvedPhoto =
    med.imagePreviewUrl ||
    (med.source === "demo" ? DEMO_MEDICINE_IMAGES[med.id] : undefined);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/inventory"
          className="inline-flex items-center gap-1.5 text-body-sm font-sans text-ink-muted transition hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" />
          {t.common.backToMedicines}
        </Link>

        {cls?.status !== "removed" && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => confirmStock(med.id)}
              className="inline-flex h-[38px] items-center gap-1.5 rounded-pill bg-primary px-4 text-button font-sans text-on-primary transition hover:opacity-90"
            >
              <CheckCircle2 className="h-4 w-4" />
              {t.detail.confirmPresent}
            </button>
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className="inline-flex h-[38px] items-center gap-1.5 rounded-pill bg-surface-muted px-4 text-button font-sans text-ink transition hover:bg-surface-chip"
            >
              <Edit3 className="h-4 w-4" />
              {t.detail.editOrVerify}
            </button>
            <button
              type="button"
              onClick={() => setRemoveOpen(true)}
              className="inline-flex h-[38px] items-center gap-1.5 rounded-pill border border-accent-line bg-accent-wash px-4 text-button font-sans text-accent transition hover:bg-accent hover:text-on-primary"
            >
              <Trash2 className="h-4 w-4" />
              {t.detail.markRemoved}
            </button>
          </div>
        )}
      </div>

      {/* Main Details Card */}
      <div className="rounded-xl border border-hairline bg-canvas p-6">
        <div className="flex flex-col gap-4 border-b border-hairline pb-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4">
            <MedicineThumbnail medicine={med} size="lg" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-heading-lg font-sans text-ink">{med.name}</h1>
                <MedicineStatusBadge status={cls?.status ?? med.medicineStatus} />
              </div>
              <p className="mt-1 text-body-sm font-sans text-ink-muted">
                {med.category ? t.categories[med.category] : t.categories.Other}
                {med.purpose ? ` · ${med.purpose}` : ""}
              </p>
              {cls && (
                <p className="mt-2 text-body-sm font-sans font-medium text-accent">
                  {formatLocalizedCountdown(cls, med, t)}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Status Summary */}
        {cls && (
          <div className="mt-4 rounded-xl border border-accent-line bg-accent-wash p-4">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              <div>
                <p className="text-eyebrow font-mono text-accent">
                  {t.detail.whyStatusTitle}
                </p>
                <p className="mt-1.5 text-body-sm font-sans leading-relaxed text-ink">
                  {getLocalizedExplanation(cls, state.settings, t)}
                </p>
              </div>
            </div>
          </div>
        )}

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-lg border border-hairline bg-canvas-soft p-4">
            <p className="text-caption font-sans text-ink-subtle">
              {t.detail.printedExpiry}
            </p>
            <p className="mt-1 text-body-sm font-sans font-medium text-ink">
              {formatLocalizedExpiry(med.expiryDate, med.expiryPrecision, t, locale)}
            </p>
            {med.rawExpiryText && (
              <p className="mt-0.5 text-[11px] font-mono text-ink-subtle">
                {interpolate(t.detail.rawStamp, { text: med.rawExpiryText })}
              </p>
            )}
          </div>

          <div className="rounded-lg border border-hairline bg-canvas-soft p-4">
            <p className="text-caption font-sans text-ink-subtle">
              {t.detail.batchAndQty}
            </p>
            <p className="mt-1 text-body-sm font-sans font-medium text-ink">
              {med.batchNumber
                ? `${t.inventory.batchPrefix} ${med.batchNumber}`
                : t.detail.noBatch}
            </p>
            <p className="mt-0.5 text-[11px] font-sans text-ink-subtle">
              {interpolate(t.detail.quantityPrefix, {
                qty: med.quantity || t.detail.notSpecified,
              })}
            </p>
          </div>

          <div className="rounded-lg border border-hairline bg-canvas-soft p-4">
            <p className="text-caption font-sans text-ink-subtle">
              {t.detail.stockAndSource}
            </p>
            <p className="mt-1 text-body-sm font-sans font-medium text-ink">
              {med.lastStockConfirmedAt
                ? interpolate(t.detail.confirmedOn, {
                    date: formatLocalizedDate(med.lastStockConfirmedAt, locale),
                  })
                : t.detail.notYetConfirmed}
            </p>
            <p className="mt-0.5 text-[11px] font-sans text-ink-subtle">
              {med.source === "ocr"
                ? t.detail.sourceOcr
                : med.source === "manual"
                ? t.detail.sourceManual
                : t.detail.sourceDemo}
            </p>
          </div>
        </div>

        {med.notes && (
          <div className="mt-4 rounded-lg border border-hairline bg-canvas-soft p-3.5 text-caption font-sans text-ink-muted">
            <strong className="text-ink">{t.detail.notesLabel}:</strong> {med.notes}
          </div>
        )}

        {resolvedPhoto && (
          <div className="mt-5">
            <p className="mb-2 text-eyebrow font-mono text-accent">
              {t.detail.packagePhotoTitle}
            </p>
            <div className="inline-block overflow-hidden rounded-xl border border-hairline bg-canvas p-2 shadow-[0_4px_12px_rgba(0,0,0,0.15)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={resolvedPhoto}
                alt={med.name}
                className="max-h-56 rounded-sm object-contain"
              />
            </div>
            {med.source === "demo" && (
              <p className="mt-2 text-[11px] font-sans text-ink-subtle">
                {t.detail.samplePhotoDisclaimer}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Linked Tasks */}
      <section className="rounded-xl border border-hairline bg-canvas p-6">
        <div className="flex items-center justify-between border-b border-hairline pb-3">
          <h2 className="text-title font-sans text-ink">
            {interpolate(t.detail.tasksTitle, { count: linkedTasks.length })}
          </h2>
          <Link href="/tasks" className="gitbook-text-link text-body-sm font-sans font-medium">
            {t.detail.goToTasks} &rarr;
          </Link>
        </div>

        {linkedTasks.length === 0 ? (
          <p className="py-4 text-caption font-sans text-ink-subtle">{t.detail.noTasks}</p>
        ) : (
          <div className="mt-3 space-y-2.5">
            {linkedTasks.map((task) => {
              const copy = getLocalizedTaskCopy(task, cls, t);
              return (
                <div
                  key={task.id}
                  className="rounded-lg border border-hairline bg-canvas-soft p-3.5"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <UrgencyBadge urgency={task.urgency} />
                    <TaskStatusBadge status={task.status} />
                    <span className="text-body-sm font-sans font-medium text-ink">
                      {copy.title}
                    </span>
                  </div>
                  <p className="mt-1 text-caption font-sans leading-relaxed text-ink-muted">
                    {copy.reason}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Collapsible Item History */}
      <section className="rounded-xl border border-hairline bg-canvas">
        <button
          type="button"
          onClick={() => setHistoryOpen((v) => !v)}
          className="flex w-full items-center justify-between px-6 py-4 text-left"
        >
          <span className="text-title font-sans text-ink">
            {interpolate(t.detail.historyTitle, { count: linkedEvents.length })}
          </span>
          {historyOpen ? (
            <ChevronUp className="h-4 w-4 text-ink-subtle" />
          ) : (
            <ChevronDown className="h-4 w-4 text-ink-subtle" />
          )}
        </button>

        {historyOpen && (
          <div className="border-t border-hairline px-6 pb-4">
            {linkedEvents.length === 0 ? (
              <p className="py-4 text-caption font-sans text-ink-subtle">
                {t.detail.noHistory}
              </p>
            ) : (
              <div className="divide-y divide-hairline">
                {linkedEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex flex-col justify-between gap-1 py-3 sm:flex-row"
                  >
                    <div>
                      <span className="mr-2 rounded-xs bg-surface-chip px-2 py-0.5 text-[11px] font-mono text-ink-muted">
                        {t.activity.eventLabels[ev.type]}
                      </span>
                      <span className="text-body-sm font-sans font-medium text-ink">
                        {ev.title}
                      </span>
                      <p className="mt-0.5 text-caption font-sans text-ink-muted">
                        {ev.description}
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] font-mono text-ink-subtle">
                      {formatLocalizedDateTime(ev.timestamp, locale)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      <SafetyDisclaimer compact />

      <AddMedicineModal
        open={editOpen}
        editingItem={med}
        onClose={() => setEditOpen(false)}
      />

      <ConfirmDialog
        open={removeOpen}
        title={interpolate(t.detail.removeTitle, { name: med.name })}
        description={t.detail.removeDesc}
        confirmLabel={t.detail.removeConfirm}
        tone="danger"
        onConfirm={() => {
          removeMedicine({
            medicineId: med.id,
            reason: cls?.status === "expired" ? "disposed" : "not_present",
          });
          setRemoveOpen(false);
        }}
        onCancel={() => setRemoveOpen(false)}
      />
    </div>
  );
}

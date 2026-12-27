"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Archive,
  CheckCircle2,
  Edit3,
  Package,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { useExpilo } from "@/context/ExpiloContext";
import { useLanguage } from "@/context/LanguageContext";
import { AddMedicineModal } from "@/components/AddMedicineModal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { MedicineThumbnail } from "@/components/ui/MedicineThumbnail";
import { SafetyDisclaimer } from "@/components/ui/SafetyDisclaimer";
import { MedicineStatusBadge } from "@/components/ui/StatusBadge";
import {
  formatLocalizedCountdown,
  formatLocalizedDate,
  formatLocalizedExpiry,
  getLocalizedExplanation,
  interpolate,
} from "@/lib/i18n";
import { MedicineItem, MedicineStatus } from "@/types/expilo";

const STATUS_VALUES: Array<"all" | MedicineStatus> = [
  "all",
  "expired",
  "expiring_soon",
  "needs_review",
  "stock_unconfirmed",
  "date_verified",
  "removed",
];

function InventoryContent() {
  const searchParams = useSearchParams();
  const initialStatus = (searchParams.get("status") as "all" | MedicineStatus | null) ?? "all";

  const { state, classifications, confirmStock, removeMedicine } = useExpilo();
  const { locale, t } = useLanguage();

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | MedicineStatus>(initialStatus);

  useEffect(() => {
    setStatusFilter(
      (searchParams.get("status") as "all" | MedicineStatus | null) ?? "all"
    );
  }, [searchParams]);

  const [sortBy, setSortBy] = useState<"expiry_asc" | "expiry_desc" | "name" | "updated">(
    "expiry_asc"
  );
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MedicineItem | null>(null);
  const [removeTarget, setRemoveTarget] = useState<MedicineItem | null>(null);
  const [removeReason, setRemoveReason] = useState<
    "disposed" | "consumed" | "not_present" | "other"
  >("disposed");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();

    const list = state.medicines.filter((m) => {
      const cls = classifications.get(m.id);
      const status = cls?.status ?? m.medicineStatus;

      if (statusFilter === "all") {
        if (status === "removed") return false;
      } else if (status !== statusFilter) {
        return false;
      }

      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        (m.batchNumber?.toLowerCase().includes(q) ?? false) ||
        (m.category?.toLowerCase().includes(q) ?? false) ||
        (m.purpose?.toLowerCase().includes(q) ?? false)
      );
    });

    list.sort((a, b) => {
      if (sortBy === "name") return a.name.localeCompare(b.name);
      if (sortBy === "updated") return b.updatedAt.localeCompare(a.updatedAt);

      const dA = classifications.get(a.id)?.daysUntilExpiry;
      const dB = classifications.get(b.id)?.daysUntilExpiry;

      if (dA === null || dA === undefined) return 1;
      if (dB === null || dB === undefined) return -1;
      return sortBy === "expiry_asc" ? dA - dB : dB - dA;
    });

    return list;
  }, [state.medicines, classifications, query, statusFilter, sortBy]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-hairline bg-canvas p-6 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <span className="text-eyebrow font-mono text-accent">
            {t.nav.medicines}
          </span>
          <h1 className="mt-1.5 text-heading-lg font-sans text-ink">
            {t.inventory.title}
          </h1>
          <p className="mt-1 text-body-sm font-sans text-ink-muted">
            {t.inventory.subtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingItem(null);
            setAddModalOpen(true);
          }}
          className="inline-flex h-[38px] shrink-0 items-center gap-2 rounded-pill bg-primary px-4 text-button font-sans text-on-primary transition hover:opacity-90"
        >
          <Plus className="h-4 w-4" />
          <span>{t.inventory.addMedicine}</span>
        </button>
      </div>

      {/* Filters & Search */}
      <div className="rounded-xl border border-hairline bg-canvas p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-ink-subtle" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label={t.inventory.searchAria}
              placeholder={t.inventory.searchPlaceholder}
              className="h-10 w-full rounded-md border border-input bg-canvas pl-9 pr-3 text-input font-sans text-ink placeholder:text-ink-subtle transition focus:border-accent focus:outline-none"
            />
          </div>

          <select
            value={sortBy}
            aria-label={t.inventory.sortAria}
            onChange={(e) =>
              setSortBy(
                e.target.value as "expiry_asc" | "expiry_desc" | "name" | "updated"
              )
            }
            className="h-10 rounded-md border border-input bg-canvas px-3 text-input font-sans text-ink focus:border-accent focus:outline-none"
          >
            <option value="expiry_asc">{t.inventory.sortSoonest}</option>
            <option value="expiry_desc">{t.inventory.sortFurthest}</option>
            <option value="name">{t.inventory.sortName}</option>
            <option value="updated">{t.inventory.sortUpdated}</option>
          </select>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {STATUS_VALUES.map((val) => {
            const label = val === "all" ? t.inventory.filterAll : t.statuses[val];
            const active = statusFilter === val;
            return (
              <button
                key={val}
                type="button"
                onClick={() => setStatusFilter(val)}
                className={`rounded-pill border px-3 py-1 text-caption font-sans transition ${
                  active
                    ? "border-transparent bg-primary text-on-primary"
                    : "border-hairline bg-surface-nav-pill text-ink-subtle hover:bg-surface-chip hover:text-ink"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Responsive Medicine Cards */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-hairline-strong bg-canvas p-10 text-center">
          <Package className="mx-auto h-9 w-9 text-ink-subtle" />
          <p className="mt-3 text-title font-sans text-ink">{t.inventory.emptyTitle}</p>
          <p className="mt-1 text-body-sm font-sans text-ink-muted">
            {t.inventory.emptyBody}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((med) => {
            const cls = classifications.get(med.id);
            const status = cls?.status ?? med.medicineStatus;

            return (
              <div
                key={med.id}
                className="flex flex-col justify-between gap-4 rounded-xl border border-hairline bg-canvas p-5 transition hover:border-accent-line sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 items-start gap-3.5">
                  <MedicineThumbnail medicine={med} size="md" />

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/inventory/${med.id}`}
                        className="text-title font-sans text-ink transition hover:text-accent hover:underline"
                      >
                        {med.name}
                      </Link>
                      <MedicineStatusBadge status={status} />
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-caption font-sans text-ink-subtle">
                      <span>
                        {t.inventory.expiryLabel}:{" "}
                        <strong className="font-medium text-ink">
                          {formatLocalizedExpiry(
                            med.expiryDate,
                            med.expiryPrecision,
                            t,
                            locale
                          )}
                        </strong>
                      </span>
                      {cls && (
                        <>
                          <span>&middot;</span>
                          <span className="font-medium text-ink-muted">
                            {formatLocalizedCountdown(cls, med, t)}
                          </span>
                        </>
                      )}
                      {med.category && (
                        <>
                          <span>&middot;</span>
                          <span>{t.categories[med.category]}</span>
                        </>
                      )}
                      {med.batchNumber && (
                        <>
                          <span>&middot;</span>
                          <span className="font-mono">
                            {t.inventory.batchPrefix}: {med.batchNumber}
                          </span>
                        </>
                      )}
                    </div>

                    {cls && (
                      <p className="mt-1.5 text-caption font-sans leading-relaxed text-ink-muted">
                        {getLocalizedExplanation(cls, state.settings, t)}
                      </p>
                    )}

                    <p className="mt-1 text-[11px] font-sans text-ink-subtle">
                      {med.lastStockConfirmedAt
                        ? interpolate(t.inventory.lastChecked, {
                            date: formatLocalizedDate(med.lastStockConfirmedAt, locale),
                          })
                        : t.inventory.neverChecked}
                    </p>
                  </div>
                </div>

                {status !== "removed" && (
                  <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-hairline pt-3 sm:border-t-0 sm:pt-0">
                    <button
                      type="button"
                      onClick={() => confirmStock(med.id)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-pill border border-accent-line bg-accent-tint px-3 text-caption font-sans text-accent transition hover:bg-accent hover:text-on-primary"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>{t.inventory.confirmPresent}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingItem(med);
                        setAddModalOpen(true);
                      }}
                      className="inline-flex h-8 items-center gap-1 rounded-pill border border-hairline bg-canvas px-2.5 text-caption font-sans text-ink-muted transition hover:bg-surface-nav-pill hover:text-ink"
                      title={t.inventory.editMedicine}
                      aria-label={`${t.inventory.editMedicine} ${med.name}`}
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span className="sm:hidden">{t.inventory.editMedicine}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRemoveReason(status === "expired" ? "disposed" : "not_present");
                        setRemoveTarget(med);
                      }}
                      className="inline-flex h-8 items-center gap-1 rounded-pill border border-hairline bg-canvas px-2.5 text-caption font-sans text-ink-subtle transition hover:border-accent-line hover:bg-accent-tint hover:text-accent"
                      title={t.inventory.removeOrArchive}
                      aria-label={`${t.inventory.removeOrArchive} ${med.name}`}
                    >
                      {status === "expired" ? (
                        <Trash2 className="h-3.5 w-3.5" />
                      ) : (
                        <Archive className="h-3.5 w-3.5" />
                      )}
                      <span className="sm:hidden">{t.inventory.removeOrArchive}</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <SafetyDisclaimer compact />

      <AddMedicineModal
        key={editingItem?.id ?? "new"}
        open={addModalOpen}
        editingItem={editingItem}
        onClose={() => {
          setAddModalOpen(false);
          setEditingItem(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(removeTarget)}
        title={interpolate(t.inventory.removeDialogTitle, {
          name: removeTarget?.name ?? "",
        })}
        description={t.inventory.removeDialogDesc}
        confirmLabel={t.inventory.removeDialogConfirm}
        tone="danger"
        onConfirm={() => {
          if (removeTarget) {
            removeMedicine({
              medicineId: removeTarget.id,
              reason: removeReason,
            });
          }
          setRemoveTarget(null);
        }}
        onCancel={() => setRemoveTarget(null)}
      >
        <div className="space-y-2 text-caption">
          <label className="block font-sans font-medium text-ink-muted">
            {t.inventory.removeReasonLabel}
          </label>
          <select
            value={removeReason}
            onChange={(e) =>
              setRemoveReason(
                e.target.value as "disposed" | "consumed" | "not_present" | "other"
              )
            }
            className="h-10 w-full rounded-md border border-input bg-canvas px-3 text-input font-sans text-ink focus:border-accent focus:outline-none"
          >
            <option value="disposed">{t.inventory.reasonDisposed}</option>
            <option value="consumed">{t.inventory.reasonConsumed}</option>
            <option value="not_present">{t.inventory.reasonNotPresent}</option>
            <option value="other">{t.inventory.reasonOther}</option>
          </select>
        </div>
      </ConfirmDialog>
    </div>
  );
}

export default function InventoryPage() {
  return (
    <Suspense fallback={<div className="p-6 text-body-sm font-sans text-ink-muted">...</div>}>
      <InventoryContent />
    </Suspense>
  );
}

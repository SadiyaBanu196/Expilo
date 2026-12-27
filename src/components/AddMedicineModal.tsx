"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronUp, X } from "lucide-react";
import { useExpilo } from "@/context/ExpiloContext";
import { useLanguage } from "@/context/LanguageContext";
import { daysInMonth, formatIsoDate } from "@/lib/dates/parser";
import { detectDuplicates } from "@/lib/inventory/duplicates";
import { ExpiryPrecision, MedicineCategory, MedicineItem } from "@/types/expilo";

const CATEGORIES: MedicineCategory[] = [
  "Emergency",
  "Pain & Fever",
  "Allergy",
  "First Aid",
  "Digestive",
  "Cold & Flu",
  "Prescription",
  "Other",
];

interface AddMedicineModalProps {
  open: boolean;
  editingItem?: MedicineItem | null;
  onClose: () => void;
}

export function AddMedicineModal({ open, editingItem, onClose }: AddMedicineModalProps) {
  const { state, addMedicines, updateMedicine } = useExpilo();
  const { t } = useLanguage();

  const [name, setName] = useState(editingItem?.name ?? "");
  const [precision, setPrecision] = useState<ExpiryPrecision>(
    editingItem?.expiryPrecision ?? "day"
  );
  const [fullDate, setFullDate] = useState(editingItem?.expiryDate ?? "");
  const [monthValue, setMonthValue] = useState(
    editingItem?.expiryDate ? editingItem.expiryDate.slice(0, 7) : ""
  );
  const [dateUnknown, setDateUnknown] = useState(
    editingItem ? editingItem.dateVerificationStatus !== "verified" : false
  );
  const [batchNumber, setBatchNumber] = useState(editingItem?.batchNumber ?? "");
  const [quantity, setQuantity] = useState(editingItem?.quantity ?? "");
  const [category, setCategory] = useState<MedicineCategory>(
    editingItem?.category ?? "Emergency"
  );
  const [purpose, setPurpose] = useState(editingItem?.purpose ?? "");
  const [stockConfirmed, setStockConfirmed] = useState(editingItem?.stockConfirmed ?? true);
  const [notes, setNotes] = useState(editingItem?.notes ?? "");
  const [showOptional, setShowOptional] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(editingItem?.name ?? "");
    setPrecision(editingItem?.expiryPrecision === "month" ? "month" : "day");
    setFullDate(editingItem?.expiryDate ?? "");
    setMonthValue(editingItem?.expiryDate ? editingItem.expiryDate.slice(0, 7) : "");
    setDateUnknown(
      editingItem ? editingItem.dateVerificationStatus !== "verified" : false
    );
    setBatchNumber(editingItem?.batchNumber ?? "");
    setQuantity(editingItem?.quantity ?? "");
    setCategory(editingItem?.category ?? "Emergency");
    setPurpose(editingItem?.purpose ?? "");
    setStockConfirmed(editingItem?.stockConfirmed ?? true);
    setNotes(editingItem?.notes ?? "");
    setShowOptional(
      Boolean(
        editingItem &&
          (editingItem.batchNumber || editingItem.quantity || editingItem.purpose || editingItem.notes)
      )
    );
    setError(null);
  }, [open, editingItem]);

  const computedExpiryIso = useMemo(() => {
    if (dateUnknown) return null;
    if (precision === "day") return fullDate || null;
    if (precision === "month" && /^\d{4}-\d{2}$/.test(monthValue)) {
      const [y, m] = monthValue.split("-").map(Number);
      return formatIsoDate(y, m, daysInMonth(y, m));
    }
    return null;
  }, [dateUnknown, precision, fullDate, monthValue]);

  const duplicates = useMemo(() => {
    if (!name.trim()) return [];
    return detectDuplicates(
      {
        id: editingItem?.id,
        name,
        batchNumber,
        expiryDate: computedExpiryIso,
      },
      state.medicines
    );
  }, [name, batchNumber, computedExpiryIso, editingItem?.id, state.medicines]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError(t.modal.nameRequiredError);
      return;
    }

    if (!dateUnknown && !computedExpiryIso) {
      setError(t.modal.dateRequiredError);
      return;
    }

    const verificationStatus = dateUnknown ? "needs_review" : "verified";

    if (editingItem) {
      updateMedicine({
        id: editingItem.id,
        name: name.trim(),
        expiryDate: computedExpiryIso,
        expiryPrecision: dateUnknown ? "unknown" : precision,
        batchNumber,
        quantity,
        category,
        purpose,
        dateVerificationStatus: verificationStatus,
        stockConfirmed,
        notes,
      });
    } else {
      addMedicines([
        {
          name: name.trim(),
          expiryDate: computedExpiryIso,
          expiryPrecision: dateUnknown ? "unknown" : precision,
          rawExpiryText: dateUnknown
            ? "Marked unknown by user"
            : precision === "month"
            ? monthValue
            : fullDate,
          batchNumber,
          quantity,
          category,
          purpose,
          dateVerificationStatus: verificationStatus,
          stockConfirmed,
          source: "manual",
          notes,
        },
      ]);
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/35 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-xxl border border-hairline bg-canvas p-6 shadow-[0_4px_12px_rgba(0,0,0,0.15)]">
        <div className="flex items-center justify-between border-b border-hairline pb-3">
          <h2 className="text-title font-sans font-medium text-ink">
            {editingItem ? t.modal.editTitle : t.modal.addTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-sm p-1 text-ink-subtle transition hover:bg-surface-nav-pill hover:text-ink"
            aria-label={t.common.closeDialog}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {error && (
            <div className="rounded-xl border border-accent-line bg-accent-wash px-3.5 py-2.5 text-body-sm font-sans text-accent">
              {error}
            </div>
          )}

          <div>
            <label className="block text-form-label font-sans text-ink-muted">
              {t.modal.nameLabel}
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.modal.namePlaceholder}
              className="mt-1.5 h-10 w-full rounded-md border border-input bg-canvas px-3 text-input font-sans text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
            />
          </div>

          {duplicates.length > 0 && (
            <div className="rounded-xl border border-accent-line bg-accent-wash p-3 text-caption font-sans text-ink">
              <div className="flex items-center gap-1.5 font-medium text-accent">
                <AlertTriangle className="h-4 w-4 shrink-0 text-accent" />
                {t.modal.duplicateTitle}
              </div>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-ink-muted">
                {duplicates.map((d) => (
                  <li key={d.existingItem.id}>{d.existingItem.name}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="rounded-xl border border-hairline bg-canvas-soft p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-body-sm font-sans font-medium text-ink">
                {t.modal.expiryLabel}
              </span>
              <label className="flex items-center gap-2 text-caption font-sans text-ink-muted">
                <input
                  type="checkbox"
                  checked={dateUnknown}
                  onChange={(e) => setDateUnknown(e.target.checked)}
                  className="rounded border-input accent-accent"
                />
                {t.modal.dateUnreadableCheckbox}
              </label>
            </div>

            {!dateUnknown ? (
              <div className="mt-3 space-y-2.5">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setPrecision("day")}
                    className={`rounded-pill px-3.5 py-1.5 text-button-sm font-sans transition ${
                      precision === "day"
                        ? "bg-primary text-on-primary"
                        : "border border-hairline bg-canvas text-ink-muted hover:bg-surface-muted hover:text-ink"
                    }`}
                  >
                    {t.modal.exactDayBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrecision("month")}
                    className={`rounded-pill px-3.5 py-1.5 text-button-sm font-sans transition ${
                      precision === "month"
                        ? "bg-primary text-on-primary"
                        : "border border-hairline bg-canvas text-ink-muted hover:bg-surface-muted hover:text-ink"
                    }`}
                  >
                    {t.modal.monthYearBtn}
                  </button>
                </div>

                {precision === "day" ? (
                  <input
                    type="date"
                    value={fullDate}
                    onChange={(e) => setFullDate(e.target.value)}
                    className="h-10 w-full rounded-md border border-input bg-canvas px-3 text-input font-sans text-ink focus:border-accent focus:outline-none"
                  />
                ) : (
                  <div>
                    <input
                      type="month"
                      value={monthValue}
                      onChange={(e) => setMonthValue(e.target.value)}
                      className="h-10 w-full rounded-md border border-input bg-canvas px-3 text-input font-sans text-ink focus:border-accent focus:outline-none"
                    />
                    <p className="mt-1 text-[11px] font-sans text-ink-subtle">
                      {t.modal.monthHelper}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <p className="mt-2 text-caption font-sans leading-relaxed text-accent">
                {t.modal.unknownHelper}
              </p>
            )}
          </div>

          <div>
            <label className="block text-form-label font-sans text-ink-muted">
              {t.modal.categoryLabel}
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as MedicineCategory)}
              className="mt-1.5 h-10 w-full rounded-md border border-input bg-canvas px-3 text-input font-sans text-ink focus:border-accent focus:outline-none"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t.categories[c]}
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-center gap-2 text-body-sm font-sans text-ink-muted">
            <input
              type="checkbox"
              checked={stockConfirmed}
              onChange={(e) => setStockConfirmed(e.target.checked)}
              className="rounded border-input accent-accent"
            />
            {t.modal.stockCheckbox}
          </label>

          {/* Progressive disclosure for optional details */}
          <div className="rounded-xl border border-hairline bg-canvas-soft">
            <button
              type="button"
              onClick={() => setShowOptional((v) => !v)}
              className="flex w-full items-center justify-between px-3.5 py-2.5 text-caption font-sans font-medium text-ink-muted hover:text-ink"
            >
              <span>{t.scanner.moreDetailsToggle}</span>
              {showOptional ? (
                <ChevronUp className="h-4 w-4 text-ink-subtle" />
              ) : (
                <ChevronDown className="h-4 w-4 text-ink-subtle" />
              )}
            </button>

            {showOptional && (
              <div className="space-y-3 border-t border-hairline p-3.5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-caption font-sans text-ink-muted">
                      {t.modal.batchLabel}
                    </label>
                    <input
                      type="text"
                      value={batchNumber}
                      onChange={(e) => setBatchNumber(e.target.value)}
                      placeholder={t.modal.batchPlaceholder}
                      className="mt-1 h-10 w-full rounded-md border border-input bg-canvas px-3 text-input font-sans text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-caption font-sans text-ink-muted">
                      {t.modal.quantityLabel}
                    </label>
                    <input
                      type="text"
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                      placeholder={t.modal.quantityPlaceholder}
                      className="mt-1 h-10 w-full rounded-md border border-input bg-canvas px-3 text-input font-sans text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-caption font-sans text-ink-muted">
                    {t.modal.purposeLabel}
                  </label>
                  <input
                    type="text"
                    value={purpose}
                    onChange={(e) => setPurpose(e.target.value)}
                    placeholder={t.modal.purposePlaceholder}
                    className="mt-1 h-10 w-full rounded-md border border-input bg-canvas px-3 text-input font-sans text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-caption font-sans text-ink-muted">
                    {t.modal.notesLabel}
                  </label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={t.modal.notesPlaceholder}
                    className="mt-1 w-full rounded-md border border-input bg-canvas px-3 py-2 text-input font-sans text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2.5 border-t border-hairline pt-4">
            <button
              type="button"
              onClick={onClose}
              className="h-[38px] rounded-pill bg-surface-muted px-4 text-button font-sans text-ink transition hover:bg-surface-chip"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              className="h-[38px] rounded-pill bg-primary px-4 text-button font-sans text-on-primary transition hover:opacity-90"
            >
              {editingItem ? t.modal.saveEdit : t.modal.saveNew}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

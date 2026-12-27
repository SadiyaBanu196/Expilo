import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "@/lib/demo/seedData";
import { classifyMedicine } from "@/lib/expiry/engine";
import { detectDuplicates } from "@/lib/inventory/duplicates";
import { parseOcrPackageText } from "@/lib/ocr/parser";
import { MedicineItem } from "@/types/expilo";

function makeMed(overrides: Partial<MedicineItem> = {}): MedicineItem {
  return {
    id: "med_1",
    name: "Paracetamol 500mg",
    normalizedName: "paracetamol",
    expiryDate: "2027-06-30",
    expiryPrecision: "month",
    rawExpiryText: "06/2027",
    dateVerificationStatus: "verified",
    medicineStatus: "date_verified",
    stockConfirmed: true,
    lastStockConfirmedAt: "2026-12-20T10:00:00.000Z",
    source: "manual",
    createdAt: "2026-12-20T10:00:00.000Z",
    updatedAt: "2026-12-20T10:00:00.000Z",
    ...overrides,
  };
}

describe("Expiry Classification Engine & OCR / Duplicate Rules", () => {
  const now = new Date("2026-12-27T12:00:00.000Z");

  it("classifies unverified dates as needs_review (never safe)", () => {
    const med = makeMed({
      expiryDate: null,
      dateVerificationStatus: "needs_review",
    });
    const cls = classifyMedicine(med, DEFAULT_SETTINGS, now);
    expect(cls.status).toBe("needs_review");
    expect(cls.flags.isDateUnverified).toBe(true);
  });

  it("classifies past dates as expired with real day countdown", () => {
    const med = makeMed({ expiryDate: "2026-12-17" });
    const cls = classifyMedicine(med, DEFAULT_SETTINGS, now);
    expect(cls.status).toBe("expired");
    expect(cls.daysUntilExpiry).toBe(-10);
    expect(cls.countdownLabel).toBe("Expired 10 days ago");
  });

  it("classifies within 30d window with confirmed stock as expiring_soon", () => {
    const med = makeMed({ expiryDate: "2027-01-10" });
    const cls = classifyMedicine(med, DEFAULT_SETTINGS, now);
    expect(cls.status).toBe("expiring_soon");
    expect(cls.daysUntilExpiry).toBe(14);
  });

  it("classifies near-expiry without stock confirmation as stock_unconfirmed", () => {
    const med = makeMed({
      expiryDate: "2027-01-10",
      stockConfirmed: false,
      lastStockConfirmedAt: null,
    });
    const cls = classifyMedicine(med, DEFAULT_SETTINGS, now);
    expect(cls.status).toBe("stock_unconfirmed");
    expect(cls.flags.isExpiringSoon).toBe(true);
    expect(cls.flags.isStockUnconfirmed).toBe(true);
  });

  it("classifies far-future verified & stock-confirmed item as date_verified", () => {
    const med = makeMed({ expiryDate: "2027-08-31" });
    const cls = classifyMedicine(med, DEFAULT_SETTINGS, now);
    expect(cls.status).toBe("date_verified");
  });

  it("preserves removed status", () => {
    const med = makeMed({ medicineStatus: "removed", removedAt: "2026-12-26T00:00:00.000Z" });
    const cls = classifyMedicine(med, DEFAULT_SETTINGS, now);
    expect(cls.status).toBe("removed");
  });

  it("parses OCR package text, batch numbers, and flags low confidence", () => {
    const good = parseOcrPackageText(
      "Ibuprofen 400mg Tablets\nBATCH: IBU-209\nEXP: 08/2027",
      88
    );
    expect(good.medicineName).toContain("Ibuprofen");
    expect(good.batchNumber).toBe("IBU-209");
    expect(good.suggestedExpiryDate).toBe("2027-08-31");
    expect(good.suggestedVerificationStatus).toBe("verified");

    const batchNoColon = parseOcrPackageText(
      "Paracetamol 500mg Tablets\nBATCH NO: PCM-408A\nEXP: 10/2027",
      94
    );
    expect(batchNoColon.batchNumber).toBe("PCM-408A");

    const blurry = parseOcrPackageText("1bupr0fen\nEXP 04/06/2027", 45);
    expect(blurry.requiresReview).toBe(true);
    expect(blurry.suggestedVerificationStatus).toBe("needs_review");
    expect(blurry.warnings.length).toBeGreaterThan(0);
  });

  it("never pre-fills a proposed expiry date for ambiguous OCR dates", () => {
    const ambiguous = parseOcrPackageText(
      "Electrolyte ORS Sachets\nLOT: ORS-9921\nEXP: 04/06/2027",
      96
    );
    expect(ambiguous.dateParse.status).toBe("ambiguous");
    expect(ambiguous.suggestedExpiryDate).toBeNull();
    expect(ambiguous.suggestedVerificationStatus).toBe("needs_review");
    expect(ambiguous.requiresReview).toBe(true);
  });

  it("detects exact batch duplicates, different batches, and similar names", () => {
    const existing = [
      makeMed({ id: "m1", name: "Paracetamol 500mg", normalizedName: "paracetamol", batchNumber: "B100" }),
      makeMed({ id: "m2", name: "Azithromycin 250mg", normalizedName: "azithromycin", batchNumber: "AZ1" }),
    ];

    const exact = detectDuplicates({ name: "Paracetamol 500mg Tablets", batchNumber: "B100" }, existing);
    expect(exact[0]?.matchType).toBe("exact_batch");

    const diffBatch = detectDuplicates({ name: "Paracetamol 500mg", batchNumber: "B200" }, existing);
    expect(diffBatch[0]?.matchType).toBe("same_medicine_different_batch");

    const typo = detectDuplicates({ name: "Azithromicin 250mg", batchNumber: "AZ9" }, existing);
    expect(typo[0]?.matchType).toBe("similar_name");
  });
});

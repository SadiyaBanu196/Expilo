import { DateParseResult, parseMedicineDates } from "@/lib/dates/parser";
import { DateVerificationStatus, ExpiryPrecision } from "@/types/expilo";

export interface OcrExtractionResult {
  rawText: string;
  ocrConfidence: number; // 0-100
  medicineName: string;
  nameConfidence: "high" | "medium" | "low";
  batchNumber: string;
  packagingContext: string;
  dateParse: DateParseResult;
  suggestedExpiryDate: string | null;
  suggestedPrecision: ExpiryPrecision;
  suggestedVerificationStatus: DateVerificationStatus;
  warnings: string[];
  requiresReview: boolean;
}

const NOISE_LINE_REGEX =
  /^(batch|lot|b\.?\s*no|exp|expiry|expires|mfg|mfd|dom|use\s*by|best\s*before|keep\s*out|store\s*below|do\s*not|for\s*external|oral\s*use|rx|otc|ndc|gtin|mrp|rs\.?|price)/i;

const DOSAGE_OR_FORM_REGEX =
  /\b(\d+(?:\.\d+)?\s*(?:mg|mcg|ml|g|iu|%)|tablets?|capsules?|syrup|suspension|solution|auto-?injector|inhaler|cream|ointment|drops|sachets?)\b/i;

export function extractBatchNumber(rawText: string): string {
  const patterns = [
    /\b(?:batch\s*(?:no\.?|#)?[:\s#-]*|b\.?\s*no\.?[:\s#-]*|lot\s*(?:no\.?|#)?[:\s#-]*|bn[:\s#-]*)\s*([A-Z0-9-]{3,16})\b/i,
  ];
  for (const regex of patterns) {
    const match = rawText.match(regex);
    if (match && match[1]) {
      const cleaned = match[1].trim();
      // Avoid matching words like "NUMBER" or "DATE"
      if (!/^(number|date|exp|mfg)$/i.test(cleaned)) {
        return cleaned.toUpperCase();
      }
    }
  }
  return "";
}

export function extractMedicineNameCandidate(rawText: string): {
  name: string;
  confidence: "high" | "medium" | "low";
  packagingContext: string;
} {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/[|_~`]+/g, " ").replace(/\s+/g, " ").trim())
    .filter((l) => l.length >= 3);

  if (lines.length === 0) {
    return { name: "", confidence: "low", packagingContext: "" };
  }

  const scored = lines.map((line, idx) => {
    let score = 0;
    const alphaCount = (line.match(/[a-zA-Z]/g) || []).length;
    const digitCount = (line.match(/\d/g) || []).length;

    if (alphaCount < 3) score -= 50;
    if (NOISE_LINE_REGEX.test(line)) score -= 40;
    if (/^\d[\d\s/.-]+$/.test(line)) score -= 50;
    if (DOSAGE_OR_FORM_REGEX.test(line)) score += 20;
    if (idx === 0 || idx === 1) score += 15;
    if (line.length >= 4 && line.length <= 48) score += 12;
    if (alphaCount > digitCount * 2) score += 10;
    // Penalize lines full of strange OCR symbols
    const symbolCount = (line.match(/[^a-zA-Z0-9\s.,/-]/g) || []).length;
    score -= symbolCount * 8;

    return { line, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const best = scored[0];

  const packagingLines = lines
    .filter((l) => DOSAGE_OR_FORM_REGEX.test(l) || /\b(store|keep|oral|topical|emergency|sterile)\b/i.test(l))
    .slice(0, 3);

  if (!best || best.score < 5) {
    return {
      name: best && best.score > -10 ? best.line : "",
      confidence: "low",
      packagingContext: packagingLines.join(" | "),
    };
  }

  const confidence: "high" | "medium" | "low" =
    best.score >= 35 ? "high" : best.score >= 15 ? "medium" : "low";

  return {
    name: best.line,
    confidence,
    packagingContext: packagingLines.join(" | "),
  };
}

export function parseOcrPackageText(
  rawText: string,
  ocrConfidence: number
): OcrExtractionResult {
  const warnings: string[] = [];
  const trimmed = rawText.trim();

  const { name, confidence: nameConfidence, packagingContext } =
    extractMedicineNameCandidate(trimmed);
  const batchNumber = extractBatchNumber(trimmed);
  const dateParse = parseMedicineDates(trimmed);

  if (ocrConfidence < 60) {
    warnings.push(
      `Low image/OCR quality (${Math.round(ocrConfidence)}% confidence). Do not rely on unverified text — inspect the physical package.`
    );
  }

  if (!name || nameConfidence === "low") {
    warnings.push(
      "Medicine name could not be reliably identified from this image. Enter or verify the printed medicine name."
    );
  }

  if (dateParse.warning) {
    warnings.push(dateParse.warning);
  }

  let suggestedVerificationStatus: DateVerificationStatus = "needs_review";
  if (
    dateParse.status === "parsed" &&
    dateParse.confidence === "high" &&
    ocrConfidence >= 65 &&
    dateParse.selectedDate
  ) {
    // Still requires explicit user confirmation in the OCR review step before saving,
    // or flags needs_review if anything is uncertain.
    suggestedVerificationStatus = "verified";
  } else if (dateParse.status === "unreadable") {
    suggestedVerificationStatus = "unreadable";
  } else {
    suggestedVerificationStatus = "needs_review";
  }

  const requiresReview =
    suggestedVerificationStatus !== "verified" ||
    nameConfidence !== "high" ||
    ocrConfidence < 70 ||
    warnings.length > 0;

  return {
    rawText: trimmed,
    ocrConfidence: Math.round(ocrConfidence),
    medicineName: name,
    nameConfidence,
    batchNumber,
    packagingContext,
    dateParse,
    suggestedExpiryDate: dateParse.selectedDate,
    suggestedPrecision: dateParse.precision,
    suggestedVerificationStatus,
    warnings,
    requiresReview,
  };
}

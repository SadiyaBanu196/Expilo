import { MedicineItem } from "@/types/expilo";

export interface DuplicateMatch {
  existingItem: MedicineItem;
  matchType: "exact_batch" | "same_medicine_different_batch" | "similar_name";
  reason: string;
}

export function normalizeMedicineName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b\d+\s*(mg|mcg|ml|g|iu|%)\b/gi, "")
    .replace(/\b(tablets?|tabs?|capsules?|caps?|syrup|suspension|solution|cream|gel|drops|inhaler|pack|strip)\b/gi, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }
  return dp[m][n];
}

export function detectDuplicates(
  candidate: {
    id?: string;
    name: string;
    batchNumber?: string;
    expiryDate?: string | null;
  },
  existing: MedicineItem[]
): DuplicateMatch[] {
  const normalizedCandidate = normalizeMedicineName(candidate.name);
  if (!normalizedCandidate) return [];

  const candidateBatch = candidate.batchNumber?.trim().toLowerCase() || "";
  const matches: DuplicateMatch[] = [];

  for (const item of existing) {
    if (item.medicineStatus === "removed" || item.archived) continue;
    if (candidate.id && item.id === candidate.id) continue;

    const itemNormalized = item.normalizedName || normalizeMedicineName(item.name);
    const itemBatch = item.batchNumber?.trim().toLowerCase() || "";

    if (itemNormalized === normalizedCandidate) {
      if (candidateBatch && itemBatch && candidateBatch === itemBatch) {
        matches.push({
          existingItem: item,
          matchType: "exact_batch",
          reason: `Exact duplicate: "${item.name}" with batch ${item.batchNumber} is already in inventory.`,
        });
      } else if (
        !candidateBatch &&
        !itemBatch &&
        candidate.expiryDate &&
        item.expiryDate === candidate.expiryDate
      ) {
        matches.push({
          existingItem: item,
          matchType: "exact_batch",
          reason: `Potential duplicate: "${item.name}" with the same expiry date (${item.expiryDate}) already exists.`,
        });
      } else {
        matches.push({
          existingItem: item,
          matchType: "same_medicine_different_batch",
          reason: `Same medicine ("${item.name}") found with ${
            item.batchNumber ? `batch ${item.batchNumber}` : "different batch/expiry"
          }. Confirm if this is a separate pack.`,
        });
      }
      continue;
    }

    // Similar medicine name check (e.g. slight OCR typo or look-alike)
    const maxLen = Math.max(normalizedCandidate.length, itemNormalized.length);
    if (maxLen >= 5) {
      const dist = levenshteinDistance(normalizedCandidate, itemNormalized);
      const similarity = 1 - dist / maxLen;
      if (similarity >= 0.72) {
        matches.push({
          existingItem: item,
          matchType: "similar_name",
          reason: `Similar medicine name to existing "${item.name}" (possible OCR typo or look-alike medicine — verify carefully).`,
        });
      }
    }
  }

  return matches;
}

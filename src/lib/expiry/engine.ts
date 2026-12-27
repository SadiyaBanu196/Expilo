import {
  AppSettings,
  MedicineItem,
  MedicineStatus,
  UrgencyLevel,
} from "@/types/expilo";

export interface ExpiryClassification {
  status: MedicineStatus;
  daysUntilExpiry: number | null;
  daysSinceStockConfirmed: number | null;
  urgency: UrgencyLevel;
  countdownLabel: string;
  explanation: string;
  reasons: string[];
  flags: {
    isExpired: boolean;
    isExpiringSoon: boolean;
    isDateUnverified: boolean;
    isStockUnconfirmed: boolean;
    isStockStale: boolean;
    isRemoved: boolean;
  };
}

const MS_PER_DAY = 86_400_000;

/**
 * Computes whole calendar day difference between target YYYY-MM-DD and reference Date (UTC calendar day).
 */
export function calculateDaysUntilExpiry(expiryIso: string, now: Date): number {
  const [y, m, d] = expiryIso.split("-").map(Number);
  const expiryUtc = Date.UTC(y, m - 1, d);
  const nowUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((expiryUtc - nowUtc) / MS_PER_DAY);
}

export function calculateDaysSince(isoTimestamp: string | null | undefined, now: Date): number | null {
  if (!isoTimestamp) return null;
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) return null;
  const thenUtc = Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate());
  const nowUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.round((nowUtc - thenUtc) / MS_PER_DAY));
}

export function formatCountdownLabel(daysUntilExpiry: number | null): string {
  if (daysUntilExpiry === null) return "Date unverified";
  if (daysUntilExpiry < 0) {
    const overdue = Math.abs(daysUntilExpiry);
    return overdue === 1 ? "Expired 1 day ago" : `Expired ${overdue} days ago`;
  }
  if (daysUntilExpiry === 0) return "Expires today";
  if (daysUntilExpiry === 1) return "Expires tomorrow";
  return `${daysUntilExpiry} days remaining`;
}

export function classifyMedicine(
  item: MedicineItem,
  settings: AppSettings,
  now: Date = new Date()
): ExpiryClassification {
  const reasons: string[] = [];

  if (item.medicineStatus === "removed" || item.archived) {
    return {
      status: "removed",
      daysUntilExpiry: item.expiryDate ? calculateDaysUntilExpiry(item.expiryDate, now) : null,
      daysSinceStockConfirmed: calculateDaysSince(item.lastStockConfirmedAt, now),
      urgency: "low",
      countdownLabel: item.removedReason ? `Removed (${item.removedReason})` : "Removed",
      explanation: item.removedAt
        ? `Marked as removed on ${item.removedAt.slice(0, 10)}. Kept only in audit history.`
        : "Item was marked removed or archived by the user.",
      reasons: ["Explicitly marked removed/archived by user."],
      flags: {
        isExpired: false,
        isExpiringSoon: false,
        isDateUnverified: false,
        isStockUnconfirmed: false,
        isStockStale: false,
        isRemoved: true,
      },
    };
  }

  const daysSinceStockConfirmed = calculateDaysSince(item.lastStockConfirmedAt, now);
  const isStockStale =
    daysSinceStockConfirmed !== null && daysSinceStockConfirmed > settings.stockStaleDays;
  const isStockUnconfirmed = !item.stockConfirmed || isStockStale;

  // Safety rule: Unknown or unverified expiry date MUST be Needs Review, never Safe/Verified.
  if (item.dateVerificationStatus !== "verified" || !item.expiryDate) {
    reasons.push(
      item.dateVerificationStatus === "unreadable"
        ? "OCR could not reliably read an expiry date."
        : "Expiry date has not been explicitly verified by the user."
    );
    if (isStockUnconfirmed) {
      reasons.push("Physical presence in cabinet has not been recently confirmed.");
    }
    return {
      status: "needs_review",
      daysUntilExpiry: null,
      daysSinceStockConfirmed,
      urgency: "high",
      countdownLabel: "Needs date verification",
      explanation:
        "Expiry date is missing, ambiguous, or unverified. EXPILO treats unverified items as Needs Review rather than assuming safety.",
      reasons,
      flags: {
        isExpired: false,
        isExpiringSoon: false,
        isDateUnverified: true,
        isStockUnconfirmed,
        isStockStale,
        isRemoved: false,
      },
    };
  }

  const daysUntilExpiry = calculateDaysUntilExpiry(item.expiryDate, now);
  const countdownLabel = formatCountdownLabel(daysUntilExpiry);

  if (daysUntilExpiry < 0) {
    reasons.push(`Printed expiry (${item.expiryDate}) passed ${Math.abs(daysUntilExpiry)} day(s) ago.`);
    if (isStockUnconfirmed) {
      reasons.push("Physical presence needs confirmation before creating a disposal task.");
    } else {
      reasons.push("Confirmed still present in household cabinet; requires disposal review.");
    }

    return {
      status: "expired",
      daysUntilExpiry,
      daysSinceStockConfirmed,
      urgency: Math.abs(daysUntilExpiry) > 30 || item.stockConfirmed ? "critical" : "high",
      countdownLabel,
      explanation: isStockUnconfirmed
        ? `Expired ${Math.abs(daysUntilExpiry)} day(s) ago. Confirm whether this package is still physically present before scheduling disposal.`
        : `Expired ${Math.abs(daysUntilExpiry)} day(s) ago and confirmed still present. Review local pharmacy take-back or approved disposal guidance.`,
      reasons,
      flags: {
        isExpired: true,
        isExpiringSoon: false,
        isDateUnverified: false,
        isStockUnconfirmed,
        isStockStale,
        isRemoved: false,
      },
    };
  }

  const isExpiringSoon = daysUntilExpiry <= settings.warningWindowDays;

  if (isExpiringSoon) {
    reasons.push(
      `Within the ${settings.warningWindowDays}-day warning window (${daysUntilExpiry} day(s) remaining).`
    );

    if (isStockUnconfirmed) {
      reasons.push(
        !item.stockConfirmed
          ? "Stock presence has never been confirmed."
          : `Last stock check was ${daysSinceStockConfirmed} day(s) ago (exceeds ${settings.stockStaleDays}-day window).`
      );
      return {
        status: "stock_unconfirmed",
        daysUntilExpiry,
        daysSinceStockConfirmed,
        urgency: daysUntilExpiry <= settings.urgentWindowDays ? "high" : "medium",
        countdownLabel,
        explanation: `Expires in ${daysUntilExpiry} day(s), and physical stock presence is unconfirmed. Verify whether this medicine is still in your cabinet.`,
        reasons,
        flags: {
          isExpired: false,
          isExpiringSoon: true,
          isDateUnverified: false,
          isStockUnconfirmed: true,
          isStockStale,
          isRemoved: false,
        },
      };
    }

    const urgency: UrgencyLevel =
      daysUntilExpiry <= settings.urgentWindowDays ? "high" : "medium";
    reasons.push("Stock presence is confirmed.");

    return {
      status: "expiring_soon",
      daysUntilExpiry,
      daysSinceStockConfirmed,
      urgency,
      countdownLabel,
      explanation: `Verified expiry date is ${daysUntilExpiry} day(s) away (within ${settings.warningWindowDays}-day alert window). Check package instructions and storage condition.`,
      reasons,
      flags: {
        isExpired: false,
        isExpiringSoon: true,
        isDateUnverified: false,
        isStockUnconfirmed: false,
        isStockStale: false,
        isRemoved: false,
      },
    };
  }

  if (isStockUnconfirmed) {
    reasons.push(
      !item.stockConfirmed
        ? "Expiry date is verified, but physical presence in cabinet is unconfirmed."
        : `Last stock confirmation was ${daysSinceStockConfirmed} day(s) ago (exceeds ${settings.stockStaleDays}-day threshold).`
    );
    return {
      status: "stock_unconfirmed",
      daysUntilExpiry,
      daysSinceStockConfirmed,
      urgency: "low",
      countdownLabel,
      explanation:
        "Expiry date is verified, but it has been a while since this medicine was confirmed present in your cabinet.",
      reasons,
      flags: {
        isExpired: false,
        isExpiringSoon: false,
        isDateUnverified: false,
        isStockUnconfirmed: true,
        isStockStale,
        isRemoved: false,
      },
    };
  }

  reasons.push(
    `Expiry date verified (${daysUntilExpiry} day(s) remaining, outside ${settings.warningWindowDays}-day warning window).`
  );
  reasons.push("Stock presence confirmed within threshold.");

  return {
    status: "date_verified",
    daysUntilExpiry,
    daysSinceStockConfirmed,
    urgency: "low",
    countdownLabel,
    explanation:
      "Printed expiry date is verified and beyond the alert window. Note: printed expiry assumes proper storage and unopened integrity unless package specifies otherwise.",
    reasons,
    flags: {
      isExpired: false,
      isExpiringSoon: false,
      isDateUnverified: false,
      isStockUnconfirmed: false,
      isStockStale: false,
      isRemoved: false,
    },
  };
}

import { ExpiryClassification } from "@/lib/expiry/engine";
import {
  AppSettings,
  ExpiryPrecision,
  FollowUpTask,
  InAppNotification,
  MedicineItem,
} from "@/types/expilo";
import { Locale, TranslationDictionary } from "./types";

export function interpolate(
  template: string,
  vars: Record<string, string | number>
): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    vars[key] !== undefined ? String(vars[key]) : `{${key}}`
  );
}

function intlLocale(locale: Locale): string {
  return locale === "te" ? "te-IN" : "en-US";
}

export function formatLocalizedDate(
  value: string | Date | null | undefined,
  locale: Locale
): string {
  if (!value) return "—";
  const d =
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? (() => {
          const [y, m, day] = value.split("-").map(Number);
          return new Date(y, m - 1, day);
        })()
      : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return new Intl.DateTimeFormat(intlLocale(locale), {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(d);
}

export function formatLocalizedDateTime(
  value: string | Date | null | undefined,
  locale: Locale
): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return new Intl.DateTimeFormat(intlLocale(locale), {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
}

export function formatLocalizedExpiry(
  expiryDate: string | null,
  precision: ExpiryPrecision,
  t: TranslationDictionary,
  locale: Locale
): string {
  if (!expiryDate) return t.dynamic.unverifiedMissing;
  if (precision === "month") {
    const [y, m] = expiryDate.split("-");
    const d = new Date(Number(y), Number(m) - 1, 1);
    const formattedMonth = Number.isNaN(d.getTime())
      ? `${m}/${y}`
      : new Intl.DateTimeFormat(intlLocale(locale), {
          year: "numeric",
          month: "short",
        }).format(d);
    return `${formattedMonth} ${t.dynamic.endOfMonthSuffix}`;
  }
  return formatLocalizedDate(expiryDate, locale);
}

export function formatLocalizedCountdown(
  cls: ExpiryClassification,
  med: MedicineItem,
  t: TranslationDictionary
): string {
  if (cls.flags.isRemoved) {
    return t.dynamic.removedLabel(med.removedReason);
  }
  if (cls.flags.isDateUnverified || cls.daysUntilExpiry === null) {
    return t.dynamic.needsDateVerification;
  }
  if (cls.daysUntilExpiry < 0) {
    return t.dynamic.expiredDaysAgo(Math.abs(cls.daysUntilExpiry));
  }
  if (cls.daysUntilExpiry === 0) return t.dynamic.expiresToday;
  if (cls.daysUntilExpiry === 1) return t.dynamic.expiresTomorrow;
  return t.dynamic.daysRemaining(cls.daysUntilExpiry);
}

export function getLocalizedExplanation(
  cls: ExpiryClassification,
  settings: AppSettings,
  t: TranslationDictionary
): string {
  if (cls.flags.isRemoved) return t.dynamic.statusExplanations.removed;
  if (cls.flags.isDateUnverified) return t.dynamic.statusExplanations.needsReview;
  if (cls.flags.isExpired && cls.daysUntilExpiry !== null) {
    const overdue = Math.abs(cls.daysUntilExpiry);
    return cls.flags.isStockUnconfirmed
      ? t.dynamic.statusExplanations.expiredUnconfirmed(overdue)
      : t.dynamic.statusExplanations.expiredConfirmed(overdue);
  }
  if (cls.flags.isExpiringSoon && cls.daysUntilExpiry !== null) {
    return cls.flags.isStockUnconfirmed
      ? t.dynamic.statusExplanations.expiringSoonUnconfirmed(cls.daysUntilExpiry)
      : t.dynamic.statusExplanations.expiringSoonConfirmed(
          cls.daysUntilExpiry,
          settings.warningWindowDays
        );
  }
  if (cls.flags.isStockUnconfirmed) {
    return t.dynamic.statusExplanations.stockUnconfirmed;
  }
  return t.dynamic.statusExplanations.dateVerified;
}

export function getLocalizedTaskCopy(
  task: FollowUpTask,
  cls: ExpiryClassification | undefined,
  t: TranslationDictionary
): { title: string; reason: string } {
  const medName = task.medicineName;
  switch (task.type) {
    case "confirm_date":
      return {
        title: t.dynamic.taskTitles.confirm_date(medName),
        reason: t.dynamic.taskReasons.confirm_date,
      };
    case "confirm_stock":
      if (cls?.flags.isExpired) {
        return {
          title: t.dynamic.taskTitles.confirm_stock_expired(medName),
          reason: t.dynamic.taskReasons.confirm_stock_expired,
        };
      }
      if (cls?.flags.isExpiringSoon && cls.daysUntilExpiry !== null) {
        return {
          title: t.dynamic.taskTitles.confirm_stock_soon(medName),
          reason: t.dynamic.taskReasons.confirm_stock_soon(cls.daysUntilExpiry),
        };
      }
      return {
        title: t.dynamic.taskTitles.confirm_stock_general(medName),
        reason: t.dynamic.taskReasons.confirm_stock_general,
      };
    case "disposal_review":
      return {
        title: t.dynamic.taskTitles.disposal_review(medName),
        reason: t.dynamic.taskReasons.disposal_review,
      };
    case "rescan_needed":
      return {
        title: t.dynamic.taskTitles.rescan_needed(medName),
        reason: t.dynamic.taskReasons.rescan_needed,
      };
    default:
      return { title: task.title, reason: task.reason };
  }
}

export function getLocalizedNotificationCopy(
  notif: InAppNotification,
  med: MedicineItem | undefined,
  cls: ExpiryClassification | undefined,
  t: TranslationDictionary,
  locale: Locale
): { title: string; message: string } {
  const medName = med?.name ?? notif.title;
  if (notif.kind === "snoozed_reminder") {
    return {
      title: t.dynamic.notificationTitles.snoozed_wake(medName),
      message: t.dynamic.notificationMessages.snoozed_wake,
    };
  }
  if (notif.kind === "expired_review") {
    return {
      title: t.dynamic.notificationTitles.disposal_review(medName),
      message: t.dynamic.notificationMessages.disposal_review(medName),
    };
  }
  if (notif.kind === "stock_confirmation") {
    if (cls?.flags.isExpired) {
      return {
        title: t.dynamic.notificationTitles.expired_stock(medName),
        message: t.dynamic.notificationMessages.expired_stock(medName),
      };
    }
    if (cls?.daysUntilExpiry !== null && cls?.daysUntilExpiry !== undefined) {
      return {
        title: t.dynamic.notificationTitles.near_expiry_stock(medName, cls.daysUntilExpiry),
        message: t.dynamic.notificationMessages.near_expiry_stock(medName, cls.daysUntilExpiry),
      };
    }
  }
  if (notif.kind === "upcoming_expiry" && cls?.daysUntilExpiry !== null && cls?.daysUntilExpiry !== undefined) {
    const dateStr = med?.expiryDate
      ? formatLocalizedDate(med.expiryDate, locale)
      : "";
    return {
      title:
        cls.daysUntilExpiry === 0
          ? t.dynamic.notificationTitles.expires_today(medName)
          : t.dynamic.notificationTitles.expiring_in_days(medName, cls.daysUntilExpiry),
      message: t.dynamic.notificationMessages.upcoming_expiry(medName, dateStr),
    };
  }
  if (notif.kind === "pending_task") {
    if (notif.dedupeKey.startsWith("confirm_date:")) {
      return {
        title: t.dynamic.notificationTitles.confirm_date(medName),
        message: t.dynamic.notificationMessages.confirm_date,
      };
    }
    if (notif.dedupeKey.startsWith("escalate:")) {
      return {
        title: t.dynamic.notificationTitles.overdue_reminder(medName),
        message: t.dynamic.notificationMessages.overdue_reminder,
      };
    }
  }
  return { title: notif.title, message: notif.message };
}

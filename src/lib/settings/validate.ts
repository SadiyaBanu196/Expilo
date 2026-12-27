import { AppSettings } from "@/types/expilo";

export interface SettingsDraft {
  warningWindowDays: number;
  urgentWindowDays: number;
  stockStaleDays: number;
  snoozeDefaultHours: number;
  reminderCooldownHours: number;
  maxEscalationLevel: number;
}

function clampInt(
  value: number,
  min: number,
  max: number,
  fallback: number,
  allowZero = false
): number {
  if (!Number.isFinite(value)) return fallback;
  if (allowZero && value === 0) return 0;
  if (value <= 0 && !allowZero) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

/**
 * Validates and clamps the settings form. Returns an error (and no settings)
 * when the urgent alert window would exceed the warning window, which would
 * make the two thresholds internally inconsistent.
 */
export function buildSettingsFromDraft(draft: SettingsDraft): {
  settings: AppSettings | null;
  error: string | null;
} {
  const warningWindowDays = clampInt(draft.warningWindowDays, 1, 180, 30);
  const urgentWindowDays = clampInt(draft.urgentWindowDays, 1, 60, 7);
  const stockStaleDays = clampInt(draft.stockStaleDays, 7, 365, 60);
  const snoozeDefaultHours = clampInt(draft.snoozeDefaultHours, 1, 168, 24);
  const reminderCooldownHours = clampInt(draft.reminderCooldownHours, 1, 72, 12);
  const maxEscalationLevel = clampInt(draft.maxEscalationLevel, 0, 10, 3, true);

  if (urgentWindowDays > warningWindowDays) {
    return {
      settings: null,
      error:
        "Urgent alert window cannot be longer than the upcoming expiry warning window.",
    };
  }

  return {
    settings: {
      warningWindowDays,
      urgentWindowDays,
      stockStaleDays,
      snoozeDefaultHours,
      reminderCooldownHours,
      maxEscalationLevel,
    },
    error: null,
  };
}

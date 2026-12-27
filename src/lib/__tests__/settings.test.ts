import { describe, expect, it } from "vitest";
import { buildSettingsFromDraft } from "@/lib/settings/validate";

describe("Settings validation", () => {
  it("rejects an urgent alert window longer than the warning window", () => {
    const result = buildSettingsFromDraft({
      warningWindowDays: 5,
      urgentWindowDays: 30,
      stockStaleDays: 60,
      snoozeDefaultHours: 24,
      reminderCooldownHours: 12,
      maxEscalationLevel: 3,
    });
    expect(result.settings).toBeNull();
    expect(result.error).toBeTruthy();
  });

  it("accepts valid thresholds including snooze and escalation settings", () => {
    const result = buildSettingsFromDraft({
      warningWindowDays: 45,
      urgentWindowDays: 10,
      stockStaleDays: 90,
      snoozeDefaultHours: 12,
      reminderCooldownHours: 6,
      maxEscalationLevel: 2,
    });
    expect(result.error).toBeNull();
    expect(result.settings).toEqual({
      warningWindowDays: 45,
      urgentWindowDays: 10,
      stockStaleDays: 90,
      snoozeDefaultHours: 12,
      reminderCooldownHours: 6,
      maxEscalationLevel: 2,
    });
  });

  it("clamps out-of-range values and allows zero escalation to disable reminders", () => {
    const result = buildSettingsFromDraft({
      warningWindowDays: 999,
      urgentWindowDays: 0,
      stockStaleDays: 1,
      snoozeDefaultHours: 999,
      reminderCooldownHours: 0,
      maxEscalationLevel: 0,
    });
    expect(result.error).toBeNull();
    expect(result.settings).toEqual({
      warningWindowDays: 180,
      urgentWindowDays: 7,
      stockStaleDays: 7,
      snoozeDefaultHours: 168,
      reminderCooldownHours: 12,
      maxEscalationLevel: 0,
    });

    const capped = buildSettingsFromDraft({
      warningWindowDays: 30,
      urgentWindowDays: 7,
      stockStaleDays: 60,
      snoozeDefaultHours: 24,
      reminderCooldownHours: 12,
      maxEscalationLevel: 99,
    });
    expect(capped.settings?.maxEscalationLevel).toBe(10);
  });
});

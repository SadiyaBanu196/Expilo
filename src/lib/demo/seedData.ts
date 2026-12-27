import { runFollowThroughAgent } from "@/lib/agent/stateMachine";
import { normalizeMedicineName } from "@/lib/inventory/duplicates";
import { DEMO_MEDICINE_IMAGES } from "@/lib/media/packageCredits";
import { AppSettings, ExpiloState, MedicineItem } from "@/types/expilo";

export const DEFAULT_SETTINGS: AppSettings = {
  warningWindowDays: 30,
  urgentWindowDays: 7,
  stockStaleDays: 60,
  snoozeDefaultHours: 24,
  reminderCooldownHours: 12,
  maxEscalationLevel: 3,
};

function isoDaysFromNow(base: Date, days: number): string {
  const d = new Date(base.getTime() + days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

function isoHoursFromNow(base: Date, hours: number): string {
  return new Date(base.getTime() + hours * 3_600_000).toISOString();
}

export function createEmptyState(settings: AppSettings = DEFAULT_SETTINGS): ExpiloState {
  return {
    medicines: [],
    tasks: [],
    notifications: [],
    activity: [],
    agentRuns: [],
    settings: { ...settings },
    lastAgentRunAt: null,
  };
}

export function createDemoState(now: Date = new Date()): ExpiloState {
  const nowIso = now.toISOString();

  const medicines: MedicineItem[] = [
    {
      id: "demo_med_expired_disposal",
      name: "Azithromycin 250mg Pack",
      normalizedName: normalizeMedicineName("Azithromycin 250mg Pack"),
      expiryDate: isoDaysFromNow(now, -18),
      expiryPrecision: "day",
      rawExpiryText: isoDaysFromNow(now, -18),
      batchNumber: "AZM-204K",
      quantity: "1 partial blister",
      category: "Prescription",
      purpose: "Leftover household cabinet pack",
      dateVerificationStatus: "verified",
      medicineStatus: "expired",
      stockConfirmed: true,
      lastStockConfirmedAt: isoHoursFromNow(now, -48),
      source: "demo",
      ocrConfidence: 91,
      imagePreviewUrl: DEMO_MEDICINE_IMAGES.demo_med_expired_disposal,
      notes: "Confirmed still in top bathroom shelf.",
      createdAt: isoHoursFromNow(now, -720),
      updatedAt: nowIso,
    },
    {
      id: "demo_med_expiring_soon",
      name: "Epinephrine Auto-Injector 0.3mg",
      normalizedName: normalizeMedicineName("Epinephrine Auto-Injector 0.3mg"),
      expiryDate: isoDaysFromNow(now, 11),
      expiryPrecision: "day",
      rawExpiryText: isoDaysFromNow(now, 11),
      batchNumber: "EPI-8812",
      quantity: "2 pens",
      category: "Emergency",
      purpose: "Emergency severe allergy kit",
      dateVerificationStatus: "verified",
      medicineStatus: "expiring_soon",
      stockConfirmed: true,
      lastStockConfirmedAt: isoHoursFromNow(now, -72),
      source: "demo",
      ocrConfidence: 94,
      imagePreviewUrl: DEMO_MEDICINE_IMAGES.demo_med_expiring_soon,
      notes: "Kept in hallway emergency pouch.",
      createdAt: isoHoursFromNow(now, -1440),
      updatedAt: nowIso,
    },
    {
      id: "demo_med_stock_unconfirmed",
      name: "Loratadine 10mg Tablets",
      normalizedName: normalizeMedicineName("Loratadine 10mg Tablets"),
      expiryDate: isoDaysFromNow(now, 19),
      expiryPrecision: "day",
      rawExpiryText: isoDaysFromNow(now, 19),
      batchNumber: "LRT-519",
      quantity: "8 tablets",
      category: "Allergy",
      purpose: "Seasonal & travel allergy kit",
      dateVerificationStatus: "verified",
      medicineStatus: "stock_unconfirmed",
      stockConfirmed: false,
      lastStockConfirmedAt: isoHoursFromNow(now, -2160), // 90 days ago -> stale
      source: "demo",
      ocrConfidence: 88,
      imagePreviewUrl: DEMO_MEDICINE_IMAGES.demo_med_stock_unconfirmed,
      notes: "Last checked 3 months ago in travel bag.",
      createdAt: isoHoursFromNow(now, -2200),
      updatedAt: nowIso,
    },
    {
      id: "demo_med_needs_review",
      name: "Povidone-Iodine Antiseptic Solution",
      normalizedName: normalizeMedicineName("Povidone-Iodine Antiseptic Solution"),
      expiryDate: null,
      expiryPrecision: "unknown",
      rawExpiryText: "04/06/2026 (ambiguous DD/MM vs MM/DD)",
      batchNumber: "PVI-330",
      quantity: "1 bottle (100ml)",
      category: "First Aid",
      purpose: "First-aid wound cleaning kit",
      dateVerificationStatus: "needs_review",
      medicineStatus: "needs_review",
      stockConfirmed: true,
      lastStockConfirmedAt: isoHoursFromNow(now, -10),
      source: "demo",
      ocrConfidence: 62,
      imagePreviewUrl: DEMO_MEDICINE_IMAGES.demo_med_needs_review,
      notes: "OCR detected ambiguous numeric stamp; awaiting visual verification.",
      createdAt: isoHoursFromNow(now, -24),
      updatedAt: nowIso,
    },
    {
      id: "demo_med_verified_safe",
      name: "Ibuprofen 400mg Tablets",
      normalizedName: normalizeMedicineName("Ibuprofen 400mg Tablets"),
      expiryDate: isoDaysFromNow(now, 240),
      expiryPrecision: "month",
      rawExpiryText: `${isoDaysFromNow(now, 240).slice(5, 7)}/${isoDaysFromNow(now, 240).slice(0, 4)}`,
      batchNumber: "IBU-914A",
      quantity: "24 tablets",
      category: "Pain & Fever",
      purpose: "Occasional fever / headache cabinet stock",
      dateVerificationStatus: "verified",
      medicineStatus: "date_verified",
      stockConfirmed: true,
      lastStockConfirmedAt: isoHoursFromNow(now, -24),
      source: "demo",
      ocrConfidence: 95,
      imagePreviewUrl: DEMO_MEDICINE_IMAGES.demo_med_verified_safe,
      createdAt: isoHoursFromNow(now, -500),
      updatedAt: nowIso,
    },
    {
      id: "demo_med_snoozed_item",
      name: "Hydrocortisone 1% Cream",
      normalizedName: normalizeMedicineName("Hydrocortisone 1% Cream"),
      expiryDate: isoDaysFromNow(now, -5),
      expiryPrecision: "day",
      rawExpiryText: isoDaysFromNow(now, -5),
      batchNumber: "HYD-112",
      quantity: "1 tube",
      category: "First Aid",
      purpose: "Insect bite & rash cream",
      dateVerificationStatus: "verified",
      medicineStatus: "expired",
      stockConfirmed: true,
      lastStockConfirmedAt: isoHoursFromNow(now, -96),
      source: "demo",
      ocrConfidence: 89,
      imagePreviewUrl: DEMO_MEDICINE_IMAGES.demo_med_snoozed_item,
      createdAt: isoHoursFromNow(now, -1000),
      updatedAt: nowIso,
    },
  ];

  // Seed an initial state, run agent to generate tasks/notifications, then snooze Hydrocortisone task
  const baseState: ExpiloState = {
    medicines,
    tasks: [],
    notifications: [],
    activity: [
      {
        id: "demo_act_init",
        timestamp: isoHoursFromNow(now, -24),
        type: "demo_reset",
        title: "Demo environment initialized",
        description:
          "Loaded isolated sample household cabinet (separate from your private inventory).",
      },
    ],
    agentRuns: [],
    settings: { ...DEFAULT_SETTINGS },
    lastAgentRunAt: null,
  };

  const { nextState } = runFollowThroughAgent(baseState, now);

  // Put Hydrocortisone disposal task in snoozed state to showcase snooze follow-through
  const updatedTasks = nextState.tasks.map((task) => {
    if (task.medicineId === "demo_med_snoozed_item") {
      const wakeAt = isoHoursFromNow(now, 6);
      return {
        ...task,
        status: "snoozed" as const,
        snoozedUntil: wakeAt,
        snoozeCount: 1,
        reminderHistory: [
          ...task.reminderHistory,
          {
            timestamp: isoHoursFromNow(now, -2),
            message: `Snoozed for 8 hours. Scheduled follow-up at ${wakeAt.slice(11, 16)} UTC.`,
            channel: "in_app" as const,
          },
        ],
      };
    }
    return task;
  });

  // The seeded snooze was a deliberate acknowledgement, so its original
  // reminder should not linger as unread until the snooze wakes up.
  const snoozedTaskIds = new Set(
    updatedTasks.filter((task) => task.status === "snoozed").map((task) => task.id)
  );
  const updatedNotifications = nextState.notifications.map((n) =>
    n.taskId && snoozedTaskIds.has(n.taskId) && !n.dismissedAt
      ? { ...n, dismissedAt: nowIso }
      : n
  );

  return {
    ...nextState,
    tasks: updatedTasks,
    notifications: updatedNotifications,
  };
}

import { classifyMedicine, ExpiryClassification } from "@/lib/expiry/engine";
import {
  ActivityEvent,
  AgentDecision,
  AgentDetectedIssue,
  AgentRunRecord,
  AgentToolExecution,
  AppSettings,
  DateVerificationStatus,
  ExpiloState,
  ExpiryPrecision,
  FollowUpTask,
  InAppNotification,
  MedicineItem,
  TaskStatus,
  TaskType,
  UrgencyLevel,
} from "@/types/expilo";

function makeId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

function addHoursIso(base: Date, hours: number): string {
  return new Date(base.getTime() + hours * 3_600_000).toISOString();
}

function hoursBetween(later: Date, earlierIso: string): number {
  const earlier = new Date(earlierIso);
  return (later.getTime() - earlier.getTime()) / 3_600_000;
}

const URGENCY_ORDER: UrgencyLevel[] = ["low", "medium", "high", "critical"];

function escalateUrgency(current: UrgencyLevel): UrgencyLevel {
  const idx = URGENCY_ORDER.indexOf(current);
  if (idx < 0 || idx >= URGENCY_ORDER.length - 1) return "critical";
  return URGENCY_ORDER[idx + 1];
}

function findActiveTaskForMedicine(
  tasks: FollowUpTask[],
  medicineId: string,
  types: TaskType[]
): FollowUpTask | undefined {
  return tasks.find(
    (t) =>
      t.medicineId === medicineId &&
      types.includes(t.type) &&
      t.status !== "completed" &&
      t.status !== "dismissed"
  );
}

/**
 * An explicitly dismissed task should not be recreated on the next agent cycle
 * while the underlying medicine record is unchanged. Editing/confirming/removing
 * the medicine bumps medicine.updatedAt and allows the rule to evaluate again.
 */
function isSuppressedByDismissal(
  tasks: FollowUpTask[],
  med: MedicineItem,
  type: TaskType
): boolean {
  const medUpdatedAt = new Date(med.updatedAt).getTime();
  if (Number.isNaN(medUpdatedAt)) return false;
  return tasks.some((t) => {
    if (t.medicineId !== med.id || t.type !== type || t.status !== "dismissed") return false;
    const dismissedAt = t.resolutionDetails?.resolvedAt ?? t.updatedAt;
    const dismissedTime = new Date(dismissedAt).getTime();
    return !Number.isNaN(dismissedTime) && dismissedTime >= medUpdatedAt;
  });
}

function expiryAlertBucket(
  daysUntilExpiry: number,
  urgentWindowDays: number
): "0d" | "7d" | "30d" {
  if (daysUntilExpiry === 0) return "0d";
  if (daysUntilExpiry <= urgentWindowDays) return "7d";
  return "30d";
}

function pushNotificationIfNotDuplicate(
  notifications: InAppNotification[],
  candidate: Omit<InAppNotification, "id" | "createdAt">,
  nowIso: string,
  cooldownHours: number,
  now: Date
): boolean {
  const recentSame = notifications.find((n) => {
    // Dismissing an alert acknowledges it; it should still respect the cooldown
    // instead of being recreated on the very next agent cycle.
    if (n.dedupeKey !== candidate.dedupeKey) return false;
    return hoursBetween(now, n.createdAt) < cooldownHours;
  });

  if (recentSame) return false;

  notifications.unshift({
    ...candidate,
    id: makeId("notif"),
    createdAt: nowIso,
    readAt: null,
    dismissedAt: null,
  });
  return true;
}

function addActivity(
  activity: ActivityEvent[],
  event: Omit<ActivityEvent, "id" | "timestamp">,
  nowIso: string
): void {
  activity.unshift({
    ...event,
    id: makeId("act"),
    timestamp: nowIso,
  });
}

/**
 * Once a follow-up task is resolved (or acknowledged by snoozing), any reminders
 * pointing at it are no longer actionable. Dismissing them prevents stale
 * "Open Task" notifications from piling up in the notification tray.
 */
function dismissNotificationsForTaskIds(
  notifications: InAppNotification[],
  taskIds: Set<string>,
  nowIso: string
): InAppNotification[] {
  if (taskIds.size === 0) return notifications;
  return notifications.map((n) =>
    n.taskId && taskIds.has(n.taskId) && !n.dismissedAt
      ? { ...n, dismissedAt: nowIso }
      : n
  );
}

export interface AgentRunResult {
  nextState: ExpiloState;
  runRecord: AgentRunRecord;
}

/**
 * Deterministic 6-Step Proactive Follow-Through Agent:
 * Step 1: Observe
 * Step 2: Analyze
 * Step 3: Decide
 * Step 4: Act
 * Step 5: Follow Through
 * Step 6: Explain
 */
export function runFollowThroughAgent(
  prevState: ExpiloState,
  now: Date = new Date()
): AgentRunResult {
  const nowIso = now.toISOString();
  const settings: AppSettings = prevState.settings;

  const medicines: MedicineItem[] = prevState.medicines.map((m) => ({ ...m }));
  const tasks: FollowUpTask[] = prevState.tasks.map((t) => ({
    ...t,
    reminderHistory: [...t.reminderHistory],
  }));
  const notifications: InAppNotification[] = prevState.notifications.map((n) => ({ ...n }));
  const activity: ActivityEvent[] = prevState.activity.map((a) => ({ ...a }));

  // Heal stale task reminders persisted from earlier states: a reminder for a
  // completed, dismissed, or snoozed task must not stay visible as unread.
  const taskStatusById = new Map(tasks.map((t) => [t.id, t.status]));
  for (const n of notifications) {
    if (!n.taskId || n.dismissedAt) continue;
    const linkedStatus = taskStatusById.get(n.taskId);
    if (
      linkedStatus === "completed" ||
      linkedStatus === "dismissed" ||
      linkedStatus === "snoozed"
    ) {
      n.dismissedAt = nowIso;
    }
  }

  const classifications = new Map<string, ExpiryClassification>();
  for (const med of medicines) {
    classifications.set(med.id, classifyMedicine(med, settings, now));
  }

  // =========================================================================
  // STEP 1 — OBSERVE
  // =========================================================================
  const activeMedicines = medicines.filter((m) => m.medicineStatus !== "removed" && !m.archived);
  const observeSummary = {
    totalMedicines: medicines.length,
    activeMedicines: activeMedicines.length,
    expiredCount: activeMedicines.filter((m) => classifications.get(m.id)?.status === "expired")
      .length,
    expiringSoonCount: activeMedicines.filter(
      (m) => classifications.get(m.id)?.status === "expiring_soon"
    ).length,
    needsReviewCount: activeMedicines.filter(
      (m) => classifications.get(m.id)?.status === "needs_review"
    ).length,
    stockUnconfirmedCount: activeMedicines.filter(
      (m) => classifications.get(m.id)?.status === "stock_unconfirmed"
    ).length,
    pendingTasksCount: tasks.filter(
      (t) => t.status === "pending" || t.status === "awaiting_confirmation"
    ).length,
    snoozedTasksCount: tasks.filter((t) => t.status === "snoozed").length,
  };

  // =========================================================================
  // STEP 2 — ANALYZE & STEP 3 — DECIDE & STEP 4 — ACT
  // =========================================================================
  const analyzeIssues: AgentDetectedIssue[] = [];
  const decisions: AgentDecision[] = [];
  const actionsExecuted: AgentToolExecution[] = [];

  // 2a. Sync computed medicine statuses deterministically
  for (const med of medicines) {
    const cls = classifications.get(med.id)!;
    if (med.medicineStatus !== cls.status) {
      const oldStatus = med.medicineStatus;
      med.medicineStatus = cls.status;
      med.updatedAt = nowIso;

      actionsExecuted.push({
        tool: "update_inventory_status",
        targetId: med.id,
        summary: `Updated "${med.name}" status from ${oldStatus} to ${cls.status}.`,
        applied: true,
      });

      if (cls.status === "expired" || cls.status === "expiring_soon") {
        addActivity(
          activity,
          {
            type: "expiry_detected",
            title:
              cls.status === "expired"
                ? `Expired medicine detected: ${med.name}`
                : `Upcoming expiry detected: ${med.name}`,
            description: cls.explanation,
            medicineId: med.id,
          },
          nowIso
        );
      }
    }
  }

  // 2b. Evaluate each active medicine against deterministic safety rules
  for (const med of activeMedicines) {
    const cls = classifications.get(med.id)!;

    // Rule R1: Unverified or ambiguous date -> request date confirmation
    if (cls.flags.isDateUnverified) {
      analyzeIssues.push({
        medicineId: med.id,
        medicineName: med.name,
        issueType: "unverified_date",
        summary: cls.explanation,
        urgency: "high",
      });

      const existing = findActiveTaskForMedicine(tasks, med.id, ["confirm_date"]);
      if (!existing && !isSuppressedByDismissal(tasks, med, "confirm_date")) {
        const newTask: FollowUpTask = {
          id: makeId("task"),
          medicineId: med.id,
          medicineName: med.name,
          type: "confirm_date",
          title: `Confirm expiry date for ${med.name}`,
          reason:
            "Expiry date was flagged as unverified or ambiguous. EXPILO never assumes an unverified medicine is safe.",
          urgency: "high",
          status: "awaiting_confirmation",
          createdAt: nowIso,
          dueAt: addHoursIso(now, 24),
          snoozedUntil: null,
          snoozeCount: 0,
          escalationLevel: 0,
          reminderHistory: [
            {
              timestamp: nowIso,
              message: "Requested user confirmation of printed expiry date.",
              channel: "in_app",
            },
          ],
          updatedAt: nowIso,
        };
        tasks.unshift(newTask);

        decisions.push({
          ruleId: "R1_UNVERIFIED_DATE",
          medicineId: med.id,
          medicineName: med.name,
          taskId: newTask.id,
          actionType: "request_date_confirmation",
          rationale: "Unknown or ambiguous expiry date requires explicit human verification.",
          neededFromUser: `Inspect "${med.name}" packaging and confirm its printed expiry date.`,
        });

        actionsExecuted.push({
          tool: "create_follow_up_task",
          targetId: newTask.id,
          summary: `Created date confirmation task for "${med.name}".`,
          applied: true,
        });

        const sent = pushNotificationIfNotDuplicate(
          notifications,
          {
            taskId: newTask.id,
            medicineId: med.id,
            kind: "pending_task",
            title: `Verify expiry date: ${med.name}`,
            message:
              "Expiry date is unverified or ambiguous. Confirm the date on the package before relying on it.",
            urgency: "high",
            dedupeKey: `confirm_date:${med.id}`,
          },
          nowIso,
          settings.reminderCooldownHours,
          now
        );

        if (sent) {
          actionsExecuted.push({
            tool: "schedule_reminder",
            targetId: med.id,
            summary: `Queued date verification reminder for "${med.name}".`,
            applied: true,
          });
        }

        addActivity(
          activity,
          {
            type: "task_created",
            title: `Date confirmation task created for ${med.name}`,
            description: newTask.reason,
            medicineId: med.id,
            taskId: newTask.id,
          },
          nowIso
        );
      }
      continue;
    }

    // Rule R2 & R3: Expired medicines
    if (cls.flags.isExpired) {
      if (cls.flags.isStockUnconfirmed) {
        // Must confirm physical presence BEFORE creating a disposal review task
        analyzeIssues.push({
          medicineId: med.id,
          medicineName: med.name,
          issueType: "expired_unconfirmed_stock",
          summary: `${med.name} passed its expiry date (${cls.countdownLabel}) and cabinet presence is unconfirmed.`,
          urgency: "high",
        });

        const existingStockTask = findActiveTaskForMedicine(tasks, med.id, ["confirm_stock"]);
        if (!existingStockTask && !isSuppressedByDismissal(tasks, med, "confirm_stock")) {
          const newTask: FollowUpTask = {
            id: makeId("task"),
            medicineId: med.id,
            medicineName: med.name,
            type: "confirm_stock",
            title: `Confirm if expired ${med.name} is still present`,
            reason: `Printed expiry (${med.expiryDate}) passed. Confirm whether the package is still in your cabinet before creating a disposal task.`,
            urgency: "high",
            status: "awaiting_confirmation",
            createdAt: nowIso,
            dueAt: addHoursIso(now, 12),
            snoozedUntil: null,
            snoozeCount: 0,
            escalationLevel: 0,
            reminderHistory: [
              {
                timestamp: nowIso,
                message: "Requested physical presence check for expired medicine.",
                channel: "in_app",
              },
            ],
            updatedAt: nowIso,
          };
          tasks.unshift(newTask);

          decisions.push({
            ruleId: "R2_EXPIRED_CONFIRM_PRESENCE",
            medicineId: med.id,
            medicineName: med.name,
            taskId: newTask.id,
            actionType: "request_stock_confirmation",
            rationale:
              "Confirm whether expired medicine is still physically present before creating disposal review task.",
            neededFromUser: `Confirm if "${med.name}" is still in your cabinet or mark it removed/consumed.`,
          });

          actionsExecuted.push({
            tool: "create_follow_up_task",
            targetId: newTask.id,
            summary: `Created stock presence confirmation task for expired "${med.name}".`,
            applied: true,
          });

          pushNotificationIfNotDuplicate(
            notifications,
            {
              taskId: newTask.id,
              medicineId: med.id,
              kind: "stock_confirmation",
              title: `Check cabinet: ${med.name} expired`,
              message: `${med.name} is past expiry. Is it still in your cabinet? Confirm presence or mark removed.`,
              urgency: "high",
              dedupeKey: `expired_stock_check:${med.id}`,
            },
            nowIso,
            settings.reminderCooldownHours,
            now
          );

          addActivity(
            activity,
            {
              type: "stock_confirmation_requested",
              title: `Stock check requested for expired ${med.name}`,
              description: newTask.reason,
              medicineId: med.id,
              taskId: newTask.id,
            },
            nowIso
          );
        }
      } else {
        // Confirmed still present & expired -> create disposal review task
        analyzeIssues.push({
          medicineId: med.id,
          medicineName: med.name,
          issueType: "expired_confirmed_present",
          summary: `${med.name} is expired (${cls.countdownLabel}) and confirmed still present in cabinet.`,
          urgency: "critical",
        });

        const existingDisposal = findActiveTaskForMedicine(tasks, med.id, ["disposal_review"]);
        if (!existingDisposal && !isSuppressedByDismissal(tasks, med, "disposal_review")) {
          const newTask: FollowUpTask = {
            id: makeId("task"),
            medicineId: med.id,
            medicineName: med.name,
            type: "disposal_review",
            title: `Dispose of expired ${med.name}`,
            reason: `${med.name} expired (${cls.countdownLabel}) and is confirmed present. Consult local pharmacy take-back or approved disposal guidance and confirm once disposed.`,
            urgency: "critical",
            status: "pending",
            createdAt: nowIso,
            dueAt: addHoursIso(now, 24),
            snoozedUntil: null,
            snoozeCount: 0,
            escalationLevel: 0,
            reminderHistory: [
              {
                timestamp: nowIso,
                message: "Disposal review task created after confirming expired medicine is present.",
                channel: "in_app",
              },
            ],
            updatedAt: nowIso,
          };
          tasks.unshift(newTask);

          decisions.push({
            ruleId: "R3_EXPIRED_CONFIRMED_DISPOSAL",
            medicineId: med.id,
            medicineName: med.name,
            taskId: newTask.id,
            actionType: "create_disposal_review",
            rationale:
              "Confirmed present and expired — requires safe disposal review using local pharmacy or approved guidance.",
            neededFromUser: `Set aside "${med.name}" safely, check local pharmacy disposal guidance, and confirm once completed.`,
          });

          actionsExecuted.push({
            tool: "create_follow_up_task",
            targetId: newTask.id,
            summary: `Created disposal review task for "${med.name}".`,
            applied: true,
          });

          pushNotificationIfNotDuplicate(
            notifications,
            {
              taskId: newTask.id,
              medicineId: med.id,
              kind: "expired_review",
              title: `Disposal review needed: ${med.name}`,
              message: `${med.name} is expired and confirmed present. Follow local pharmacy/approved disposal guidance.`,
              urgency: "critical",
              dedupeKey: `disposal_review:${med.id}`,
            },
            nowIso,
            settings.reminderCooldownHours,
            now
          );

          addActivity(
            activity,
            {
              type: "task_created",
              title: `Disposal review task created for ${med.name}`,
              description: newTask.reason,
              medicineId: med.id,
              taskId: newTask.id,
            },
            nowIso
          );
        }
      }
      continue;
    }

    // Rule R4 & R5: Near expiry or unconfirmed stock
    if (cls.flags.isExpiringSoon && cls.flags.isStockUnconfirmed) {
      analyzeIssues.push({
        medicineId: med.id,
        medicineName: med.name,
        issueType: "expiring_soon_unconfirmed_stock",
        summary: `${med.name} expires in ${cls.daysUntilExpiry} day(s) and cabinet stock presence is unconfirmed.`,
        urgency: cls.urgency,
      });

      const existingStock = findActiveTaskForMedicine(tasks, med.id, ["confirm_stock"]);
      if (!existingStock && !isSuppressedByDismissal(tasks, med, "confirm_stock")) {
        const newTask: FollowUpTask = {
          id: makeId("task"),
          medicineId: med.id,
          medicineName: med.name,
          type: "confirm_stock",
          title: `Confirm stock for soon-to-expire ${med.name}`,
          reason: `Expires in ${cls.daysUntilExpiry} day(s). Confirm if this medicine is still in your cabinet so EXPILO can follow through accurately.`,
          urgency: cls.urgency,
          status: "awaiting_confirmation",
          createdAt: nowIso,
          dueAt: addHoursIso(now, 24),
          snoozedUntil: null,
          snoozeCount: 0,
          escalationLevel: 0,
          reminderHistory: [
            {
              timestamp: nowIso,
              message: "Requested stock confirmation ahead of upcoming expiry.",
              channel: "in_app",
            },
          ],
          updatedAt: nowIso,
        };
        tasks.unshift(newTask);

        decisions.push({
          ruleId: "R4_NEAR_EXPIRY_STOCK_CHECK",
          medicineId: med.id,
          medicineName: med.name,
          taskId: newTask.id,
          actionType: "request_stock_confirmation",
          rationale:
            "Near expiry without recent stock confirmation — verify physical presence before scheduling expiry follow-up.",
          neededFromUser: `Confirm whether "${med.name}" is still present or mark it consumed/removed.`,
        });

        actionsExecuted.push({
          tool: "create_follow_up_task",
          targetId: newTask.id,
          summary: `Created stock confirmation task for "${med.name}" (${cls.daysUntilExpiry}d left).`,
          applied: true,
        });

        pushNotificationIfNotDuplicate(
          notifications,
          {
            taskId: newTask.id,
            medicineId: med.id,
            kind: "stock_confirmation",
            title: `Confirm stock: ${med.name} (${cls.daysUntilExpiry}d left)`,
            message: `${med.name} expires in ${cls.daysUntilExpiry} day(s). Confirm whether you still have it on hand.`,
            urgency: cls.urgency,
            dedupeKey: `near_expiry_stock:${med.id}`,
          },
          nowIso,
          settings.reminderCooldownHours,
          now
        );

        addActivity(
          activity,
          {
            type: "stock_confirmation_requested",
            title: `Stock confirmation requested for ${med.name}`,
            description: newTask.reason,
            medicineId: med.id,
            taskId: newTask.id,
          },
          nowIso
        );
      }
      continue;
    }

    // Rule R5: Expiring soon & stock confirmed -> threshold notification (30d, 7d, 0d)
    if (cls.flags.isExpiringSoon && !cls.flags.isStockUnconfirmed && cls.daysUntilExpiry !== null) {
      const bucket = expiryAlertBucket(cls.daysUntilExpiry, settings.urgentWindowDays);

      analyzeIssues.push({
        medicineId: med.id,
        medicineName: med.name,
        issueType: "expiring_soon_confirmed",
        summary: `${med.name} expires in ${cls.daysUntilExpiry} day(s) (${bucket} alert window).`,
        urgency: cls.urgency,
      });

      const sent = pushNotificationIfNotDuplicate(
        notifications,
        {
          medicineId: med.id,
          kind: "upcoming_expiry",
          title:
            cls.daysUntilExpiry === 0
              ? `Expires today: ${med.name}`
              : `Expiring in ${cls.daysUntilExpiry} day(s): ${med.name}`,
          message: `${med.name} is approaching its printed expiry (${med.expiryDate}). Check packaging instructions and storage condition.`,
          urgency: cls.urgency,
          dedupeKey: `upcoming_expiry:${med.id}:${bucket}`,
        },
        nowIso,
        settings.reminderCooldownHours * 2,
        now
      );

      if (sent) {
        decisions.push({
          ruleId: "R5_NEAR_EXPIRY_ALERT",
          medicineId: med.id,
          medicineName: med.name,
          actionType: "send_expiry_alert",
          rationale: `Entered ${bucket} expiry warning threshold with confirmed stock.`,
          neededFromUser: `Plan replacement if "${med.name}" is an emergency item, or review before expiry.`,
        });
        actionsExecuted.push({
          tool: "schedule_reminder",
          targetId: med.id,
          summary: `Issued ${bucket} upcoming expiry alert for "${med.name}".`,
          applied: true,
        });
        addActivity(
          activity,
          {
            type: "reminder_sent",
            title: `${bucket} expiry alert sent for ${med.name}`,
            description: `${med.name} has ${cls.daysUntilExpiry} day(s) remaining until printed expiry.`,
            medicineId: med.id,
          },
          nowIso
        );
      }
      continue;
    }

    // Rule R5b: Stale stock confirmation outside warning window -> gentle stock check task
    if (cls.flags.isStockUnconfirmed) {
      analyzeIssues.push({
        medicineId: med.id,
        medicineName: med.name,
        issueType: "stale_stock_confirmation",
        summary: `${med.name} has not had physical cabinet stock confirmed recently.`,
        urgency: "low",
      });

      const existingStock = findActiveTaskForMedicine(tasks, med.id, ["confirm_stock"]);
      if (!existingStock && !isSuppressedByDismissal(tasks, med, "confirm_stock")) {
        const newTask: FollowUpTask = {
          id: makeId("task"),
          medicineId: med.id,
          medicineName: med.name,
          type: "confirm_stock",
          title: `Verify ${med.name} is still in cabinet`,
          reason:
            "Cabinet stock presence has not been confirmed recently. Quick confirmation keeps your emergency inventory reliable.",
          urgency: "low",
          status: "awaiting_confirmation",
          createdAt: nowIso,
          dueAt: addHoursIso(now, 72),
          snoozedUntil: null,
          snoozeCount: 0,
          escalationLevel: 0,
          reminderHistory: [
            {
              timestamp: nowIso,
              message: "Created periodic stock verification task.",
              channel: "in_app",
            },
          ],
          updatedAt: nowIso,
        };
        tasks.unshift(newTask);

        decisions.push({
          ruleId: "R4B_STALE_STOCK_CHECK",
          medicineId: med.id,
          medicineName: med.name,
          taskId: newTask.id,
          actionType: "request_stock_confirmation",
          rationale: "Stock confirmation missing or older than configured threshold.",
          neededFromUser: `Confirm if "${med.name}" is still stored in your cabinet.`,
        });

        actionsExecuted.push({
          tool: "create_follow_up_task",
          targetId: newTask.id,
          summary: `Created stock check task for "${med.name}".`,
          applied: true,
        });
      }
    }
  }

  // =========================================================================
  // STEP 5 — FOLLOW THROUGH ON PENDING & SNOOZED TASKS
  // =========================================================================
  let wokenFromSnoozeCount = 0;
  let escalatedCount = 0;

  for (const task of tasks) {
    if (task.status === "completed" || task.status === "dismissed") continue;

    // Rule R6: Wake snoozed tasks once snoozedUntil <= now
    if (task.status === "snoozed" && task.snoozedUntil) {
      const wakeTime = new Date(task.snoozedUntil);
      if (wakeTime.getTime() <= now.getTime()) {
        const previousStatus = task.type === "confirm_date" || task.type === "confirm_stock"
          ? "awaiting_confirmation"
          : "pending";
        task.status = previousStatus;
        task.snoozedUntil = null;
        task.dueAt = nowIso;
        task.updatedAt = nowIso;
        task.reminderHistory.push({
          timestamp: nowIso,
          message: `Snooze period ended (snooze #${task.snoozeCount}). Resumed for follow-through.`,
          channel: "in_app",
        });

        wokenFromSnoozeCount++;

        analyzeIssues.push({
          medicineId: task.medicineId,
          medicineName: task.medicineName,
          issueType: "snoozed_task_due",
          summary: `Snoozed task "${task.title}" is now due for follow-up.`,
          urgency: task.urgency,
        });

        decisions.push({
          ruleId: "R6_SNOOZED_FOLLOW_THROUGH",
          medicineId: task.medicineId,
          medicineName: task.medicineName,
          taskId: task.id,
          actionType: "wake_snoozed_task",
          rationale: "Snooze window elapsed; task returned to active follow-up queue.",
          neededFromUser: `Complete or reschedule "${task.title}".`,
        });

        actionsExecuted.push({
          tool: "wake_snoozed_task",
          targetId: task.id,
          summary: `Re-activated snoozed task "${task.title}".`,
          applied: true,
        });

        pushNotificationIfNotDuplicate(
          notifications,
          {
            taskId: task.id,
            medicineId: task.medicineId,
            kind: "snoozed_reminder",
            title: `Follow-up due: ${task.title}`,
            message: `Snoozed reminder returned (${task.snoozeCount} snooze(s) so far). Please confirm or resolve.`,
            urgency: task.urgency,
            dedupeKey: `snooze_wake:${task.id}:${task.snoozeCount}`,
          },
          nowIso,
          1,
          now
        );

        addActivity(
          activity,
          {
            type: "reminder_sent",
            title: `Snoozed task resumed: ${task.title}`,
            description: `Snooze period elapsed; agent followed up on ${task.medicineName}.`,
            medicineId: task.medicineId,
            taskId: task.id,
          },
          nowIso
        );
        continue;
      }
    }

    // Rule R7: Escalate repeatedly unresolved overdue tasks within reasonable bounds
    if (task.status === "pending" || task.status === "awaiting_confirmation") {
      const overdueHours = hoursBetween(now, task.dueAt);
      const lastReminder = task.reminderHistory[task.reminderHistory.length - 1];
      const hoursSinceLastReminder = lastReminder
        ? hoursBetween(now, lastReminder.timestamp)
        : overdueHours;

      if (
        overdueHours >= settings.reminderCooldownHours &&
        hoursSinceLastReminder >= settings.reminderCooldownHours &&
        task.escalationLevel < settings.maxEscalationLevel
      ) {
        task.escalationLevel += 1;
        task.urgency = escalateUrgency(task.urgency);
        task.updatedAt = nowIso;
        task.reminderHistory.push({
          timestamp: nowIso,
          message: `Overdue follow-up reminder #${task.escalationLevel} (priority adjusted to ${task.urgency}).`,
          channel: "in_app",
        });

        escalatedCount++;

        analyzeIssues.push({
          medicineId: task.medicineId,
          medicineName: task.medicineName,
          issueType: "overdue_unresolved_task",
          summary: `Task "${task.title}" remains unresolved past due date (${Math.round(overdueHours)}h overdue).`,
          urgency: task.urgency,
        });

        decisions.push({
          ruleId: "R7_REPEATED_UNRESOLVED_ESCALATION",
          medicineId: task.medicineId,
          medicineName: task.medicineName,
          taskId: task.id,
          actionType: "escalate_pending_task",
          rationale: `Task overdue by ${Math.round(overdueHours)}h with no confirmation; escalated within cap (${task.escalationLevel}/${settings.maxEscalationLevel}).`,
          neededFromUser: `Resolve "${task.title}" or snooze if you cannot check right now.`,
        });

        actionsExecuted.push({
          tool: "escalate_task",
          targetId: task.id,
          summary: `Escalated "${task.title}" to ${task.urgency} (level ${task.escalationLevel}).`,
          applied: true,
        });

        pushNotificationIfNotDuplicate(
          notifications,
          {
            taskId: task.id,
            medicineId: task.medicineId,
            kind: "pending_task",
            title: `Reminder: ${task.title}`,
            message: `Still unresolved. Please confirm or update status so your cabinet stays safe.`,
            urgency: task.urgency,
            dedupeKey: `escalate:${task.id}:${task.escalationLevel}`,
          },
          nowIso,
          settings.reminderCooldownHours,
          now
        );

        addActivity(
          activity,
          {
            type: "reminder_sent",
            title: `Follow-up reminder sent: ${task.title}`,
            description: `Priority raised to ${task.urgency} after remaining unresolved past due date.`,
            medicineId: task.medicineId,
            taskId: task.id,
          },
          nowIso
        );
      }
    }
  }

  // =========================================================================
  // STEP 6 — EXPLAIN
  // =========================================================================
  const unresolvedTasks = tasks.filter(
    (t) => t.status !== "completed" && t.status !== "dismissed"
  );
  const awaitingTasks = unresolvedTasks.filter((t) => t.status === "awaiting_confirmation");
  const snoozedTasks = unresolvedTasks.filter((t) => t.status === "snoozed");

  const detectedSummary =
    analyzeIssues.length === 0
      ? `Scanned ${observeSummary.activeMedicines} active medicine(s): no new expiry, verification, or follow-through gaps detected.`
      : `Detected ${analyzeIssues.length} item(s) requiring attention: ${observeSummary.expiredCount} expired, ${observeSummary.expiringSoonCount} expiring soon, ${observeSummary.needsReviewCount} unverified, ${observeSummary.stockUnconfirmedCount} unconfirmed stock.`;

  const selectedActionSummary =
    decisions.length === 0
      ? "No new tasks or escalations required on this cycle."
      : decisions.map((d) => `${d.ruleId}: ${d.rationale}`).slice(0, 3).join(" ");

  const executedSummary =
    actionsExecuted.length === 0
      ? "Verified current inventory and task states with no mutations needed."
      : `Executed ${actionsExecuted.length} tool action(s) (${actionsExecuted.map((a) => a.tool).filter((v, i, arr) => arr.indexOf(v) === i).join(", ")}).`;

  const needsFromUserSummary =
    unresolvedTasks.length === 0
      ? "Nothing pending from you right now."
      : `${unresolvedTasks.length} task(s) require your confirmation or action (next: "${unresolvedTasks[0].title}").`;

  const remainsUnresolvedSummary =
    unresolvedTasks.length === 0
      ? "0 unresolved tasks."
      : `${unresolvedTasks.length} unresolved (${awaitingTasks.length} awaiting confirmation, ${snoozedTasks.length} snoozed, ${unresolvedTasks.length - awaitingTasks.length - snoozedTasks.length} pending).`;

  const runRecord: AgentRunRecord = {
    id: makeId("run"),
    timestamp: nowIso,
    observeSummary,
    analyzeIssues,
    decisions,
    actionsExecuted,
    followThroughState: {
      unresolvedTaskCount: unresolvedTasks.length,
      awaitingConfirmationCount: awaitingTasks.length,
      snoozedCount: snoozedTasks.length,
      wokenFromSnoozeCount,
      escalatedCount,
    },
    explain: {
      detected: detectedSummary,
      selectedAction: selectedActionSummary,
      executed: executedSummary,
      needsFromUser: needsFromUserSummary,
      remainsUnresolved: remainsUnresolvedSummary,
    },
  };

  if (actionsExecuted.length > 0 || prevState.agentRuns.length === 0) {
    addActivity(
      activity,
      {
        type: "agent_cycle_run",
        title: "Follow-through agent cycle completed",
        description: `${detectedSummary} ${executedSummary}`,
      },
      nowIso
    );
  }

  const nextState: ExpiloState = {
    ...prevState,
    medicines,
    tasks,
    notifications: notifications.slice(0, 100),
    activity: activity.slice(0, 200),
    agentRuns: [runRecord, ...prevState.agentRuns].slice(0, 30),
    lastAgentRunAt: nowIso,
  };

  return { nextState, runRecord };
}

/**
 * Lightweight check used by the background timer to decide whether an agent
 * cycle could change state. Covers snooze wake-ups, overdue escalations,
 * time-based classification changes (e.g. crossing into the warning window),
 * and cooldown-elapsed expiry re-alerts.
 */
export function hasScheduledFollowThroughWork(
  state: ExpiloState,
  now: Date = new Date()
): boolean {
  const settings = state.settings;

  for (const task of state.tasks) {
    if (task.status === "snoozed" && task.snoozedUntil) {
      if (new Date(task.snoozedUntil).getTime() <= now.getTime()) return true;
      continue;
    }
    if (task.status === "pending" || task.status === "awaiting_confirmation") {
      const overdueHours = hoursBetween(now, task.dueAt);
      if (
        overdueHours >= settings.reminderCooldownHours &&
        task.escalationLevel < settings.maxEscalationLevel
      ) {
        const lastReminder = task.reminderHistory[task.reminderHistory.length - 1];
        const hoursSinceLastReminder = lastReminder
          ? hoursBetween(now, lastReminder.timestamp)
          : overdueHours;
        if (hoursSinceLastReminder >= settings.reminderCooldownHours) return true;
      }
    }
  }

  for (const med of state.medicines) {
    if (med.medicineStatus === "removed" || med.archived) continue;
    const cls = classifyMedicine(med, settings, now);
    if (cls.status !== med.medicineStatus) return true;

    if (cls.status === "expiring_soon" && cls.daysUntilExpiry !== null) {
      const bucket = expiryAlertBucket(cls.daysUntilExpiry, settings.urgentWindowDays);
      const dedupeKey = `upcoming_expiry:${med.id}:${bucket}`;
      const latestAlert = state.notifications.find((n) => n.dedupeKey === dedupeKey);
      if (
        !latestAlert ||
        hoursBetween(now, latestAlert.createdAt) >= settings.reminderCooldownHours * 2
      ) {
        return true;
      }
    }
  }

  return false;
}

// ============================================================================
// EXPLICIT USER RESOLUTION TOOLS (Never inferred automatically!)
// ============================================================================

export function confirmStockPresent(
  state: ExpiloState,
  medicineId: string,
  taskId?: string,
  now: Date = new Date()
): ExpiloState {
  const nowIso = now.toISOString();
  const medicines = state.medicines.map((m) => {
    if (m.id !== medicineId) return m;
    const updated: MedicineItem = {
      ...m,
      stockConfirmed: true,
      lastStockConfirmedAt: nowIso,
      updatedAt: nowIso,
    };
    updated.medicineStatus = classifyMedicine(updated, state.settings, now).status;
    return updated;
  });

  const targetMed = medicines.find((m) => m.id === medicineId);

  const resolvedTaskIds = new Set<string>();
  const tasks = state.tasks.map((t) => {
    const matches = taskId ? t.id === taskId : t.medicineId === medicineId && t.type === "confirm_stock";
    if (!matches || t.status === "completed" || t.status === "dismissed") return t;
    resolvedTaskIds.add(t.id);
    return {
      ...t,
      status: "completed" as TaskStatus,
      updatedAt: nowIso,
      resolutionDetails: {
        resolvedAt: nowIso,
        action: "Confirmed medicine is still physically present in cabinet",
      },
    };
  });

  const notifications = dismissNotificationsForTaskIds(
    state.notifications,
    resolvedTaskIds,
    nowIso
  );

  const activity = [...state.activity];
  addActivity(
    activity,
    {
      type: "user_corrected_data",
      title: `Stock confirmed present: ${targetMed?.name ?? medicineId}`,
      description:
        "User explicitly confirmed this medicine is still in the cabinet. Re-evaluating follow-up rules.",
      medicineId,
      taskId,
    },
    nowIso
  );

  // Run follow-through agent immediately so if expired & confirmed present, disposal review task is created!
  const intermediate: ExpiloState = {
    ...state,
    medicines,
    tasks,
    notifications,
    activity,
  };

  return runFollowThroughAgent(intermediate, now).nextState;
}

export function confirmMedicineDate(
  state: ExpiloState,
  params: {
    medicineId: string;
    expiryDate: string;
    precision: ExpiryPrecision;
    batchNumber?: string;
    taskId?: string;
  },
  now: Date = new Date()
): ExpiloState {
  const nowIso = now.toISOString();
  const medicines = state.medicines.map((m) => {
    if (m.id !== params.medicineId) return m;
    const updated: MedicineItem = {
      ...m,
      expiryDate: params.expiryDate,
      expiryPrecision: params.precision,
      rawExpiryText: params.expiryDate,
      batchNumber: params.batchNumber !== undefined ? params.batchNumber : m.batchNumber,
      dateVerificationStatus: "verified" as DateVerificationStatus,
      stockConfirmed: true,
      lastStockConfirmedAt: m.lastStockConfirmedAt ?? nowIso,
      updatedAt: nowIso,
    };
    updated.medicineStatus = classifyMedicine(updated, state.settings, now).status;
    return updated;
  });

  const targetMed = medicines.find((m) => m.id === params.medicineId);

  const resolvedTaskIds = new Set<string>();
  const tasks = state.tasks.map((t) => {
    const matches = params.taskId
      ? t.id === params.taskId
      : t.medicineId === params.medicineId && t.type === "confirm_date";
    if (!matches || t.status === "completed" || t.status === "dismissed") return t;
    resolvedTaskIds.add(t.id);
    return {
      ...t,
      status: "completed" as TaskStatus,
      updatedAt: nowIso,
      resolutionDetails: {
        resolvedAt: nowIso,
        action: `Confirmed expiry date as ${params.expiryDate} (${params.precision})`,
      },
    };
  });

  const notifications = dismissNotificationsForTaskIds(
    state.notifications,
    resolvedTaskIds,
    nowIso
  );

  const activity = [...state.activity];
  addActivity(
    activity,
    {
      type: "user_corrected_data",
      title: `Expiry date verified: ${targetMed?.name ?? params.medicineId}`,
      description: `User confirmed printed expiry date as ${params.expiryDate}.`,
      medicineId: params.medicineId,
      taskId: params.taskId,
    },
    nowIso
  );

  return runFollowThroughAgent(
    {
      ...state,
      medicines,
      tasks,
      notifications,
      activity,
    },
    now
  ).nextState;
}

export function markMedicineRemoved(
  state: ExpiloState,
  params: {
    medicineId: string;
    reason: "disposed" | "consumed" | "not_present" | "other";
    taskId?: string;
    note?: string;
  },
  now: Date = new Date()
): ExpiloState {
  const nowIso = now.toISOString();
  const medicines = state.medicines.map((m) => {
    if (m.id !== params.medicineId) return m;
    return {
      ...m,
      medicineStatus: "removed" as const,
      archived: true,
      removedReason: params.reason,
      removedAt: nowIso,
      stockConfirmed: false,
      updatedAt: nowIso,
    };
  });

  const targetMed = medicines.find((m) => m.id === params.medicineId);

  const tasks = state.tasks.map((t) => {
    const shouldResolve =
      (params.taskId && t.id === params.taskId) || t.medicineId === params.medicineId;
    if (!shouldResolve || t.status === "completed" || t.status === "dismissed") return t;
    return {
      ...t,
      status: "completed" as TaskStatus,
      updatedAt: nowIso,
      resolutionDetails: {
        resolvedAt: nowIso,
        action: `Medicine marked removed (${params.reason})`,
        note: params.note,
      },
    };
  });

  const notifications = state.notifications.map((n) =>
    (n.medicineId === params.medicineId || (params.taskId && n.taskId === params.taskId)) &&
    !n.dismissedAt
      ? { ...n, dismissedAt: nowIso }
      : n
  );

  const activity = [...state.activity];
  addActivity(
    activity,
    {
      type: params.reason === "disposed" ? "disposal_completed" : "medicine_removed",
      title:
        params.reason === "disposed"
          ? `Disposal completed: ${targetMed?.name ?? params.medicineId}`
          : `Medicine marked removed: ${targetMed?.name ?? params.medicineId}`,
      description: `User confirmed "${targetMed?.name}" is removed (${params.reason}). Pending tasks resolved.`,
      medicineId: params.medicineId,
      taskId: params.taskId,
    },
    nowIso
  );

  return runFollowThroughAgent(
    {
      ...state,
      medicines,
      tasks,
      notifications,
      activity,
    },
    now
  ).nextState;
}

export function completeDisposalTask(
  state: ExpiloState,
  taskId: string,
  note?: string,
  now: Date = new Date()
): ExpiloState {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) return state;

  return markMedicineRemoved(
    state,
    {
      medicineId: task.medicineId,
      reason: "disposed",
      taskId,
      note: note ?? "User confirmed safe disposal via local guidance.",
    },
    now
  );
}

export function snoozeTask(
  state: ExpiloState,
  taskId: string,
  snoozeHours: number,
  now: Date = new Date()
): ExpiloState {
  const nowIso = now.toISOString();
  const wakeAtIso = addHoursIso(now, snoozeHours);
  let targetTask: FollowUpTask | undefined;

  const tasks = state.tasks.map((t) => {
    if (t.id !== taskId) return t;
    targetTask = {
      ...t,
      status: "snoozed",
      snoozedUntil: wakeAtIso,
      snoozeCount: t.snoozeCount + 1,
      updatedAt: nowIso,
      reminderHistory: [
        ...t.reminderHistory,
        {
          timestamp: nowIso,
          message: `Snoozed for ${snoozeHours} hour(s). Next follow-up scheduled for ${wakeAtIso.slice(0, 16).replace("T", " ")}.`,
          channel: "in_app",
        },
      ],
    };
    return targetTask;
  });

  if (!targetTask) return state;

  // Snoozing acknowledges the current reminder. Dismiss its task-linked
  // notifications now; the agent will create a fresh reminder when it wakes.
  const notifications = dismissNotificationsForTaskIds(
    state.notifications,
    new Set([targetTask.id]),
    nowIso
  );

  const activity = [...state.activity];
  addActivity(
    activity,
    {
      type: "task_snoozed",
      title: `Task snoozed: ${targetTask.title}`,
      description: `Postponed for ${snoozeHours}h (snooze #${targetTask.snoozeCount}). Agent will follow up after ${wakeAtIso.slice(0, 16).replace("T", " ")}.`,
      medicineId: targetTask.medicineId,
      taskId: targetTask.id,
    },
    nowIso
  );

  return {
    ...state,
    tasks,
    notifications,
    activity,
  };
}

export function rescheduleTask(
  state: ExpiloState,
  taskId: string,
  newDueIso: string,
  now: Date = new Date()
): ExpiloState {
  // Rescheduling into the past would make the task overdue immediately.
  const newDue = new Date(newDueIso);
  if (Number.isNaN(newDue.getTime()) || newDue.getTime() <= now.getTime()) {
    return state;
  }

  const nowIso = now.toISOString();
  let targetTask: FollowUpTask | undefined;

  const tasks = state.tasks.map((t) => {
    if (t.id !== taskId) return t;
    targetTask = {
      ...t,
      // Keep confirmation tasks in their "awaiting_confirmation" state.
      status:
        t.type === "confirm_date" || t.type === "confirm_stock"
          ? ("awaiting_confirmation" as TaskStatus)
          : ("pending" as TaskStatus),
      dueAt: newDueIso,
      snoozedUntil: null,
      updatedAt: nowIso,
      reminderHistory: [
        ...t.reminderHistory,
        {
          timestamp: nowIso,
          message: `Rescheduled due date to ${newDueIso.slice(0, 10)}.`,
          channel: "in_app",
        },
      ],
    };
    return targetTask;
  });

  if (!targetTask) return state;

  const activity = [...state.activity];
  addActivity(
    activity,
    {
      type: "task_snoozed",
      title: `Task rescheduled: ${targetTask.title}`,
      description: `New due time set to ${newDueIso.slice(0, 10)}.`,
      medicineId: targetTask.medicineId,
      taskId: targetTask.id,
    },
    nowIso
  );

  return {
    ...state,
    tasks,
    activity,
  };
}

export function dismissTask(
  state: ExpiloState,
  taskId: string,
  reason: string = "Dismissed by user",
  now: Date = new Date()
): ExpiloState {
  const nowIso = now.toISOString();
  let targetTask: FollowUpTask | undefined;

  const tasks = state.tasks.map((t) => {
    if (t.id !== taskId) return t;
    targetTask = {
      ...t,
      status: "dismissed",
      updatedAt: nowIso,
      resolutionDetails: {
        resolvedAt: nowIso,
        action: reason,
      },
    };
    return targetTask;
  });

  if (!targetTask) return state;

  const notifications = dismissNotificationsForTaskIds(
    state.notifications,
    new Set([targetTask.id]),
    nowIso
  );

  const activity = [...state.activity];
  addActivity(
    activity,
    {
      type: "user_corrected_data",
      title: `Task dismissed: ${targetTask.title}`,
      description: reason,
      medicineId: targetTask.medicineId,
      taskId: targetTask.id,
    },
    nowIso
  );

  return {
    ...state,
    tasks,
    notifications,
    activity,
  };
}

/**
 * After a user edits a medicine record (for example correcting an expiry date
 * from past to future, marking a date verified, or confirming stock), close any
 * open follow-up tasks for that medicine whose trigger no longer applies.
 * Without this, an edited medicine can keep showing a stale disposal or date
 * confirmation task. The follow-through agent runs afterwards to create any
 * newly applicable tasks.
 */
export function reconcileTasksAfterMedicineUpdate(
  state: ExpiloState,
  medicineId: string,
  now: Date = new Date()
): ExpiloState {
  const med = state.medicines.find((m) => m.id === medicineId);
  if (!med || med.archived || med.medicineStatus === "removed") return state;

  const nowIso = now.toISOString();
  const cls = classifyMedicine(med, state.settings, now);

  const isTaskStillApplicable = (task: FollowUpTask): boolean => {
    if (task.type === "confirm_date") return cls.flags.isDateUnverified;
    if (task.type === "confirm_stock") return cls.flags.isStockUnconfirmed;
    if (task.type === "disposal_review") {
      return cls.flags.isExpired && !cls.flags.isStockUnconfirmed;
    }
    return true;
  };

  const resolvedTaskIds = new Set<string>();
  const tasks = state.tasks.map((t) => {
    if (t.medicineId !== medicineId) return t;
    if (t.status === "completed" || t.status === "dismissed") return t;
    if (isTaskStillApplicable(t)) return t;
    resolvedTaskIds.add(t.id);
    return {
      ...t,
      status: "completed" as TaskStatus,
      updatedAt: nowIso,
      resolutionDetails: {
        resolvedAt: nowIso,
        action: "Closed after medicine details were updated — follow-up no longer required",
      },
    };
  });

  if (resolvedTaskIds.size === 0) return state;

  const notifications = dismissNotificationsForTaskIds(
    state.notifications,
    resolvedTaskIds,
    nowIso
  );

  const activity = [...state.activity];
  addActivity(
    activity,
    {
      type: "user_corrected_data",
      title: `Follow-up tasks updated for ${med.name}`,
      description: `${resolvedTaskIds.size} open follow-up task(s) closed after medicine details were updated.`,
      medicineId,
    },
    nowIso
  );

  return {
    ...state,
    tasks,
    notifications,
    activity,
  };
}

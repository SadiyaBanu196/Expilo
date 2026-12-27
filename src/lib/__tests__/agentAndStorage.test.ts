import { describe, expect, it } from "vitest";
import {
  completeDisposalTask,
  confirmMedicineDate,
  confirmStockPresent,
  dismissTask,
  hasScheduledFollowThroughWork,
  markMedicineRemoved,
  reconcileTasksAfterMedicineUpdate,
  rescheduleTask,
  runFollowThroughAgent,
  snoozeTask,
} from "@/lib/agent/stateMachine";
import { createDemoState, createEmptyState } from "@/lib/demo/seedData";
import {
  loadModeState,
  normalizeStoredState,
  resetDemoState,
  saveModeState,
} from "@/lib/storage/db";
import { MedicineItem } from "@/types/expilo";

describe("Stateful Follow-Through Agent & Persistence", () => {
  const now = new Date("2026-12-27T12:00:00.000Z");

  it("asks for stock confirmation before creating disposal task on unconfirmed expired item", () => {
    const base = createEmptyState();
    const expiredUnconfirmed: MedicineItem = {
      id: "m_exp",
      name: "Old Cough Syrup",
      normalizedName: "old cough",
      expiryDate: "2026-12-01",
      expiryPrecision: "day",
      rawExpiryText: "2026-12-01",
      dateVerificationStatus: "verified",
      medicineStatus: "expired",
      stockConfirmed: false,
      lastStockConfirmedAt: null,
      source: "manual",
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    base.medicines.push(expiredUnconfirmed);

    const { nextState: afterRun1 } = runFollowThroughAgent(base, now);
    expect(afterRun1.tasks).toHaveLength(1);
    expect(afterRun1.tasks[0].type).toBe("confirm_stock");

    // User confirms still present -> agent transitions to creating disposal_review task
    const afterConfirm = confirmStockPresent(
      afterRun1,
      "m_exp",
      afterRun1.tasks[0].id,
      now
    );
    const disposal = afterConfirm.tasks.find((t) => t.type === "disposal_review");
    expect(disposal).toBeDefined();
    expect(disposal?.status).toBe("pending");

    // Complete disposal explicitly -> removes medicine and resolves task
    const afterDispose = completeDisposalTask(afterConfirm, disposal!.id, "Returned to pharmacy", now);
    expect(afterDispose.medicines[0].medicineStatus).toBe("removed");
    expect(afterDispose.tasks.find((t) => t.id === disposal!.id)?.status).toBe("completed");
  });

  it("creates date confirmation task for unverified dates and updates status once confirmed", () => {
    const base = createEmptyState();
    base.medicines.push({
      id: "m_unv",
      name: "Mystery Drops",
      normalizedName: "mystery",
      expiryDate: null,
      expiryPrecision: "unknown",
      rawExpiryText: "04/06/2027",
      dateVerificationStatus: "needs_review",
      medicineStatus: "needs_review",
      stockConfirmed: true,
      lastStockConfirmedAt: now.toISOString(),
      source: "ocr",
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    });

    const { nextState } = runFollowThroughAgent(base, now);
    const task = nextState.tasks.find((t) => t.type === "confirm_date");
    expect(task).toBeDefined();
    expect(task?.status).toBe("awaiting_confirmation");

    const afterVerify = confirmMedicineDate(
      nextState,
      {
        medicineId: "m_unv",
        expiryDate: "2027-06-04",
        precision: "day",
        taskId: task!.id,
      },
      now
    );
    expect(afterVerify.medicines[0].medicineStatus).toBe("date_verified");
    expect(afterVerify.tasks.find((t) => t.id === task!.id)?.status).toBe("completed");
  });

  it("handles snoozing, waking up after snooze window, escalation, and removal", () => {
    const base = createEmptyState();
    base.medicines.push({
      id: "m_near",
      name: "EpiPen",
      normalizedName: "epipen",
      expiryDate: "2026-12-20", // expired
      expiryPrecision: "day",
      rawExpiryText: "2026-12-20",
      dateVerificationStatus: "verified",
      medicineStatus: "expired",
      stockConfirmed: true,
      lastStockConfirmedAt: now.toISOString(),
      source: "manual",
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    });

    const { nextState: run1 } = runFollowThroughAgent(base, now);
    const task = run1.tasks[0];
    expect(task.type).toBe("disposal_review");

    // Snooze for 4 hours
    const snoozed = snoozeTask(run1, task.id, 4, now);
    expect(snoozed.tasks[0].status).toBe("snoozed");
    expect(snoozed.tasks[0].snoozeCount).toBe(1);

    // 5 hours later -> agent wakes snoozed task
    const fiveHoursLater = new Date(now.getTime() + 5 * 3_600_000);
    const { nextState: woken, runRecord } = runFollowThroughAgent(snoozed, fiveHoursLater);
    expect(woken.tasks[0].status).toBe("pending");
    expect(runRecord.followThroughState.wokenFromSnoozeCount).toBe(1);

    // 20 hours later -> unresolved overdue task escalates
    const twentyHoursLater = new Date(fiveHoursLater.getTime() + 20 * 3_600_000);
    const { nextState: escalated } = runFollowThroughAgent(woken, twentyHoursLater);
    expect(escalated.tasks[0].escalationLevel).toBeGreaterThanOrEqual(1);

    // User marks removed (not present)
    const removed = markMedicineRemoved(
      escalated,
      { medicineId: "m_near", reason: "not_present", taskId: task.id },
      twentyHoursLater
    );
    expect(removed.medicines[0].medicineStatus).toBe("removed");
    expect(removed.tasks[0].status).toBe("completed");
  });

  it("persists state in IndexedDB across reloads and isolates demo vs workspace reset", async () => {
    const demoInitial = createDemoState(now);
    await saveModeState("demo", demoInitial);

    const workspaceState = createEmptyState();
    workspaceState.medicines.push({
      id: "priv_1",
      name: "Private Inhaler",
      normalizedName: "private inhaler",
      expiryDate: "2028-01-01",
      expiryPrecision: "day",
      rawExpiryText: "2028-01-01",
      dateVerificationStatus: "verified",
      medicineStatus: "date_verified",
      stockConfirmed: true,
      lastStockConfirmedAt: now.toISOString(),
      source: "manual",
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    });
    await saveModeState("workspace", workspaceState);

    // Reset demo must NOT touch private workspace
    const resetDemo = await resetDemoState(now);
    expect(resetDemo.medicines.length).toBeGreaterThanOrEqual(5);

    const loadedWorkspace = await loadModeState("workspace");
    expect(loadedWorkspace.data.medicines).toHaveLength(1);
    expect(loadedWorkspace.data.medicines[0].name).toBe("Private Inhaler");
  });

  it("does not recreate a dismissed task while the medicine record is unchanged", () => {
    const base = createEmptyState();
    base.medicines.push({
      id: "m_unv2",
      name: "Ambiguous Drops",
      normalizedName: "ambiguous drops",
      expiryDate: null,
      expiryPrecision: "unknown",
      rawExpiryText: "04/06/2027",
      dateVerificationStatus: "needs_review",
      medicineStatus: "needs_review",
      stockConfirmed: true,
      lastStockConfirmedAt: now.toISOString(),
      source: "ocr",
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    });

    const first = runFollowThroughAgent(base, now).nextState;
    const task = first.tasks.find((t) => t.type === "confirm_date");
    expect(task).toBeDefined();

    const dismissed = dismissTask(first, task!.id, "User will check package later", now);
    expect(dismissed.tasks.find((t) => t.id === task!.id)?.status).toBe("dismissed");

    const later = new Date(now.getTime() + 2 * 3_600_000);
    const rerun = runFollowThroughAgent(dismissed, later).nextState;
    expect(rerun.tasks.filter((t) => t.medicineId === "m_unv2")).toHaveLength(1);
    expect(rerun.tasks[0].status).toBe("dismissed");

    // Editing the medicine record re-opens evaluation and can create a fresh task.
    const edited = {
      ...dismissed,
      medicines: dismissed.medicines.map((m) =>
        m.id === "m_unv2" ? { ...m, updatedAt: later.toISOString() } : m
      ),
    };
    const afterEdit = runFollowThroughAgent(edited, later).nextState;
    expect(afterEdit.tasks.some((t) => t.type === "confirm_date" && t.status === "awaiting_confirmation")).toBe(
      true
    );
  });

  it("reports scheduled follow-through work only when a timer cycle can change state", () => {
    const base = createEmptyState();
    base.medicines.push({
      id: "m_snooze",
      name: "Snoozed Inhaler",
      normalizedName: "snoozed inhaler",
      expiryDate: "2027-08-31",
      expiryPrecision: "day",
      rawExpiryText: "2027-08-31",
      dateVerificationStatus: "verified",
      medicineStatus: "date_verified",
      stockConfirmed: true,
      lastStockConfirmedAt: now.toISOString(),
      source: "manual",
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    });

    const initial = runFollowThroughAgent(base, now).nextState;
    expect(hasScheduledFollowThroughWork(initial, now)).toBe(false);

    const task = {
      id: "task_snooze",
      medicineId: "m_snooze",
      medicineName: "Snoozed Inhaler",
      type: "confirm_stock" as const,
      title: "Confirm stock",
      reason: "test",
      urgency: "low" as const,
      status: "awaiting_confirmation" as const,
      createdAt: now.toISOString(),
      dueAt: new Date(now.getTime() + 72 * 3_600_000).toISOString(),
      snoozedUntil: null,
      snoozeCount: 0,
      escalationLevel: 0,
      reminderHistory: [{ timestamp: now.toISOString(), message: "created", channel: "in_app" as const }],
      updatedAt: now.toISOString(),
    };
    const withTask = { ...initial, tasks: [task] };
    expect(hasScheduledFollowThroughWork(withTask, now)).toBe(false);

    const snoozed = snoozeTask(withTask, task.id, 4, now);
    expect(hasScheduledFollowThroughWork(snoozed, new Date(now.getTime() + 1 * 3_600_000))).toBe(false);
    expect(hasScheduledFollowThroughWork(snoozed, new Date(now.getTime() + 5 * 3_600_000))).toBe(true);
  });

  it("dismisses task-linked reminders when a task is snoozed, resolved, or dismissed", () => {
    const base = createEmptyState();
    base.medicines.push({
      id: "m_notify",
      name: "Expired Drops",
      normalizedName: "expired drops",
      expiryDate: "2026-12-01",
      expiryPrecision: "day",
      rawExpiryText: "2026-12-01",
      dateVerificationStatus: "verified",
      medicineStatus: "expired",
      stockConfirmed: true,
      lastStockConfirmedAt: now.toISOString(),
      source: "manual",
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    });

    const first = runFollowThroughAgent(base, now).nextState;
    const task = first.tasks.find((t) => t.type === "disposal_review")!;
    expect(
      first.notifications.some((n) => n.taskId === task.id && !n.dismissedAt)
    ).toBe(true);

    // Snoozing acknowledges and hides the current reminder.
    const snoozed = snoozeTask(first, task.id, 4, now);
    expect(snoozed.tasks.find((t) => t.id === task.id)?.status).toBe("snoozed");
    expect(
      snoozed.notifications.filter((n) => n.taskId === task.id && !n.dismissedAt)
    ).toHaveLength(0);

    // Waking the snoozed task creates a fresh reminder; dismissing the task clears it.
    const fiveHoursLater = new Date(now.getTime() + 5 * 3_600_000);
    const woken = runFollowThroughAgent(snoozed, fiveHoursLater).nextState;
    expect(
      woken.notifications.some((n) => n.taskId === task.id && !n.dismissedAt)
    ).toBe(true);
    const dismissed = dismissTask(woken, task.id, "No longer needed", fiveHoursLater);
    expect(
      dismissed.notifications.filter((n) => n.taskId === task.id && !n.dismissedAt)
    ).toHaveLength(0);
  });

  it("dismisses date and stock confirmation reminders once the user confirms them", () => {
    const base = createEmptyState();
    base.medicines.push(
      {
        id: "m_confirm_date",
        name: "Ambiguous Drops",
        normalizedName: "ambiguous drops",
        expiryDate: null,
        expiryPrecision: "unknown",
        rawExpiryText: "04/06/2027",
        dateVerificationStatus: "needs_review",
        medicineStatus: "needs_review",
        stockConfirmed: true,
        lastStockConfirmedAt: now.toISOString(),
        source: "ocr",
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      },
      {
        id: "m_confirm_stock",
        name: "Expired Syrup",
        normalizedName: "expired syrup",
        expiryDate: "2026-12-01",
        expiryPrecision: "day",
        rawExpiryText: "2026-12-01",
        dateVerificationStatus: "verified",
        medicineStatus: "expired",
        stockConfirmed: false,
        lastStockConfirmedAt: null,
        source: "manual",
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      }
    );

    const initial = runFollowThroughAgent(base, now).nextState;
    const dateTask = initial.tasks.find((t) => t.type === "confirm_date")!;
    const stockTask = initial.tasks.find((t) => t.type === "confirm_stock")!;
    expect(
      initial.notifications.some((n) => n.taskId === dateTask.id && !n.dismissedAt)
    ).toBe(true);
    expect(
      initial.notifications.some((n) => n.taskId === stockTask.id && !n.dismissedAt)
    ).toBe(true);

    const afterDate = confirmMedicineDate(
      initial,
      {
        medicineId: "m_confirm_date",
        expiryDate: "2027-06-04",
        precision: "day",
        taskId: dateTask.id,
      },
      now
    );
    expect(afterDate.tasks.find((t) => t.id === dateTask.id)?.status).toBe("completed");
    expect(
      afterDate.notifications.filter((n) => n.taskId === dateTask.id && !n.dismissedAt)
    ).toHaveLength(0);

    const afterStock = confirmStockPresent(initial, "m_confirm_stock", stockTask.id, now);
    expect(afterStock.tasks.find((t) => t.id === stockTask.id)?.status).toBe("completed");
    expect(
      afterStock.notifications.filter((n) => n.taskId === stockTask.id && !n.dismissedAt)
    ).toHaveLength(0);
    // The follow-up disposal task created by confirming stock still has an active reminder.
    const disposalTask = afterStock.tasks.find((t) => t.type === "disposal_review")!;
    expect(
      afterStock.notifications.some((n) => n.taskId === disposalTask.id && !n.dismissedAt)
    ).toBe(true);
  });

  it("closes stale follow-up tasks after a medicine is edited to a verified future date", () => {
    const base = createEmptyState();
    base.medicines.push({
      id: "m_edited",
      name: "Edited Syrup",
      normalizedName: "edited syrup",
      expiryDate: "2026-12-01",
      expiryPrecision: "day",
      rawExpiryText: "2026-12-01",
      dateVerificationStatus: "verified",
      medicineStatus: "expired",
      stockConfirmed: true,
      lastStockConfirmedAt: now.toISOString(),
      source: "manual",
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    });

    const initial = runFollowThroughAgent(base, now).nextState;
    const disposalTask = initial.tasks.find((t) => t.type === "disposal_review")!;
    expect(disposalTask).toBeDefined();

    const later = new Date(now.getTime() + 30 * 60_000);
    const editedState = {
      ...initial,
      medicines: initial.medicines.map((m) =>
        m.id === "m_edited"
          ? {
              ...m,
              expiryDate: "2027-06-01",
              rawExpiryText: "2027-06-01",
              dateVerificationStatus: "verified" as const,
              updatedAt: later.toISOString(),
            }
          : m
      ),
    };

    const reconciled = reconcileTasksAfterMedicineUpdate(editedState, "m_edited", later);
    expect(reconciled.tasks.find((t) => t.id === disposalTask.id)?.status).toBe("completed");
    expect(
      reconciled.notifications.filter((n) => n.taskId === disposalTask.id && !n.dismissedAt)
    ).toHaveLength(0);

    const afterAgent = runFollowThroughAgent(reconciled, later).nextState;
    expect(
      afterAgent.tasks.some(
        (t) =>
          t.medicineId === "m_edited" &&
          t.type === "disposal_review" &&
          t.status !== "completed" &&
          t.status !== "dismissed"
      )
    ).toBe(false);
  });

  it("keeps confirmation tasks awaiting confirmation when rescheduled", () => {
    const base = createEmptyState();
    base.medicines.push({
      id: "m_resched",
      name: "Rescheduled Drops",
      normalizedName: "rescheduled drops",
      expiryDate: null,
      expiryPrecision: "unknown",
      rawExpiryText: "04/06/2027",
      dateVerificationStatus: "needs_review",
      medicineStatus: "needs_review",
      stockConfirmed: true,
      lastStockConfirmedAt: now.toISOString(),
      source: "ocr",
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    });
    const initial = runFollowThroughAgent(base, now).nextState;
    const task = initial.tasks.find((t) => t.type === "confirm_date")!;
    const snoozed = snoozeTask(initial, task.id, 4, now);
    const newDue = new Date(now.getTime() + 48 * 3_600_000).toISOString();
    const rescheduled = rescheduleTask(snoozed, task.id, newDue, now);
    const updated = rescheduled.tasks.find((t) => t.id === task.id)!;
    expect(updated.status).toBe("awaiting_confirmation");
    expect(updated.dueAt).toBe(newDue);
    expect(updated.snoozedUntil).toBeNull();

    // Past or invalid due dates must be rejected without changing the task.
    const pastDue = new Date(now.getTime() - 24 * 3_600_000).toISOString();
    const rejectedPast = rescheduleTask(rescheduled, task.id, pastDue, now);
    expect(rejectedPast.tasks.find((t) => t.id === task.id)?.dueAt).toBe(newDue);
    const rejectedInvalid = rescheduleTask(rescheduled, task.id, "not-a-date", now);
    expect(rejectedInvalid).toBe(rescheduled);
  });

  it("demo seed does not leave an active reminder for a deliberately snoozed task", () => {
    const demo = createDemoState(now);
    const snoozedTasks = demo.tasks.filter((t) => t.status === "snoozed");
    expect(snoozedTasks.length).toBeGreaterThan(0);
    for (const task of snoozedTasks) {
      expect(
        demo.notifications.some((n) => n.taskId === task.id && !n.dismissedAt)
      ).toBe(false);
    }
  });

  it("normalizes partial stored snapshots with safe defaults", () => {
    const fallback = createEmptyState();
    const normalized = normalizeStoredState(
      { medicines: [], settings: { reminderCooldownHours: 12 } },
      fallback
    );
    expect(normalized.medicines).toEqual([]);
    expect(normalized.tasks).toEqual(fallback.tasks);
    expect(normalized.settings.reminderCooldownHours).toBe(12);
    expect(normalized.settings.snoozeDefaultHours).toBe(fallback.settings.snoozeDefaultHours);

    expect(normalizeStoredState(null, fallback)).toBe(fallback);
  });
});

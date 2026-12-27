"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  confirmMedicineDate,
  confirmStockPresent,
  dismissTask,
  hasScheduledFollowThroughWork,
  markMedicineRemoved,
  completeDisposalTask,
  reconcileTasksAfterMedicineUpdate,
  rescheduleTask,
  runFollowThroughAgent,
  snoozeTask,
} from "@/lib/agent/stateMachine";
import { createEmptyState } from "@/lib/demo/seedData";
import { classifyMedicine, ExpiryClassification } from "@/lib/expiry/engine";
import { normalizeMedicineName } from "@/lib/inventory/duplicates";
import {
  clearWorkspaceState,
  getActiveModePreference,
  loadModeState,
  resetDemoState,
  saveModeState,
  setActiveModePreference,
} from "@/lib/storage/db";
import {
  ActivityEvent,
  AppSettings,
  DateVerificationStatus,
  ExpiloState,
  ExpiryPrecision,
  MedicineCategory,
  MedicineItem,
  MedicineSource,
  WorkspaceMode,
} from "@/types/expilo";

export interface AddMedicineInput {
  name: string;
  expiryDate: string | null;
  expiryPrecision: ExpiryPrecision;
  rawExpiryText: string;
  batchNumber?: string;
  quantity?: string;
  category?: MedicineCategory;
  purpose?: string;
  dateVerificationStatus: DateVerificationStatus;
  stockConfirmed: boolean;
  source: MedicineSource;
  ocrConfidence?: number;
  ocrRawText?: string;
  imagePreviewUrl?: string;
  notes?: string;
  userCorrectedFromOcr?: boolean;
}

export interface UpdateMedicineInput {
  id: string;
  name?: string;
  expiryDate?: string | null;
  expiryPrecision?: ExpiryPrecision;
  batchNumber?: string;
  quantity?: string;
  category?: MedicineCategory;
  purpose?: string;
  dateVerificationStatus?: DateVerificationStatus;
  stockConfirmed?: boolean;
  notes?: string;
}

interface ExpiloContextValue {
  mode: WorkspaceMode;
  state: ExpiloState;
  loading: boolean;
  storageEngine: "indexeddb" | "localstorage" | "memory";
  storageError: string | null;
  simulatedClockOffsetHours: number;
  effectiveNow: Date;
  classifications: Map<string, ExpiryClassification>;
  switchMode: (nextMode: WorkspaceMode) => Promise<void>;
  resetDemo: () => Promise<void>;
  clearUserInventory: () => Promise<void>;
  advanceSimulatedClock: (hours: number) => void;
  resetSimulatedClock: () => void;
  triggerAgentCycle: () => void;
  addMedicines: (items: AddMedicineInput[]) => MedicineItem[];
  updateMedicine: (input: UpdateMedicineInput) => void;
  confirmStock: (medicineId: string, taskId?: string) => void;
  verifyDate: (params: {
    medicineId: string;
    expiryDate: string;
    precision: ExpiryPrecision;
    batchNumber?: string;
    taskId?: string;
  }) => void;
  removeMedicine: (params: {
    medicineId: string;
    reason: "disposed" | "consumed" | "not_present" | "other";
    taskId?: string;
    note?: string;
  }) => void;
  completeDisposal: (taskId: string, note?: string) => void;
  snoozeFollowUpTask: (taskId: string, hours: number) => void;
  rescheduleFollowUpTask: (taskId: string, dueIso: string) => void;
  dismissFollowUpTask: (taskId: string, reason?: string) => void;
  markNotificationRead: (notificationId: string) => void;
  markAllNotificationsRead: () => void;
  dismissNotification: (notificationId: string) => void;
  updateSettings: (partial: Partial<AppSettings>) => void;
  logScanEvents: (events: Array<Omit<ActivityEvent, "id" | "timestamp">>) => void;
}

const ExpiloContext = createContext<ExpiloContextValue | null>(null);

function makeId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function ExpiloProvider({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<WorkspaceMode>("demo");
  const [state, setState] = useState<ExpiloState>(() => createEmptyState());
  const [loading, setLoading] = useState(true);
  const [storageEngine, setStorageEngine] = useState<"indexeddb" | "localstorage" | "memory">(
    "indexeddb"
  );
  const [storageError, setStorageError] = useState<string | null>(null);
  const [simulatedClockOffsetHours, setSimulatedClockOffsetHours] = useState(0);

  const modeRef = useRef(mode);
  modeRef.current = mode;
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());

  const getNow = useCallback(
    (offsetHours = simulatedClockOffsetHours) =>
      new Date(Date.now() + offsetHours * 3_600_000),
    [simulatedClockOffsetHours]
  );

  // Pure state updater. Persistence happens in a dedicated effect below so React
  // StrictMode double-invocations (and concurrent renders) never write stale state.
  const commitState = useCallback((updater: (prev: ExpiloState) => ExpiloState) => {
    setState((prev) => updater(prev));
  }, []);

  // Persist state changes in order once the active mode has finished loading.
  useEffect(() => {
    if (loading) return;
    const targetMode = mode;
    const snapshot = state;
    saveQueueRef.current = saveQueueRef.current
      .catch(() => undefined)
      .then(async () => {
        const res = await saveModeState(targetMode, snapshot);
        if (targetMode === modeRef.current) {
          setStorageEngine(res.storageEngine);
          if (res.error) setStorageError(res.error);
        }
      });
  }, [state, mode, loading]);

  // Initial load from IndexedDB
  useEffect(() => {
    let active = true;
    (async () => {
      const preferred = await getActiveModePreference();
      if (!active) return;
      setMode(preferred);
      modeRef.current = preferred;
      const loaded = await loadModeState(preferred);
      if (!active) return;
      const { nextState } = runFollowThroughAgent(loaded.data, new Date());
      setState(nextState);
      setStorageEngine(loaded.storageEngine);
      setStorageError(loaded.error ?? null);
      setLoading(false);
      void saveModeState(preferred, nextState);
    })();
    return () => {
      active = false;
    };
  }, []);

  // Periodic follow-through check every 60 seconds while app is open.
  // Runs only when something time-based is actually due (snooze wake-up,
  // overdue escalation, status threshold crossing, or cooldown re-alert).
  useEffect(() => {
    if (loading) return;
    const interval = setInterval(() => {
      const now = getNow();
      commitState((prev) =>
        hasScheduledFollowThroughWork(prev, now) ? runFollowThroughAgent(prev, now).nextState : prev
      );
    }, 60_000);
    return () => clearInterval(interval);
  }, [loading, commitState, getNow]);

  const switchMode = useCallback(async (nextMode: WorkspaceMode) => {
    setLoading(true);
    setActiveModePreference(nextMode);
    setMode(nextMode);
    modeRef.current = nextMode;
    setSimulatedClockOffsetHours(0);
    const loaded = await loadModeState(nextMode);
    const { nextState } = runFollowThroughAgent(loaded.data, new Date());
    setState(nextState);
    setStorageEngine(loaded.storageEngine);
    setStorageError(loaded.error ?? null);
    setLoading(false);
    void saveModeState(nextMode, nextState);
  }, []);

  const resetDemo = useCallback(async () => {
    setSimulatedClockOffsetHours(0);
    const fresh = await resetDemoState(new Date());
    if (modeRef.current === "demo") {
      setState(fresh);
    }
  }, []);

  const clearUserInventory = useCallback(async () => {
    const cleared = await clearWorkspaceState();
    if (modeRef.current === "workspace") {
      setState(cleared);
    }
  }, []);

  const triggerAgentCycle = useCallback(() => {
    const now = getNow();
    commitState((prev) => runFollowThroughAgent(prev, now).nextState);
  }, [commitState, getNow]);

  const advanceSimulatedClock = useCallback(
    (hours: number) => {
      const nextOffset = simulatedClockOffsetHours + hours;
      setSimulatedClockOffsetHours(nextOffset);
      const nextNow = getNow(nextOffset);
      commitState((prev) => runFollowThroughAgent(prev, nextNow).nextState);
    },
    [simulatedClockOffsetHours, getNow, commitState]
  );

  const resetSimulatedClock = useCallback(() => {
    setSimulatedClockOffsetHours(0);
    const now = new Date();
    commitState((prev) => runFollowThroughAgent(prev, now).nextState);
  }, [commitState]);

  const logScanEvents = useCallback(
    (events: Array<Omit<ActivityEvent, "id" | "timestamp">>) => {
      const nowIso = getNow().toISOString();
      commitState((prev) => {
        const additions: ActivityEvent[] = events.map((e) => ({
          ...e,
          id: makeId("act"),
          timestamp: nowIso,
        }));
        return {
          ...prev,
          activity: [...additions, ...prev.activity].slice(0, 200),
        };
      });
    },
    [commitState, getNow]
  );

  const addMedicines = useCallback(
    (inputs: AddMedicineInput[]): MedicineItem[] => {
      const now = getNow();
      const nowIso = now.toISOString();
      const createdItems: MedicineItem[] = inputs.map((input) => {
        const tempItem: MedicineItem = {
          id: makeId("med"),
          name: input.name.trim(),
          normalizedName: normalizeMedicineName(input.name),
          expiryDate: input.expiryDate,
          expiryPrecision: input.expiryPrecision,
          rawExpiryText: input.rawExpiryText,
          batchNumber: input.batchNumber?.trim() || undefined,
          quantity: input.quantity?.trim() || undefined,
          category: input.category ?? "Other",
          purpose: input.purpose?.trim() || undefined,
          dateVerificationStatus: input.dateVerificationStatus,
          medicineStatus: "needs_review",
          stockConfirmed: input.stockConfirmed,
          lastStockConfirmedAt: input.stockConfirmed ? nowIso : null,
          source: input.source,
          ocrConfidence: input.ocrConfidence,
          ocrRawText: input.ocrRawText,
          imagePreviewUrl: input.imagePreviewUrl,
          notes: input.notes?.trim() || undefined,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        tempItem.medicineStatus = classifyMedicine(tempItem, state.settings, now).status;
        return tempItem;
      });

      commitState((prev) => {
        const newEvents: ActivityEvent[] = [];
        for (const item of createdItems) {
          const matchingInput = inputs.find((i) => i.name.trim() === item.name);
          if (matchingInput?.userCorrectedFromOcr) {
            newEvents.push({
              id: makeId("act"),
              timestamp: nowIso,
              type: "user_corrected_data",
              title: `User verified/corrected OCR data: ${item.name}`,
              description: `Confirmed name "${item.name}" and expiry "${item.rawExpiryText || "unverified"}" before saving.`,
              medicineId: item.id,
            });
          }
          newEvents.push({
            id: makeId("act"),
            timestamp: nowIso,
            type: "medicine_added",
            title: `Medicine added: ${item.name}`,
            description: `Added via ${item.source.toUpperCase()} (${item.dateVerificationStatus}).`,
            medicineId: item.id,
          });
        }

        const updated: ExpiloState = {
          ...prev,
          medicines: [...createdItems, ...prev.medicines],
          activity: [...newEvents, ...prev.activity].slice(0, 200),
        };
        return runFollowThroughAgent(updated, now).nextState;
      });

      return createdItems;
    },
    [commitState, getNow, state.settings]
  );

  const updateMedicine = useCallback(
    (input: UpdateMedicineInput) => {
      const now = getNow();
      const nowIso = now.toISOString();
      commitState((prev) => {
        const medicines = prev.medicines.map((m) => {
          if (m.id !== input.id) return m;
          const nextName = input.name !== undefined ? input.name.trim() : m.name;
          const updated: MedicineItem = {
            ...m,
            name: nextName,
            normalizedName: normalizeMedicineName(nextName),
            expiryDate: input.expiryDate !== undefined ? input.expiryDate : m.expiryDate,
            expiryPrecision: input.expiryPrecision ?? m.expiryPrecision,
            rawExpiryText:
              input.expiryDate !== undefined ? input.expiryDate ?? "Missing" : m.rawExpiryText,
            batchNumber:
              input.batchNumber !== undefined
                ? input.batchNumber.trim() || undefined
                : m.batchNumber,
            quantity:
              input.quantity !== undefined ? input.quantity.trim() || undefined : m.quantity,
            category: input.category ?? m.category,
            purpose: input.purpose !== undefined ? input.purpose.trim() || undefined : m.purpose,
            dateVerificationStatus: input.dateVerificationStatus ?? m.dateVerificationStatus,
            stockConfirmed: input.stockConfirmed ?? m.stockConfirmed,
            lastStockConfirmedAt:
              input.stockConfirmed === true ? nowIso : m.lastStockConfirmedAt,
            notes: input.notes !== undefined ? input.notes.trim() || undefined : m.notes,
            updatedAt: nowIso,
          };
          updated.medicineStatus = classifyMedicine(updated, prev.settings, now).status;
          return updated;
        });

        const target = medicines.find((m) => m.id === input.id);
        const activity: ActivityEvent[] = [
          {
            id: makeId("act"),
            timestamp: nowIso,
            type: "user_corrected_data",
            title: `Updated medicine: ${target?.name ?? input.id}`,
            description: "User edited medicine details in inventory.",
            medicineId: input.id,
          },
          ...prev.activity,
        ];

        const updatedState = reconcileTasksAfterMedicineUpdate(
          { ...prev, medicines, activity },
          input.id,
          now
        );
        return runFollowThroughAgent(updatedState, now).nextState;
      });
    },
    [commitState, getNow]
  );

  const confirmStock = useCallback(
    (medicineId: string, taskId?: string) => {
      const now = getNow();
      commitState((prev) => confirmStockPresent(prev, medicineId, taskId, now));
    },
    [commitState, getNow]
  );

  const verifyDate = useCallback(
    (params: {
      medicineId: string;
      expiryDate: string;
      precision: ExpiryPrecision;
      batchNumber?: string;
      taskId?: string;
    }) => {
      const now = getNow();
      commitState((prev) => confirmMedicineDate(prev, params, now));
    },
    [commitState, getNow]
  );

  const removeMedicine = useCallback(
    (params: {
      medicineId: string;
      reason: "disposed" | "consumed" | "not_present" | "other";
      taskId?: string;
      note?: string;
    }) => {
      const now = getNow();
      commitState((prev) => markMedicineRemoved(prev, params, now));
    },
    [commitState, getNow]
  );

  const completeDisposal = useCallback(
    (taskId: string, note?: string) => {
      const now = getNow();
      commitState((prev) => completeDisposalTask(prev, taskId, note, now));
    },
    [commitState, getNow]
  );

  const snoozeFollowUpTask = useCallback(
    (taskId: string, hours: number) => {
      const now = getNow();
      commitState((prev) => snoozeTask(prev, taskId, hours, now));
    },
    [commitState, getNow]
  );

  const rescheduleFollowUpTask = useCallback(
    (taskId: string, dueIso: string) => {
      const now = getNow();
      commitState((prev) => rescheduleTask(prev, taskId, dueIso, now));
    },
    [commitState, getNow]
  );

  const dismissFollowUpTask = useCallback(
    (taskId: string, reason?: string) => {
      const now = getNow();
      commitState((prev) => dismissTask(prev, taskId, reason, now));
    },
    [commitState, getNow]
  );

  const markNotificationRead = useCallback(
    (notificationId: string) => {
      const nowIso = getNow().toISOString();
      commitState((prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) =>
          n.id === notificationId ? { ...n, readAt: n.readAt ?? nowIso } : n
        ),
      }));
    },
    [commitState, getNow]
  );

  const markAllNotificationsRead = useCallback(() => {
    const nowIso = getNow().toISOString();
    commitState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, readAt: n.readAt ?? nowIso })),
    }));
  }, [commitState, getNow]);

  const dismissNotification = useCallback(
    (notificationId: string) => {
      const nowIso = getNow().toISOString();
      commitState((prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) =>
          n.id === notificationId ? { ...n, dismissedAt: nowIso } : n
        ),
      }));
    },
    [commitState, getNow]
  );

  const updateSettings = useCallback(
    (partial: Partial<AppSettings>) => {
      const now = getNow();
      commitState((prev) => {
        const nextSettings: AppSettings = { ...prev.settings, ...partial };
        return runFollowThroughAgent({ ...prev, settings: nextSettings }, now).nextState;
      });
    },
    [commitState, getNow]
  );

  const effectiveNow = useMemo(
    () => new Date(Date.now() + simulatedClockOffsetHours * 3_600_000),
    [simulatedClockOffsetHours]
  );

  const classifications = useMemo(() => {
    const map = new Map<string, ExpiryClassification>();
    for (const m of state.medicines) {
      map.set(m.id, classifyMedicine(m, state.settings, effectiveNow));
    }
    return map;
  }, [state.medicines, state.settings, effectiveNow]);

  const value: ExpiloContextValue = {
    mode,
    state,
    loading,
    storageEngine,
    storageError,
    simulatedClockOffsetHours,
    effectiveNow,
    classifications,
    switchMode,
    resetDemo,
    clearUserInventory,
    advanceSimulatedClock,
    resetSimulatedClock,
    triggerAgentCycle,
    addMedicines,
    updateMedicine,
    confirmStock,
    verifyDate,
    removeMedicine,
    completeDisposal,
    snoozeFollowUpTask,
    rescheduleFollowUpTask,
    dismissFollowUpTask,
    markNotificationRead,
    markAllNotificationsRead,
    dismissNotification,
    updateSettings,
    logScanEvents,
  };

  return <ExpiloContext.Provider value={value}>{children}</ExpiloContext.Provider>;
}

export function useExpilo() {
  const ctx = useContext(ExpiloContext);
  if (!ctx) {
    throw new Error("useExpilo must be used inside ExpiloProvider");
  }
  return ctx;
}

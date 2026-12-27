import { createDemoState, createEmptyState } from "@/lib/demo/seedData";
import { ExpiloState, WorkspaceMode } from "@/types/expilo";

const DB_NAME = "expilo-local-db";
const DB_VERSION = 1;
const STORE_NAME = "app_state";
const LOCAL_FALLBACK_PREFIX = "expilo_fallback_v1_";

export interface StorageResult<T> {
  data: T;
  storageEngine: "indexeddb" | "localstorage" | "memory";
  error?: string;
}

const memoryFallback = new Map<WorkspaceMode, ExpiloState>();

/**
 * Merges persisted state with safe defaults so older or partially written
 * snapshots can never crash the UI (e.g. missing settings keys or lists).
 */
export function normalizeStoredState(raw: unknown, fallback: ExpiloState): ExpiloState {
  if (!raw || typeof raw !== "object") return fallback;
  const value = raw as Partial<ExpiloState>;
  const rawSettings =
    value.settings && typeof value.settings === "object" ? value.settings : {};
  return {
    medicines: Array.isArray(value.medicines) ? value.medicines : fallback.medicines,
    tasks: Array.isArray(value.tasks) ? value.tasks : fallback.tasks,
    notifications: Array.isArray(value.notifications)
      ? value.notifications
      : fallback.notifications,
    activity: Array.isArray(value.activity) ? value.activity : fallback.activity,
    agentRuns: Array.isArray(value.agentRuns) ? value.agentRuns : fallback.agentRuns,
    settings: { ...fallback.settings, ...rawSettings },
    lastAgentRunAt: value.lastAgentRunAt ?? null,
  };
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available in this environment."));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("Failed to open IndexedDB database."));
  });
}

async function idbGet(key: string): Promise<ExpiloState | undefined> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result as ExpiloState | undefined);
    req.onerror = () => reject(req.error ?? new Error("Failed to read from IndexedDB."));
    tx.oncomplete = () => db.close();
  });
}

async function idbPut(key: string, value: ExpiloState): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(value, key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error("Failed to write to IndexedDB."));
    tx.oncomplete = () => db.close();
  });
}

export async function loadModeState(mode: WorkspaceMode): Promise<StorageResult<ExpiloState>> {
  const fallbackDefault = () =>
    mode === "demo" ? createDemoState() : createEmptyState();

  try {
    const saved = await idbGet(mode);
    if (saved) {
      return { data: normalizeStoredState(saved, fallbackDefault()), storageEngine: "indexeddb" };
    }
    const fresh = fallbackDefault();
    await idbPut(mode, fresh);
    return { data: fresh, storageEngine: "indexeddb" };
  } catch (err) {
    // Graceful fallback to localStorage, then memory
    try {
      if (typeof localStorage !== "undefined") {
        const raw = localStorage.getItem(`${LOCAL_FALLBACK_PREFIX}${mode}`);
        if (raw) {
          return {
            data: normalizeStoredState(JSON.parse(raw), fallbackDefault()),
            storageEngine: "localstorage",
            error: err instanceof Error ? err.message : "IndexedDB unavailable",
          };
        }
        const fresh = fallbackDefault();
        localStorage.setItem(`${LOCAL_FALLBACK_PREFIX}${mode}`, JSON.stringify(fresh));
        return {
          data: fresh,
          storageEngine: "localstorage",
          error: err instanceof Error ? err.message : "IndexedDB unavailable",
        };
      }
    } catch {
      // Ignore localStorage failure and use in-memory
    }

    const mem = memoryFallback.get(mode) ?? fallbackDefault();
    memoryFallback.set(mode, mem);
    return {
      data: mem,
      storageEngine: "memory",
      error: err instanceof Error ? err.message : "Persistent storage unavailable",
    };
  }
}

export async function saveModeState(
  mode: WorkspaceMode,
  state: ExpiloState
): Promise<{ ok: boolean; storageEngine: "indexeddb" | "localstorage" | "memory"; error?: string }> {
  try {
    await idbPut(mode, state);
    return { ok: true, storageEngine: "indexeddb" };
  } catch (err) {
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(`${LOCAL_FALLBACK_PREFIX}${mode}`, JSON.stringify(state));
        return {
          ok: true,
          storageEngine: "localstorage",
          error: err instanceof Error ? err.message : "IndexedDB write failed",
        };
      }
    } catch {
      // fall through
    }
    memoryFallback.set(mode, state);
    return {
      ok: false,
      storageEngine: "memory",
      error: err instanceof Error ? err.message : "Storage quota or permissions error",
    };
  }
}

export async function resetDemoState(now: Date = new Date()): Promise<ExpiloState> {
  const freshDemo = createDemoState(now);
  await saveModeState("demo", freshDemo);
  return freshDemo;
}

export async function clearWorkspaceState(): Promise<ExpiloState> {
  const nowIso = new Date().toISOString();
  const cleared: ExpiloState = {
    ...createEmptyState(),
    activity: [
      {
        id: `act_clear_${Date.now()}`,
        timestamp: nowIso,
        type: "data_cleared",
        title: "User inventory cleared",
        description: "All user medicines, tasks, and notifications in the private workspace were deleted.",
      },
    ],
  };
  await saveModeState("workspace", cleared);
  return cleared;
}

export async function getActiveModePreference(): Promise<WorkspaceMode> {
  try {
    if (typeof localStorage !== "undefined") {
      const val = localStorage.getItem("expilo_active_mode");
      if (val === "demo" || val === "workspace") return val;
    }
  } catch {
    // ignore
  }
  return "demo";
}

export function setActiveModePreference(mode: WorkspaceMode): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem("expilo_active_mode", mode);
    }
  } catch {
    // ignore
  }
}

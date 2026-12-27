export type DateVerificationStatus = "verified" | "needs_review" | "unreadable";

export type ExpiryPrecision = "day" | "month" | "unknown";

export type MedicineStatus =
  | "expired"
  | "expiring_soon"
  | "date_verified"
  | "needs_review"
  | "stock_unconfirmed"
  | "removed";

export type MedicineSource = "ocr" | "manual" | "demo";

export type MedicineCategory =
  | "Emergency"
  | "Pain & Fever"
  | "Allergy"
  | "First Aid"
  | "Digestive"
  | "Cold & Flu"
  | "Prescription"
  | "Other";

export interface MedicineItem {
  id: string;
  name: string;
  normalizedName: string;
  expiryDate: string | null; // ISO YYYY-MM-DD
  expiryPrecision: ExpiryPrecision;
  rawExpiryText: string;
  batchNumber?: string;
  quantity?: string;
  category?: MedicineCategory;
  purpose?: string;
  dateVerificationStatus: DateVerificationStatus;
  medicineStatus: MedicineStatus;
  stockConfirmed: boolean;
  lastStockConfirmedAt: string | null;
  archived?: boolean;
  removedReason?: "disposed" | "consumed" | "not_present" | "other";
  removedAt?: string | null;
  source: MedicineSource;
  ocrConfidence?: number;
  ocrRawText?: string;
  imagePreviewUrl?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type TaskType =
  | "confirm_date"
  | "confirm_stock"
  | "disposal_review"
  | "rescan_needed";

export type TaskStatus =
  | "pending"
  | "awaiting_confirmation"
  | "snoozed"
  | "completed"
  | "dismissed";

export type UrgencyLevel = "low" | "medium" | "high" | "critical";

export interface TaskReminderEntry {
  timestamp: string;
  message: string;
  channel: "in_app";
}

export interface TaskResolutionDetails {
  resolvedAt: string;
  action: string;
  note?: string;
}

export interface FollowUpTask {
  id: string;
  medicineId: string;
  medicineName: string;
  type: TaskType;
  title: string;
  reason: string;
  urgency: UrgencyLevel;
  status: TaskStatus;
  createdAt: string;
  dueAt: string;
  snoozedUntil?: string | null;
  snoozeCount: number;
  escalationLevel: number;
  reminderHistory: TaskReminderEntry[];
  resolutionDetails?: TaskResolutionDetails;
  updatedAt: string;
}

export type NotificationKind =
  | "upcoming_expiry"
  | "expired_review"
  | "stock_confirmation"
  | "pending_task"
  | "snoozed_reminder";

export interface InAppNotification {
  id: string;
  taskId?: string;
  medicineId?: string;
  kind: NotificationKind;
  title: string;
  message: string;
  urgency: UrgencyLevel;
  createdAt: string;
  readAt?: string | null;
  dismissedAt?: string | null;
  dedupeKey: string;
}

export type ActivityEventType =
  | "medicine_scanned"
  | "ocr_completed"
  | "date_ambiguity_detected"
  | "user_corrected_data"
  | "medicine_added"
  | "expiry_detected"
  | "stock_confirmation_requested"
  | "task_created"
  | "reminder_sent"
  | "task_snoozed"
  | "medicine_removed"
  | "disposal_completed"
  | "agent_cycle_run"
  | "demo_reset"
  | "data_cleared";

export interface ActivityEvent {
  id: string;
  timestamp: string;
  type: ActivityEventType;
  title: string;
  description: string;
  medicineId?: string;
  taskId?: string;
  metadata?: Record<string, string | number | boolean | null>;
}

export interface AgentDetectedIssue {
  medicineId: string;
  medicineName: string;
  issueType:
    | "expired_unconfirmed_stock"
    | "expired_confirmed_present"
    | "expiring_soon_unconfirmed_stock"
    | "expiring_soon_confirmed"
    | "unverified_date"
    | "stale_stock_confirmation"
    | "snoozed_task_due"
    | "overdue_unresolved_task";
  summary: string;
  urgency: UrgencyLevel;
}

export interface AgentDecision {
  ruleId: string;
  medicineId: string;
  medicineName: string;
  taskId?: string;
  actionType:
    | "request_date_confirmation"
    | "request_stock_confirmation"
    | "create_disposal_review"
    | "send_expiry_alert"
    | "wake_snoozed_task"
    | "escalate_pending_task"
    | "update_medicine_status"
    | "no_op";
  rationale: string;
  neededFromUser?: string;
}

export interface AgentToolExecution {
  tool:
    | "update_inventory_status"
    | "create_follow_up_task"
    | "schedule_reminder"
    | "wake_snoozed_task"
    | "escalate_task"
    | "record_activity_event";
  targetId: string;
  summary: string;
  applied: boolean;
}

export interface AgentRunRecord {
  id: string;
  timestamp: string;
  observeSummary: {
    totalMedicines: number;
    activeMedicines: number;
    expiredCount: number;
    expiringSoonCount: number;
    needsReviewCount: number;
    stockUnconfirmedCount: number;
    pendingTasksCount: number;
    snoozedTasksCount: number;
  };
  analyzeIssues: AgentDetectedIssue[];
  decisions: AgentDecision[];
  actionsExecuted: AgentToolExecution[];
  followThroughState: {
    unresolvedTaskCount: number;
    awaitingConfirmationCount: number;
    snoozedCount: number;
    wokenFromSnoozeCount: number;
    escalatedCount: number;
  };
  explain: {
    detected: string;
    selectedAction: string;
    executed: string;
    needsFromUser: string;
    remainsUnresolved: string;
  };
}

export interface AppSettings {
  warningWindowDays: number;
  urgentWindowDays: number;
  stockStaleDays: number;
  snoozeDefaultHours: number;
  reminderCooldownHours: number;
  maxEscalationLevel: number;
}

export type WorkspaceMode = "workspace" | "demo";

export interface ExpiloState {
  medicines: MedicineItem[];
  tasks: FollowUpTask[];
  notifications: InAppNotification[];
  activity: ActivityEvent[];
  agentRuns: AgentRunRecord[];
  settings: AppSettings;
  lastAgentRunAt: string | null;
}

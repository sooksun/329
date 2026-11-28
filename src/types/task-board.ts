export type TaskBoardItem = {
  id: string;
  code: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  committee_id: string;
  committeeName: string;
  ownerName: string | null;
  dueDateIso: string;
  reported_progress: number;
  verified_progress: number;
  evidenceCount: number;
  hasBudget: boolean;
  hasRisk: boolean;
};

export type TaskBoardFilters = {
  committee?: string;
  priority?: string;
  status?: string;
  search?: string;
};

/** สถานะที่เลิกให้เลือกแล้ว (2026-11-28) — บอร์ดแสดงคอลัมน์เหล่านี้เฉพาะเมื่อยังมีภารกิจเดิมค้างอยู่ */
export const LEGACY_TASK_STATUSES: readonly string[] = ["SUBMITTED", "REVISION_REQUIRED", "VERIFIED"];

export const TASK_BOARD_STATUSES = [
  "NOT_STARTED",
  "IN_PROGRESS",
  "SUBMITTED",
  "REVISION_REQUIRED",
  "VERIFIED",
  "DONE",
  "DELAYED"
] as const;

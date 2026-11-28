import type { Priority, TaskStatus } from "@prisma/client";
import { errors } from "./messages";
import { clampProgress, riskLevel } from "./utils";

export type WeightedItem = { weight: number; verified_progress: number };

export function weightedProgress(items: WeightedItem[]) {
  const active = items.filter((item) => item.weight > 0);
  const totalWeight = active.reduce((sum, item) => sum + item.weight, 0);
  if (!totalWeight) return 0;
  return clampProgress(
    active.reduce((sum, item) => sum + item.weight * clampProgress(item.verified_progress), 0) / totalWeight
  );
}

export function evidenceProgress(required: number, approved: number) {
  if (required <= 0) return 100;
  return clampProgress((approved / required) * 100);
}

export function autoDelayStatus(status: TaskStatus, dueDate: Date, now = new Date()): TaskStatus {
  if (["DONE", "VERIFIED"].includes(status)) return status;
  return dueDate.getTime() < now.getTime() ? "DELAYED" : status;
}

/** 0–100 และเป็นตัวเลขจริง — NaN (เช่น Number("abc")) ต้องไม่ผ่าน */
function isPercent(value: number) {
  return Number.isFinite(value) && value >= 0 && value <= 100;
}

export function validateSubtaskInput(input: {
  title: string;
  reported_progress: number;
  verified_progress: number;
}) {
  if (!input.title.trim()) throw new Error(errors.subtaskTitleRequired);
  if (!isPercent(input.reported_progress)) {
    throw new Error(errors.reportedProgressRange);
  }
  if (!isPercent(input.verified_progress)) {
    throw new Error(errors.verifiedProgressRange);
  }
  return true;
}

export function validateTaskInput(input: {
  owner_id?: string | null;
  priority: Priority;
  start_date: Date;
  due_date: Date;
  reported_progress: number;
  verified_progress: number;
  is_critical?: boolean;
}) {
  if (!input.owner_id) throw new Error(errors.taskOwnerRequired);
  if (input.start_date > input.due_date) throw new Error(errors.taskDateInvalid);
  if (input.is_critical && !input.due_date) throw new Error(errors.criticalTaskDueDate);
  if (!isPercent(input.reported_progress)) throw new Error(errors.reportedProgressRange);
  if (!isPercent(input.verified_progress)) throw new Error(errors.verifiedProgressRange);
  return true;
}

/** วิธีปิดงาน — ตรงกับ enum CompletionMode ใน Prisma */
export type TaskCompletionMode = "EVIDENCE" | "OWNER_CONFIRM";

export const completionModeLabels: Record<TaskCompletionMode, string> = {
  EVIDENCE: "ต้องมีหลักฐานและผ่านการตรวจ",
  OWNER_CONFIRM: "เจ้าของงานยืนยันว่าเสร็จ (ไม่ต้องแนบหลักฐาน)"
};

export function isCompletionMode(value: unknown): value is TaskCompletionMode {
  return value === "EVIDENCE" || value === "OWNER_CONFIRM";
}

export type TaskDoneInput = {
  /** มีหลักฐานแนบอย่างน้อย 1 รายการที่ไม่ถูกตีกลับ — ไม่ต้องรอผู้ตรวจอนุมัติหลักฐานก่อน */
  hasEvidence: boolean;
  hasReviewer: boolean;
  verified_progress: number;
  /** ไม่ระบุ = EVIDENCE (เกณฑ์เดิม) */
  completion_mode?: TaskCompletionMode;
  /** ผู้ที่กำลังปิดงานคือเจ้าของงาน (หรือผู้ดูแลโครงการ) — ใช้เฉพาะโหมด OWNER_CONFIRM */
  confirmedByOwner?: boolean;
};

export function canMarkDone(input: TaskDoneInput) {
  if (input.completion_mode === "OWNER_CONFIRM") return Boolean(input.confirmedByOwner);
  return (
    input.hasEvidence && input.hasReviewer && clampProgress(input.verified_progress) === 100
  );
}

/** รายการเงื่อนไขที่ยังไม่ครบก่อนปิดงาน DONE (ภารกิจหลัก) */
export function taskDoneBlockers(input: TaskDoneInput): string[] {
  if (input.completion_mode === "OWNER_CONFIRM") {
    return input.confirmedByOwner ? [] : ["งานนี้ปิดได้โดยเจ้าของงานเป็นผู้ยืนยันว่าเสร็จ"];
  }
  const blockers: string[] = [];
  if (!input.hasEvidence) blockers.push("ต้องมีหลักฐานแนบอย่างน้อย 1 รายการ (ที่ไม่ถูกตีกลับ)");
  if (!input.hasReviewer) blockers.push("ต้องระบุผู้ตรวจสอบ (reviewer) ของภารกิจ");
  if (clampProgress(input.verified_progress) !== 100) {
    blockers.push("ความคืบหน้าที่ตรวจแล้วต้องครบ 100%");
  }
  return blockers;
}

export function validateBudget(input: { amount: number; project_id?: string; task_id?: string | null; plan_id?: string | null }) {
  if (input.amount < 0) throw new Error(errors.budgetAmountNegative);
  if (!input.project_id || (!input.task_id && !input.plan_id)) throw new Error(errors.budgetLinkRequired);
  return true;
}

export function detectBudgetOverrun(actual: number, approved: number) {
  return actual > approved;
}

export function computeRisk(likelihood: number, impact: number) {
  const score = likelihood * impact;
  return { score, level: riskLevel(score) };
}

export function hasDependencyLoop(edges: Array<{ task_id: string; depends_on_id: string }>, next: { task_id: string; depends_on_id: string }) {
  const graph = new Map<string, string[]>();
  for (const edge of [...edges, next]) {
    graph.set(edge.task_id, [...(graph.get(edge.task_id) ?? []), edge.depends_on_id]);
  }
  const seen = new Set<string>();
  function visit(node: string): boolean {
    if (node === next.task_id && seen.size > 0) return true;
    if (seen.has(node)) return false;
    seen.add(node);
    return (graph.get(node) ?? []).some(visit);
  }
  return visit(next.depends_on_id);
}

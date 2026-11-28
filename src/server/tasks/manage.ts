import type { Priority } from "@prisma/client";
import { can, permissions } from "@/lib/rbac";
import { prisma } from "@/lib/prisma";
import { weightedProgress } from "@/lib/rules";
import type { CommitteeAccessContext } from "@/server/auth/committee-access";
import type { SessionUser } from "@/server/auth/session";

export const PRIORITIES: Priority[] = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];

const priorityBand: Record<Priority, string> = { CRITICAL: "P0", HIGH: "P1", MEDIUM: "P2", LOW: "P3" };

export function isPriority(value: unknown): value is Priority {
  return typeof value === "string" && (PRIORITIES as string[]).includes(value);
}

/**
 * เพิ่ม/ลบภารกิจ-งานย่อย และแก้โครงสร้างภารกิจ (รายละเอียด เกณฑ์ วิธีปิดงาน กำหนดเวลา เจ้าของงาน)
 * = ผู้ดูแลโครงการ หรือผู้มี task:manage (หัวหน้าคณะ/ผู้บันทึกข้อมูล) ที่เป็นสมาชิกคณะนั้น
 * เจ้าหน้าที่ทั่วไป (task:update-own) รายงานความคืบหน้าได้ แต่แก้โครงสร้างไม่ได้
 */
export function canManageTaskStructure(user: SessionUser, committeeId: string, access: CommitteeAccessContext) {
  if (access.isGlobalAdmin) return true;
  return access.committeeIds.includes(committeeId) && can(user.roles, permissions.taskManage);
}

/** โหมด "เจ้าของงานยืนยันว่าเสร็จ": ผู้ยืนยันต้องเป็นเจ้าของงานเอง หรือผู้ดูแลโครงการ */
export function canConfirmDoneAsOwner(user: SessionUser, task: { owner_id: string | null }, access: CommitteeAccessContext) {
  return access.isGlobalAdmin || (Boolean(task.owner_id) && task.owner_id === user.id);
}

/** รหัสภารกิจถัดไปของระดับความสำคัญนั้น เช่น P1-21 — code เป็น unique ทั้งระบบ (รวมที่ถูกลบแบบ soft delete) */
export async function nextTaskCode(priority: Priority) {
  const band = priorityBand[priority];
  const existing = await prisma.task.findMany({ where: { code: { startsWith: `${band}-` } }, select: { code: true } });
  const used = new Set(existing.map((task) => task.code));
  const max = existing.reduce((highest, task) => {
    const n = Number(task.code.slice(band.length + 1));
    return Number.isInteger(n) && n > highest ? n : highest;
  }, 0);
  let next = max + 1;
  while (used.has(`${band}-${String(next).padStart(2, "0")}`)) next += 1;
  return `${band}-${String(next).padStart(2, "0")}`;
}

/** รวม % จากงานย่อยขึ้นภารกิจ — ไม่มีงานย่อย = ไม่แตะค่าของภารกิจ */
export async function rollupTaskProgressFromSubtasks(taskId: string, userId: string) {
  const subtasks = await prisma.subtask.findMany({ where: { task_id: taskId, deleted_at: null } });
  if (!subtasks.length) return;

  const reported = weightedProgress(subtasks.map((s) => ({ weight: s.weight, verified_progress: s.reported_progress })));
  const verified = weightedProgress(subtasks.map((s) => ({ weight: s.weight, verified_progress: s.verified_progress })));

  await prisma.task.update({
    where: { id: taskId },
    data: { reported_progress: reported, verified_progress: verified, updated_by: userId }
  });
}

/** วันที่จาก input (YYYY-MM-DD หรือ ISO) — คืน null ถ้าอ่านไม่ได้ */
export function parseDateInput(value: unknown, endOfDay = false) {
  if (typeof value !== "string" || !value.trim()) return null;
  const text = value.trim();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(text) ? new Date(`${text}T${endOfDay ? "17" : "09"}:00:00+07:00`) : new Date(text);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function cleanText(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

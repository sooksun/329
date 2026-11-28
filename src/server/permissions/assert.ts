import { NextResponse } from "next/server";
import { can, permissions } from "@/lib/rbac";
import type { CommitteeAccessContext, TaskVisibilityFields } from "@/server/auth/committee-access";
import {
  canEditCommitteeSubtask,
  canEditCommitteeTask,
  canParticipateInCommitteeTask,
  canViewCommitteeTask,
  isGlobalTaskAdmin
} from "@/server/auth/committee-access";
import type { SessionUser } from "@/server/auth/session";

export function forbiddenResponse(message = "ไม่มีสิทธิ์ดำเนินการนี้") {
  return NextResponse.json({ error: message }, { status: 403 });
}

export function assertPermission(user: SessionUser, permission: string) {
  if (!can(user.roles, permission)) {
    return forbiddenResponse();
  }
  return null;
}

export function canUpdateTask(
  user: SessionUser,
  task: { committee_id: string; owner_id: string | null },
  access: CommitteeAccessContext
) {
  return canEditCommitteeTask(user, task, access);
}

/** แก้ไขงานย่อย: ผู้ที่แก้ภารกิจแม่ได้ หรือผู้รับผิดชอบงานย่อยนั้น */
export function canUpdateSubtask(
  user: SessionUser,
  task: { committee_id: string; owner_id: string | null },
  subtask: { owner_id: string | null },
  access: CommitteeAccessContext
) {
  return canEditCommitteeSubtask(user, task, subtask, access);
}

/** แสดงความคิดเห็นในภารกิจของคณะตนเองได้ แม้ไม่ใช่เจ้าของงาน */
export function canCommentOnTask(user: SessionUser, task: { committee_id: string }, access: CommitteeAccessContext) {
  return canParticipateInCommitteeTask(user, task, access);
}

export function canViewTask(user: SessionUser, task: TaskVisibilityFields, access: CommitteeAccessContext) {
  return canViewCommitteeTask(user, task, access);
}

/**
 * รับรองผล (verified_progress / สถานะ VERIFIED) ได้เฉพาะผู้ตรวจ — global admin ของโปรเจกต์,
 * ผู้มี evidence:review หรือผู้ตรวจที่กำหนดในภารกิจ (กันผู้แก้ทั่วไปปั๊ม 100 แล้วปิด DONE)
 */
export function canVerifyTask(
  user: SessionUser,
  task: { reviewer_id: string | null; owner_id: string | null },
  access: CommitteeAccessContext,
  extraOwnerIds: (string | null)[] = []
) {
  if (access.isGlobalAdmin) return true;
  // แยกหน้าที่: เจ้าของงาน (ภารกิจ/งานย่อย) รับรองผลงานตัวเองไม่ได้ แม้มีสิทธิ์ evidence:review
  if ([task.owner_id, ...extraOwnerIds].includes(user.id)) return false;
  return can(user.roles, permissions.evidenceReview) || user.id === task.reviewer_id;
}

/** อัปโหลดหลักฐาน: ผู้ที่แก้ภารกิจได้ หรือ (เมื่อแนบกับงานย่อย) ผู้รับผิดชอบงานย่อยนั้น */
export function canUploadEvidence(
  user: SessionUser,
  task: { committee_id: string; owner_id?: string | null },
  access: CommitteeAccessContext,
  subtask?: { owner_id?: string | null } | null
) {
  if (subtask) return canEditCommitteeSubtask(user, task, subtask, access);
  return canEditCommitteeTask(user, task, access);
}

/** ตรวจหลักฐานได้เมื่อมี evidence:review และอยู่ในคณะของหลักฐาน (หรือ global admin) */
export function canReviewEvidence(
  user: SessionUser,
  evidence: { committee_id: string },
  access: CommitteeAccessContext
) {
  if (!can(user.roles, permissions.evidenceReview)) return false;
  if (access.isGlobalAdmin) return true;
  return access.committeeIds.includes(evidence.committee_id);
}

export function canViewDashboard(user: SessionUser) {
  return can(user.roles, permissions.admin) || can(user.roles, permissions.dashboardView);
}

export function canDownloadFile(user: SessionUser) {
  return canViewDashboard(user);
}

export { isGlobalTaskAdmin };

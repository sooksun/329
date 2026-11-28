import { cache } from "react";
import { can, permissions } from "@/lib/rbac";
import type { SessionUser } from "@/server/auth/session";
import { prisma } from "@/lib/prisma";
import { userCanAccessProject } from "@/server/tenant/project-access";

export type CommitteeAccessContext = {
  committeeIds: string[];
  isGlobalAdmin: boolean;
  /** ผู้ใช้ของ context นี้ — ใช้กรอง "งานของตนเอง" ในฟังก์ชันที่ไม่ได้รับ user (เช่น filterTasksByCommitteeAccess) */
  userId?: string;
  /** เห็นทุกภารกิจในคณะของตนเอง (ผู้บันทึกข้อมูล/ผู้ตรวจหลักฐาน) — คนอื่นเห็นเฉพาะงานของตนเอง */
  seesWholeCommittee?: boolean;
};

/** ฟิลด์ของภารกิจที่ใช้ตัดสินว่าเป็น "งานของตนเอง" หรือไม่ */
export type TaskVisibilityFields = {
  committee_id: string;
  owner_id?: string | null;
  reviewer_id?: string | null;
  subtasks?: Array<{ owner_id?: string | null }>;
};

/** บทบาทที่ต้องเห็นทั้งคณะจึงจะทำหน้าที่ได้: ผู้บันทึกข้อมูล (ลงข้อมูลแทนเจ้าของงาน) และผู้ตรวจหลักฐาน */
export function canSeeWholeCommittee(user: SessionUser) {
  return can(user.roles, permissions.taskEditCommittee) || can(user.roles, permissions.evidenceReview);
}

/** งานของตนเอง = เป็นเจ้าของงาน, เป็นผู้ตรวจของภารกิจ หรือรับผิดชอบงานย่อยอย่างน้อย 1 งานในภารกิจนั้น */
function isOwnTask(task: TaskVisibilityFields, userId: string | undefined) {
  if (!userId) return false;
  return (
    task.owner_id === userId ||
    task.reviewer_id === userId ||
    (task.subtasks ?? []).some((subtask) => subtask.owner_id === userId)
  );
}

function canSeeTask(task: TaskVisibilityFields, access: CommitteeAccessContext, userId: string | undefined, wholeCommittee: boolean) {
  if (access.isGlobalAdmin) return true;
  if (!access.committeeIds.includes(task.committee_id)) return false;
  return wholeCommittee || isOwnTask(task, userId);
}

export const getUserCommitteeIds = cache(async (userId: string, projectId?: string) => {
  const links = await prisma.committeeMember.findMany({
    where: {
      user_id: userId,
      ...(projectId ? { committee: { project_id: projectId } } : {})
    },
    select: { committee_id: true }
  });
  return links.map((link) => link.committee_id);
});

export async function getCommitteeAccessContext(user: SessionUser, projectId: string): Promise<CommitteeAccessContext> {
  const committeeIds = await getUserCommitteeIds(user.id, projectId);
  // global admin มีผลเฉพาะโปรเจกต์ที่ตนเข้าถึงได้ — กัน Director องค์กร A แก้ข้อมูลองค์กร B ด้วย id
  const isGlobalAdmin = isGlobalTaskAdmin(user) && (await userCanAccessProject(user, projectId));
  return { committeeIds, isGlobalAdmin, userId: user.id, seesWholeCommittee: canSeeWholeCommittee(user) };
}

/** Super Admin, ประธานโครงการ, เลขานุการ — เห็นและแก้ไขได้ทุกคณะ */
export function isGlobalTaskAdmin(user: SessionUser) {
  return (
    can(user.roles, permissions.admin) ||
    user.roles.includes("Project Director") ||
    user.roles.includes("Project Secretary")
  );
}

/**
 * เห็นภารกิจได้เมื่อ: เป็นผู้ดูแลโครงการ (ทุกคณะ) · เป็นผู้บันทึกข้อมูล/ผู้ตรวจหลักฐานของคณะนั้น (ทั้งคณะ)
 * · หรือเป็น "งานของตนเอง" ในคณะของตน — ผู้ใช้ทั่วไปและหัวหน้าคณะไม่เห็นงานของคนอื่น
 */
export function canViewCommitteeTask(user: SessionUser, task: TaskVisibilityFields, access: CommitteeAccessContext) {
  return canSeeTask(task, access, user.id, access.seesWholeCommittee ?? canSeeWholeCommittee(user));
}

/**
 * ร่วมงานในภารกิจของคณะตนเองได้ (เช่น แสดงความคิดเห็น) — อยู่ในคณะของงานและมีสิทธิ์ทำงาน
 * ไม่ได้แปลว่าแก้ไขภารกิจได้ ดู canEditCommitteeTask
 */
export function canParticipateInCommitteeTask(
  user: SessionUser,
  task: { committee_id: string },
  access: CommitteeAccessContext
) {
  if (access.isGlobalAdmin) return true;
  if (!access.committeeIds.includes(task.committee_id)) return false;
  return can(user.roles, permissions.taskManage) || can(user.roles, permissions.taskUpdateOwn);
}

/**
 * แก้ไขภารกิจได้เฉพาะ "ของตนเอง":
 * - ผู้ดูแลโครงการ (Super Admin/Director/Secretary) แก้ได้ทุกภารกิจ
 * - ผู้บันทึกข้อมูล (task:edit-committee) แก้ได้ทุกภารกิจในคณะของตนเอง
 * - หัวหน้าคณะ (task:manage) และผู้ใช้ทั่วไป (task:update-own) แก้ได้เฉพาะภารกิจที่ตนเองเป็นเจ้าของงาน
 */
export function canEditCommitteeTask(
  user: SessionUser,
  task: { committee_id: string; owner_id?: string | null },
  access: CommitteeAccessContext
) {
  if (access.isGlobalAdmin) return true;
  if (!access.committeeIds.includes(task.committee_id)) return false;
  if (can(user.roles, permissions.taskEditCommittee)) return true;
  return canWorkOnTasks(user) && Boolean(task.owner_id) && task.owner_id === user.id;
}

/** มีบทบาทที่ทำงานกับภารกิจได้ (หัวหน้าคณะ หรือเจ้าหน้าที่) — ยังต้องเป็นเจ้าของงานนั้นด้วยจึงแก้ได้ */
function canWorkOnTasks(user: SessionUser) {
  return can(user.roles, permissions.taskManage) || can(user.roles, permissions.taskUpdateOwn);
}

/** แก้ไขงานย่อยได้เมื่อแก้ภารกิจแม่ได้ หรือเป็นผู้รับผิดชอบงานย่อยนั้นเอง (ในคณะของตนเอง) */
export function canEditCommitteeSubtask(
  user: SessionUser,
  task: { committee_id: string; owner_id?: string | null },
  subtask: { owner_id?: string | null },
  access: CommitteeAccessContext
) {
  if (canEditCommitteeTask(user, task, access)) return true;
  if (!access.committeeIds.includes(task.committee_id)) return false;
  return canWorkOnTasks(user) && Boolean(subtask.owner_id) && subtask.owner_id === user.id;
}

/** กรองรายการภารกิจให้เหลือเฉพาะที่ผู้ใช้ของ context เห็นได้ (กติกาเดียวกับ canViewCommitteeTask) */
export function filterTasksByCommitteeAccess<T extends TaskVisibilityFields>(tasks: T[], access: CommitteeAccessContext) {
  if (access.isGlobalAdmin) return tasks;
  return tasks.filter((task) => canSeeTask(task, access, access.userId, access.seesWholeCommittee ?? false));
}

export function filterCommitteesByAccess<T extends { id: string }>(committees: T[], access: CommitteeAccessContext) {
  if (access.isGlobalAdmin) return committees;
  return committees.filter((committee) => access.committeeIds.includes(committee.id));
}

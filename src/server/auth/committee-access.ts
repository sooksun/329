import { cache } from "react";
import { can, permissions } from "@/lib/rbac";
import type { SessionUser } from "@/server/auth/session";
import { prisma } from "@/lib/prisma";
import { userCanAccessProject } from "@/server/tenant/project-access";

export type CommitteeAccessContext = {
  committeeIds: string[];
  isGlobalAdmin: boolean;
};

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
  return { committeeIds, isGlobalAdmin };
}

/** Super Admin, ประธานโครงการ, เลขานุการ — เห็นและแก้ไขได้ทุกคณะ */
export function isGlobalTaskAdmin(user: SessionUser) {
  return (
    can(user.roles, permissions.admin) ||
    user.roles.includes("Project Director") ||
    user.roles.includes("Project Secretary")
  );
}

export function canViewCommitteeTask(
  user: SessionUser,
  task: { committee_id: string },
  access: CommitteeAccessContext
) {
  if (access.isGlobalAdmin) return true;
  return access.committeeIds.includes(task.committee_id);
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

export function filterTasksByCommitteeAccess<T extends { committee_id: string }>(
  tasks: T[],
  access: CommitteeAccessContext
) {
  if (access.isGlobalAdmin) return tasks;
  return tasks.filter((task) => access.committeeIds.includes(task.committee_id));
}

export function filterCommitteesByAccess<T extends { id: string }>(committees: T[], access: CommitteeAccessContext) {
  if (access.isGlobalAdmin) return committees;
  return committees.filter((committee) => access.committeeIds.includes(committee.id));
}

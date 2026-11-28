import { NextResponse } from "next/server";
import type { TaskStatus } from "@prisma/client";
import { can, permissions } from "@/lib/rbac";
import { errors } from "@/lib/messages";
import { prisma } from "@/lib/prisma";
import { validateSubtaskInput } from "@/lib/rules";
import { invalidateProjectCache } from "@/server/cache/invalidate";
import { getCommitteeAccessContext } from "@/server/auth/committee-access";
import { requireApiSession } from "@/server/auth/session";
import { canUpdateSubtask, canVerifyTask, forbiddenResponse } from "@/server/permissions/assert";
import { canManageTaskStructure, rollupTaskProgressFromSubtasks } from "@/server/tasks/manage";

const taskStatuses = new Set<TaskStatus>(["NOT_STARTED", "IN_PROGRESS", "SUBMITTED", "REVISION_REQUIRED", "VERIFIED", "DONE", "DELAYED"]);

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  const subtask = await prisma.subtask.findFirst({
    where: { id, deleted_at: null },
    include: { task: true }
  });
  if (!subtask || subtask.task.deleted_at) {
    return NextResponse.json({ error: errors.subtaskNotFound }, { status: 404 });
  }
  const access = await getCommitteeAccessContext(auth.user, subtask.task.project_id);
  if (!canUpdateSubtask(auth.user, subtask.task, subtask, access)) {
    return forbiddenResponse(errors.subtaskEditCommitteeOnly);
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: errors.dataInvalid }, { status: 400 });
  }
  const title = String(body.title ?? subtask.title).trim();
  const notes = body.notes === undefined ? subtask.notes : String(body.notes ?? "").trim() || null;
  const nextStatus = String(body.status ?? subtask.status) as TaskStatus;
  const reportedProgress = Number(body.reported_progress ?? subtask.reported_progress);
  // verified_progress ของงานย่อยถูก roll-up ขึ้นภารกิจ → ต้องเป็นผู้ตรวจเท่านั้น (เหมือน PATCH /api/tasks/[id])
  const canVerify = canVerifyTask(auth.user, subtask.task, access, [subtask.owner_id]);
  const verifiedProgress = canVerify
    ? Number(body.verified_progress ?? subtask.verified_progress)
    : subtask.verified_progress;

  if (!taskStatuses.has(nextStatus)) {
    return NextResponse.json({ error: errors.statusInvalid }, { status: 400 });
  }
  if (body.needs_evidence !== undefined && typeof body.needs_evidence !== "boolean") {
    return NextResponse.json({ error: errors.dataInvalid }, { status: 400 });
  }
  const needsEvidence: boolean = body.needs_evidence ?? subtask.needs_evidence;
  if (nextStatus === "VERIFIED" && subtask.status !== "VERIFIED" && !canVerify) {
    return forbiddenResponse(errors.verifyReviewerOnly);
  }

  try {
    validateSubtaskInput({ title, reported_progress: reportedProgress, verified_progress: verifiedProgress });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : errors.dataInvalid }, { status: 400 });
  }

  const updateData: {
    title: string;
    notes: string | null;
    needs_evidence: boolean;
    status: TaskStatus;
    reported_progress: number;
    verified_progress: number;
    updated_by: string;
    owner_id?: string | null;
  } = {
    title,
    notes,
    needs_evidence: needsEvidence,
    status: nextStatus,
    reported_progress: reportedProgress,
    verified_progress: verifiedProgress,
    updated_by: auth.user.id
  };

  if (body.owner_id !== undefined) {
    const canAssign =
      access.isGlobalAdmin ||
      can(auth.user.roles, permissions.taskManage) ||
      can(auth.user.roles, permissions.admin);
    if (!canAssign) {
      return forbiddenResponse("ไม่มีสิทธิ์กำหนดผู้รับผิดชอบงานย่อย");
    }
    const nextOwner =
      body.owner_id === null || body.owner_id === "" ? null : String(body.owner_id);
    if (nextOwner) {
      const member = await prisma.committeeMember.findFirst({
        where: { committee_id: subtask.task.committee_id, user_id: nextOwner }
      });
      if (!member && !access.isGlobalAdmin) {
        return NextResponse.json({ error: "ผู้รับผิดชอบต้องอยู่ในคณะกรรมการของงานนี้" }, { status: 400 });
      }
    }
    updateData.owner_id = nextOwner;
  }

  const updated = await prisma.subtask.update({
    where: { id },
    data: updateData
  });

  await rollupTaskProgressFromSubtasks(subtask.task_id, auth.user.id);

  await prisma.auditLog.create({
    data: {
      project_id: subtask.task.project_id,
      user_id: auth.user.id,
      action: "Update subtask",
      entity_type: "Subtask",
      entity_id: id,
      old_value: JSON.stringify(subtask),
      new_value: JSON.stringify(updated)
    }
  });

  await invalidateProjectCache(subtask.task.project_id);
  return NextResponse.json(updated);
}

/** ลบงานย่อย (soft delete) แล้วคำนวณ % ของภารกิจใหม่ */
export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  const subtask = await prisma.subtask.findFirst({ where: { id, deleted_at: null }, include: { task: true } });
  if (!subtask || subtask.task.deleted_at) {
    return NextResponse.json({ error: errors.subtaskNotFound }, { status: 404 });
  }
  const access = await getCommitteeAccessContext(auth.user, subtask.task.project_id);
  if (!canManageTaskStructure(auth.user, subtask.task.committee_id, access)) {
    return forbiddenResponse("คุณไม่มีสิทธิ์ลบงานย่อยนี้ (เฉพาะหัวหน้าคณะหรือผู้ดูแลโครงการ)");
  }

  await prisma.subtask.update({ where: { id }, data: { deleted_at: new Date(), updated_by: auth.user.id } });
  await rollupTaskProgressFromSubtasks(subtask.task_id, auth.user.id);
  await prisma.auditLog.create({
    data: {
      project_id: subtask.task.project_id,
      user_id: auth.user.id,
      action: "Delete subtask",
      entity_type: "Subtask",
      entity_id: id,
      old_value: JSON.stringify({ title: subtask.title, task_id: subtask.task_id })
    }
  });
  await invalidateProjectCache(subtask.task.project_id);
  return NextResponse.json({ ok: true });
}

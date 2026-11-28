import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errors } from "@/lib/messages";
import { canMarkDone, isCompletionMode, validateTaskInput } from "@/lib/rules";
import type { CompletionMode, Priority, TaskStatus } from "@prisma/client";
import { invalidateProjectCache } from "@/server/cache/invalidate";
import { getCommitteeAccessContext } from "@/server/auth/committee-access";
import { requireApiSession } from "@/server/auth/session";
import { canUpdateTask, canVerifyTask, forbiddenResponse } from "@/server/permissions/assert";
import { canConfirmDoneAsOwner, canManageTask, canManageTaskStructure, cleanText, isPriority, parseDateInput } from "@/server/tasks/manage";

const taskStatuses = new Set<TaskStatus>(["NOT_STARTED", "IN_PROGRESS", "SUBMITTED", "REVISION_REQUIRED", "VERIFIED", "DONE", "DELAYED"]);

/** ฟิลด์โครงสร้างของภารกิจ — แก้ได้เฉพาะผู้ดูแลโครงการ/หัวหน้าคณะ (canManageTaskStructure) */
const STRUCTURE_FIELDS = ["description", "success_criteria", "completion_mode", "priority", "start_date", "due_date", "owner_id"] as const;

export async function PATCH(request: Request) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;
  const { user } = auth;

  const id = new URL(request.url).pathname.split("/").pop();
  if (!id) return NextResponse.json({ error: errors.taskIdRequired }, { status: 400 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: errors.dataInvalid }, { status: 400 });
  }
  const task = await prisma.task.findUnique({ where: { id }, include: { evidence: true } });
  if (!task || task.deleted_at) return NextResponse.json({ error: errors.taskNotFound }, { status: 404 });
  const access = await getCommitteeAccessContext(user, task.project_id);
  if (!canUpdateTask(user, task, access)) {
    return forbiddenResponse(errors.taskEditCommitteeOnly);
  }

  // ---- ฟิลด์โครงสร้าง (ส่งมาเฉพาะจากหน้าจัดการภารกิจ) ----
  const structure: {
    description?: string | null;
    success_criteria?: string;
    completion_mode?: CompletionMode;
    priority?: Priority;
    is_critical?: boolean;
    start_date?: Date;
    due_date?: Date;
    owner_id?: string;
  } = {};
  const wantsStructure = STRUCTURE_FIELDS.some((field) => body[field] !== undefined);
  if (wantsStructure) {
    if (!canManageTaskStructure(user, task.committee_id, access)) {
      return forbiddenResponse("คุณไม่มีสิทธิ์แก้รายละเอียดของภารกิจนี้ (เฉพาะหัวหน้าคณะที่เป็นเจ้าของงาน หรือผู้ดูแลโครงการ)");
    }
    if (body.description !== undefined) structure.description = cleanText(body.description, 5000) || null;
    if (body.success_criteria !== undefined) {
      const criteria = cleanText(body.success_criteria, 5000);
      if (!criteria) return NextResponse.json({ error: "กรุณาระบุเกณฑ์ความสำเร็จ" }, { status: 400 });
      structure.success_criteria = criteria;
    }
    if (body.completion_mode !== undefined) {
      if (!isCompletionMode(body.completion_mode)) return NextResponse.json({ error: errors.dataInvalid }, { status: 400 });
      structure.completion_mode = body.completion_mode;
    }
    if (body.priority !== undefined) {
      if (!isPriority(body.priority)) return NextResponse.json({ error: errors.dataInvalid }, { status: 400 });
      structure.priority = body.priority;
      structure.is_critical = body.priority === "CRITICAL";
    }
    if (body.start_date !== undefined) {
      const start = parseDateInput(body.start_date);
      if (!start) return NextResponse.json({ error: "วันเริ่มไม่ถูกต้อง" }, { status: 400 });
      structure.start_date = start;
    }
    if (body.due_date !== undefined) {
      const due = parseDateInput(body.due_date, true);
      if (!due) return NextResponse.json({ error: "กำหนดส่งไม่ถูกต้อง" }, { status: 400 });
      structure.due_date = due;
    }
    if (body.owner_id !== undefined) {
      const ownerId = cleanText(body.owner_id, 64);
      if (!ownerId) return NextResponse.json({ error: errors.taskOwnerRequired }, { status: 400 });
      const member = await prisma.committeeMember.findFirst({ where: { committee_id: task.committee_id, user_id: ownerId } });
      if (!member && !access.isGlobalAdmin) {
        return NextResponse.json({ error: "เจ้าของงานต้องอยู่ในคณะกรรมการของงานนี้" }, { status: 400 });
      }
      structure.owner_id = ownerId;
    }
  }

  const completionMode = structure.completion_mode ?? task.completion_mode;
  const ownerId = structure.owner_id ?? task.owner_id;
  const nextStatus = String(body.status ?? task.status) as TaskStatus;
  let reportedProgress = Number(body.reported_progress ?? task.reported_progress);
  // verified_progress เป็นค่าที่ "ผู้ตรวจ" รับรอง — ผู้แก้ทั่วไปตั้งเองไม่ได้ (กันปั๊ม 100 แล้วปิด DONE)
  const canSetVerified = canVerifyTask(user, task, access);
  let verifiedProgress = canSetVerified ? Number(body.verified_progress ?? task.verified_progress) : task.verified_progress;
  const title = String(body.title ?? task.title).trim();

  if (!title) return NextResponse.json({ error: errors.taskTitleRequired }, { status: 400 });
  if (!taskStatuses.has(nextStatus)) return NextResponse.json({ error: errors.taskStatusInvalid }, { status: 400 });
  if (nextStatus === "VERIFIED" && task.status !== "VERIFIED" && !canSetVerified) {
    return forbiddenResponse(errors.verifyReviewerOnly);
  }

  const closingNow = nextStatus === "DONE" && task.status !== "DONE";
  if (nextStatus === "DONE") {
    const confirmedByOwner = canConfirmDoneAsOwner(user, { owner_id: ownerId }, access);
    const allowed = canMarkDone({
      hasEvidence: task.evidence.some((e) => !e.deleted_at && e.status !== "REJECTED"),
      hasReviewer: Boolean(task.reviewer_id),
      verified_progress: verifiedProgress,
      completion_mode: completionMode,
      // งานที่ปิดไปแล้วและไม่ได้เปลี่ยนสถานะ (เช่น แค่แก้ชื่อ) ไม่ต้องยืนยันซ้ำ
      confirmedByOwner: confirmedByOwner || !closingNow
    });
    if (!allowed) {
      const message =
        completionMode === "OWNER_CONFIRM" ? "งานนี้ต้องให้เจ้าของงานเป็นผู้ยืนยันว่าเสร็จ" : errors.taskCannotDone;
      return NextResponse.json({ error: message }, { status: completionMode === "OWNER_CONFIRM" ? 403 : 409 });
    }
    // เจ้าของงานยืนยันว่าเสร็จ = ความคืบหน้าครบ 100% โดยไม่ผ่านผู้ตรวจ (ตามวิธีปิดงานที่ตั้งไว้)
    if (closingNow && completionMode === "OWNER_CONFIRM") {
      reportedProgress = 100;
      verifiedProgress = 100;
    }
  }

  try {
    validateTaskInput({
      owner_id: ownerId,
      priority: (structure.priority ?? task.priority) as Priority,
      start_date: structure.start_date ?? task.start_date,
      due_date: structure.due_date ?? task.due_date,
      reported_progress: reportedProgress,
      verified_progress: verifiedProgress,
      is_critical: structure.is_critical ?? task.is_critical
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : errors.taskInputInvalid }, { status: 400 });
  }
  const updated = await prisma.task.update({
    where: { id },
    data: {
      ...structure,
      title,
      status: nextStatus,
      reported_progress: reportedProgress,
      verified_progress: verifiedProgress,
      updated_by: user.id
    }
  });
  // เจ้าของงานยืนยันว่าเสร็จทั้งภารกิจ → งานย่อยที่ค้างถือว่าเสร็จด้วย
  // (ไม่อย่างนั้นการแก้งานย่อยครั้งถัดไปจะ roll-up % ของภารกิจที่ปิดแล้วกลับลงมา)
  if (closingNow && completionMode === "OWNER_CONFIRM") {
    await prisma.subtask.updateMany({
      where: { task_id: id, deleted_at: null, status: { not: "DONE" } },
      data: { status: "DONE", reported_progress: 100, verified_progress: 100, updated_by: user.id }
    });
  }
  await prisma.auditLog.create({
    data: {
      project_id: task.project_id,
      user_id: user.id,
      action: closingNow && completionMode === "OWNER_CONFIRM" ? "Confirm task done (owner)" : "Update task",
      entity_type: "Task",
      entity_id: id,
      old_value: JSON.stringify(task),
      new_value: JSON.stringify(updated)
    }
  });
  await invalidateProjectCache(task.project_id);
  return NextResponse.json(updated);
}

/** ลบภารกิจ (soft delete) พร้อมงานย่อย — หลักฐาน/ความคิดเห็น/งบที่ผูกไว้ยังอยู่ในฐานข้อมูล */
export async function DELETE(request: Request) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;
  const { user } = auth;

  const id = new URL(request.url).pathname.split("/").pop();
  if (!id) return NextResponse.json({ error: errors.taskIdRequired }, { status: 400 });
  const task = await prisma.task.findUnique({
    where: { id },
    select: {
      id: true,
      code: true,
      title: true,
      project_id: true,
      committee_id: true,
      owner_id: true,
      deleted_at: true,
      _count: { select: { subtasks: true } }
    }
  });
  if (!task || task.deleted_at) return NextResponse.json({ error: errors.taskNotFound }, { status: 404 });
  const access = await getCommitteeAccessContext(user, task.project_id);
  if (!canManageTask(user, task, access)) {
    return forbiddenResponse("คุณไม่มีสิทธิ์ลบภารกิจนี้ (หัวหน้าคณะลบได้เฉพาะภารกิจของตนเอง)");
  }

  const now = new Date();
  await prisma.$transaction([
    prisma.subtask.updateMany({ where: { task_id: id, deleted_at: null }, data: { deleted_at: now, updated_by: user.id } }),
    // ความสัมพันธ์ก่อน-หลังของงานที่ถูกลบไม่มีความหมายแล้ว — ลบทิ้งกันงานอื่นค้าง "รองานนี้"
    prisma.taskDependency.deleteMany({ where: { OR: [{ task_id: id }, { depends_on_id: id }] } }),
    prisma.task.update({ where: { id }, data: { deleted_at: now, updated_by: user.id } }),
    prisma.auditLog.create({
      data: {
        project_id: task.project_id,
        user_id: user.id,
        action: "Delete task",
        entity_type: "Task",
        entity_id: id,
        old_value: JSON.stringify({ code: task.code, title: task.title, subtasks: task._count.subtasks })
      }
    })
  ]);
  await invalidateProjectCache(task.project_id);
  return NextResponse.json({ ok: true });
}

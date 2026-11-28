import { NextResponse } from "next/server";
import { errors } from "@/lib/messages";
import { prisma } from "@/lib/prisma";
import { isCompletionMode } from "@/lib/rules";
import { invalidateProjectCache } from "@/server/cache/invalidate";
import { getCommitteeAccessContext } from "@/server/auth/committee-access";
import { requireApiSession } from "@/server/auth/session";
import { forbiddenResponse } from "@/server/permissions/assert";
import { canManageTaskStructure, cleanText, isPriority, nextTaskCode, parseDateInput } from "@/server/tasks/manage";
import { getActiveProjectForUser } from "@/server/tenant/project-access";

const MAX_SUBTASKS = 50;

/** เพิ่มภารกิจใหม่ในคณะที่ผู้ใช้จัดการได้ */
export async function POST(request: Request) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;
  const { user } = auth;

  const project = await getActiveProjectForUser(user);
  if (!project) return NextResponse.json({ error: errors.noActiveProject }, { status: 404 });

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: errors.dataInvalid }, { status: 400 });

  const committeeId = cleanText(body.committee_id, 64);
  const committee = await prisma.committee.findFirst({
    where: { id: committeeId, project_id: project.id, deleted_at: null },
    select: {
      id: true,
      plans: { where: { deleted_at: null }, orderBy: { created_at: "asc" }, take: 1, select: { id: true } },
      members: { select: { user_id: true, position: true } }
    }
  });
  if (!committee) return NextResponse.json({ error: "ไม่พบคณะกรรมการที่เลือก" }, { status: 400 });

  const access = await getCommitteeAccessContext(user, project.id);
  if (!canManageTaskStructure(user, committee.id, access)) {
    return forbiddenResponse("คุณไม่มีสิทธิ์เพิ่มภารกิจในคณะนี้");
  }
  const plan = committee.plans[0];
  if (!plan) return NextResponse.json({ error: "คณะนี้ยังไม่มีแผนงาน — ติดต่อผู้ดูแลระบบ" }, { status: 409 });

  const title = cleanText(body.title, 191);
  if (!title) return NextResponse.json({ error: errors.taskTitleRequired }, { status: 400 });
  const priority = isPriority(body.priority) ? body.priority : "MEDIUM";
  const completionMode = isCompletionMode(body.completion_mode) ? body.completion_mode : "EVIDENCE";
  const start = parseDateInput(body.start_date);
  const due = parseDateInput(body.due_date, true);
  if (!start || !due) return NextResponse.json({ error: "กรุณาระบุวันเริ่มและกำหนดส่ง" }, { status: 400 });
  if (start > due) return NextResponse.json({ error: errors.taskDateInvalid }, { status: 400 });

  // เจ้าของงาน: ที่ระบุมา (ต้องอยู่ในคณะ) → หัวหน้าคณะ → ผู้สร้าง
  const memberIds = new Set(committee.members.map((member) => member.user_id));
  const requestedOwner = cleanText(body.owner_id, 64);
  if (requestedOwner && !memberIds.has(requestedOwner) && !access.isGlobalAdmin) {
    return NextResponse.json({ error: "เจ้าของงานต้องอยู่ในคณะกรรมการของงานนี้" }, { status: 400 });
  }
  const head = committee.members.find((member) => member.position.startsWith("หัวหน้า"));
  const ownerId = requestedOwner || head?.user_id || user.id;

  // ผู้ตรวจ: ใช้คนเดียวกับภารกิจอื่นของคณะ (ถ้ามี) — โหมดหลักฐานต้องมีผู้ตรวจจึงปิดงานได้
  const sibling = await prisma.task.findFirst({
    where: { committee_id: committee.id, deleted_at: null, reviewer_id: { not: null } },
    select: { reviewer_id: true }
  });

  const description = cleanText(body.description, 5000) || null;
  const successCriteria =
    cleanText(body.success_criteria, 5000) ||
    (completionMode === "OWNER_CONFIRM" ? "เจ้าของงานยืนยันว่าเสร็จ" : "สำเร็จเมื่อดำเนินงานครบและมีหลักฐาน");
  const subtaskTitles: string[] = Array.isArray(body.subtasks)
    ? body.subtasks
        .map((value: unknown) => cleanText(value, 191))
        .filter(Boolean)
        .slice(0, MAX_SUBTASKS)
    : [];

  // code เป็น unique → ถ้าชนกันเพราะมีคนสร้างพร้อมกัน ลองรหัสถัดไปอีกไม่กี่ครั้ง
  let created = null;
  for (let attempt = 0; attempt < 3 && !created; attempt++) {
    const code = await nextTaskCode(priority);
    try {
      created = await prisma.$transaction(async (tx) => {
        const task = await tx.task.create({
          data: {
            project_id: project.id,
            committee_id: committee.id,
            plan_id: plan.id,
            code,
            title,
            description,
            success_criteria: successCriteria,
            completion_mode: completionMode,
            status: "NOT_STARTED",
            priority,
            start_date: start,
            due_date: due,
            owner_id: ownerId,
            reviewer_id: sibling?.reviewer_id ?? null,
            is_critical: priority === "CRITICAL",
            weight: priority === "CRITICAL" ? 2 : 1,
            created_by: user.id
          }
        });
        if (subtaskTitles.length) {
          await tx.subtask.createMany({
            data: subtaskTitles.map((subtaskTitle) => ({ task_id: task.id, title: subtaskTitle, status: "NOT_STARTED" as const, created_by: user.id }))
          });
        }
        await tx.auditLog.create({
          data: {
            project_id: project.id,
            user_id: user.id,
            action: "Create task",
            entity_type: "Task",
            entity_id: task.id,
            new_value: JSON.stringify({ ...task, subtasks: subtaskTitles })
          }
        });
        return task;
      });
    } catch (error) {
      const duplicateCode = typeof error === "object" && error !== null && (error as { code?: string }).code === "P2002";
      if (!duplicateCode || attempt === 2) throw error;
    }
  }

  await invalidateProjectCache(project.id);
  return NextResponse.json(created, { status: 201 });
}

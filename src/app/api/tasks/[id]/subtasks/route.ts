import { NextResponse } from "next/server";
import { errors } from "@/lib/messages";
import { prisma } from "@/lib/prisma";
import { invalidateProjectCache } from "@/server/cache/invalidate";
import { getCommitteeAccessContext } from "@/server/auth/committee-access";
import { requireApiSession } from "@/server/auth/session";
import { forbiddenResponse } from "@/server/permissions/assert";
import { canManageTaskStructure, cleanText, rollupTaskProgressFromSubtasks } from "@/server/tasks/manage";

/** เพิ่มงานย่อยให้ภารกิจ */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;
  const { user } = auth;

  const { id } = await context.params;
  const task = await prisma.task.findUnique({ where: { id }, select: { id: true, project_id: true, committee_id: true, deleted_at: true } });
  if (!task || task.deleted_at) return NextResponse.json({ error: errors.taskNotFound }, { status: 404 });
  const access = await getCommitteeAccessContext(user, task.project_id);
  if (!canManageTaskStructure(user, task.committee_id, access)) {
    return forbiddenResponse("คุณไม่มีสิทธิ์เพิ่มงานย่อยของภารกิจนี้ (เฉพาะหัวหน้าคณะหรือผู้ดูแลโครงการ)");
  }

  const body = await request.json().catch(() => null);
  const title = cleanText(body?.title, 191);
  if (!title) return NextResponse.json({ error: errors.subtaskTitleRequired }, { status: 400 });

  const subtask = await prisma.subtask.create({
    data: { task_id: task.id, title, notes: cleanText(body?.notes, 5000) || null, status: "NOT_STARTED", created_by: user.id }
  });
  // งานย่อยใหม่ 0% → % ของภารกิจต้องคำนวณใหม่
  await rollupTaskProgressFromSubtasks(task.id, user.id);
  await prisma.auditLog.create({
    data: {
      project_id: task.project_id,
      user_id: user.id,
      action: "Create subtask",
      entity_type: "Subtask",
      entity_id: subtask.id,
      new_value: JSON.stringify(subtask)
    }
  });
  await invalidateProjectCache(task.project_id);
  return NextResponse.json(subtask, { status: 201 });
}

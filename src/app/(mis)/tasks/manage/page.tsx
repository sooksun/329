import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { PageHeader, PageLink, PageStack } from "@/components/page/page-layout";
import { TaskManager, type ManagedCommittee, type ManagedTask } from "@/components/tasks/task-manager";
import { Card } from "@/components/ui";
import { authOptions } from "@/lib/auth";
import { formatThaiDateShort, toDateOnlyIso } from "@/lib/format-date";
import { prisma } from "@/lib/prisma";
import { filterCommitteesByAccess, filterTasksByCommitteeAccess, getCommitteeAccessContext } from "@/server/auth/committee-access";
import { getSessionUser } from "@/server/auth/session";
import { getActiveProjectContext } from "@/server/project/active-project";
import { canManageTask, canManageTaskStructure } from "@/server/tasks/manage";

export const metadata: Metadata = { title: "รายการภารกิจ" };
export const dynamic = "force-dynamic";

export default async function TaskManagePage() {
  const session = await getServerSession(authOptions);
  const user = getSessionUser(session);
  if (!user) redirect("/login");

  const project = await getActiveProjectContext();
  if (!project) notFound();
  const access = await getCommitteeAccessContext(user, project.id);

  const [allTasks, allCommittees] = await Promise.all([
    // โหลดเฉพาะ field ที่หน้านี้ใช้ — ไม่ดึง evidence/comments/budget เหมือน listTasks
    prisma.task.findMany({
      where: { project_id: project.id, deleted_at: null },
      orderBy: [{ code: "asc" }],
      select: {
        id: true,
        code: true,
        title: true,
        description: true,
        success_criteria: true,
        completion_mode: true,
        priority: true,
        status: true,
        start_date: true,
        due_date: true,
        committee_id: true,
        owner_id: true,
        reviewer_id: true,
        committee: { select: { name: true } },
        owner: { select: { id: true, name: true } },
        subtasks: { where: { deleted_at: null }, orderBy: { created_at: "asc" }, select: { id: true, title: true, owner_id: true } }
      }
    }),
    prisma.committee.findMany({
      where: { project_id: project.id, deleted_at: null },
      orderBy: { sort_order: "asc" },
      select: {
        id: true,
        name: true,
        members: { where: { user: { deleted_at: null } }, select: { user: { select: { id: true, name: true } } } }
      }
    })
  ]);

  const tasks: ManagedTask[] = filterTasksByCommitteeAccess(allTasks, access).map((task) => ({
    id: task.id,
    code: task.code,
    title: task.title,
    description: task.description ?? "",
    success_criteria: task.success_criteria,
    completion_mode: task.completion_mode,
    priority: task.priority,
    status: task.status,
    start_date: toDateOnlyIso(task.start_date),
    due_date: toDateOnlyIso(task.due_date),
    due_label: formatThaiDateShort(task.due_date),
    committee_id: task.committee_id,
    committee_name: task.committee.name,
    owner_id: task.owner?.id ?? "",
    owner_name: task.owner?.name ?? "",
    can_manage: canManageTask(user, { committee_id: task.committee_id, owner_id: task.owner?.id ?? null }, access),
    subtasks: task.subtasks.map((subtask) => ({ id: subtask.id, title: subtask.title }))
  }));
  const committees: ManagedCommittee[] = filterCommitteesByAccess(allCommittees, access).map((committee) => ({
    id: committee.id,
    name: committee.name,
    members: committee.members.map((member) => member.user).sort((a, b) => a.name.localeCompare(b.name, "th"))
  }));
  const manageCommitteeIds = committees.filter((committee) => canManageTaskStructure(user, committee.id, access)).map((committee) => committee.id);
  const subtaskCount = tasks.reduce((sum, task) => sum + task.subtasks.length, 0);

  return (
    <PageStack>
      <PageHeader
        title="รายการภารกิจ"
        subtitle={`${project.name} · ${tasks.length} ภารกิจ · ${subtaskCount} งานย่อย — เพิ่ม แก้ไข หรือลบภารกิจและงานย่อย และกำหนดเกณฑ์ความสำเร็จ`}
        actions={
          <>
            <PageLink href="/tasks">บอร์ดภารกิจ</PageLink>
            <PageLink href="/tasks/export">ส่งออกภารกิจ</PageLink>
          </>
        }
      />
      <Card className="p-3 sm:p-5">
        <TaskManager tasks={tasks} committees={committees} manageCommitteeIds={manageCommitteeIds} today={toDateOnlyIso(new Date())} />
      </Card>
    </PageStack>
  );
}

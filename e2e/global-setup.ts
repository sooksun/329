import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { AUTH_FILE, cleanup, createPrisma, E2E_PREFIX, type E2EUsers } from "./support/db";

/**
 * เตรียมบัญชีทดสอบชั่วคราวในฐานข้อมูล local: ผู้ดูแลระบบ 1 + เจ้าหน้าที่ทั่วไป 1
 * รหัสผ่านสุ่มใหม่ทุกครั้ง เก็บใน e2e/.auth (git ไม่เห็น) และถูกลบใน global-teardown
 */
export default async function globalSetup() {
  const prisma = createPrisma();
  try {
    await cleanup(prisma); // เก็บกวาดของค้างจากรอบที่ล้มกลางทาง

    const project = await prisma.project.findFirst({
      where: { deleted_at: null, tasks: { some: { deleted_at: null } } },
      orderBy: { created_at: "asc" }
    });
    if (!project) throw new Error("E2E: ไม่พบโปรเจกต์ที่มีภารกิจในฐานข้อมูล local");
    const committee = await prisma.committee.findFirst({
      where: { project_id: project.id, deleted_at: null, tasks: { some: { deleted_at: null, subtasks: { some: { deleted_at: null } } } } },
      orderBy: { sort_order: "asc" }
    });
    if (!committee) throw new Error("E2E: ไม่พบคณะที่มีภารกิจ");
    const tasks = await prisma.task.findMany({
      where: { committee_id: committee.id, deleted_at: null, subtasks: { some: { deleted_at: null } } },
      orderBy: { code: "asc" },
      take: 2,
      include: { subtasks: { where: { deleted_at: null }, orderBy: { created_at: "asc" }, take: 1 } }
    });
    if (tasks.length < 2) throw new Error("E2E: ต้องมีภารกิจอย่างน้อย 2 งานในคณะแรก");
    const [ownTask, foreignTask] = tasks;
    const ownSubtask = ownTask.subtasks[0];

    const organization = await prisma.organizationMember.findFirst({ select: { organization_id: true } });
    if (!organization) throw new Error("E2E: ไม่พบองค์กร");
    const password = crypto.randomBytes(9).toString("base64url");
    const password_hash = await bcrypt.hash(password, 10);
    const suffix = crypto.randomBytes(3).toString("hex");

    const createUser = async (kind: "admin" | "staff", roleName: string) => {
      const role = await prisma.role.findUnique({ where: { name: roleName } });
      if (!role) throw new Error(`E2E: ไม่พบ role ${roleName}`);
      const username = `${E2E_PREFIX}${kind}_${suffix}`;
      const user = await prisma.user.create({
        data: {
          username,
          name: `E2E ${kind}`,
          password_hash,
          roles: { create: { role_id: role.id } },
          orgMemberships: { create: { organization_id: organization.organization_id } }
        }
      });
      return { id: user.id, username };
    };
    const admin = await createUser("admin", "Super Admin");
    const staff = await createUser("staff", "Task Owner");
    await prisma.committeeMember.create({ data: { committee_id: committee.id, user_id: staff.id, position: "E2E" } });
    await prisma.subtask.update({ where: { id: ownSubtask.id }, data: { owner_id: staff.id } });

    const saved: E2EUsers = {
      password,
      admin,
      staff,
      foreignTaskId: foreignTask.id,
      ownTaskId: ownTask.id,
      ownTaskCode: ownTask.code,
      ownSubtask: { id: ownSubtask.id, title: ownSubtask.title, previousOwnerId: ownSubtask.owner_id },
      committeeId: committee.id
    };
    fs.mkdirSync(path.dirname(AUTH_FILE), { recursive: true });
    fs.writeFileSync(AUTH_FILE, JSON.stringify(saved, null, 1));
  } finally {
    await prisma.$disconnect();
  }
}

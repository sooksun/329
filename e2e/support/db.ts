import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

export const AUTH_FILE = path.join(__dirname, "..", ".auth", "users.json");
export const E2E_PREFIX = "e2e_";
export const E2E_TASK_PREFIX = "[E2E]";

export type E2EUsers = {
  password: string;
  admin: { id: string; username: string };
  staff: { id: string; username: string };
  /** ภารกิจที่ staff ไม่ได้เกี่ยวข้อง — ใช้ทดสอบว่ามองไม่เห็น */
  foreignTaskId: string;
  /** ภารกิจที่ staff รับผิดชอบงานย่อย 1 งาน (กำหนดชั่วคราวตอน setup) */
  ownTaskId: string;
  ownTaskCode: string;
  ownSubtask: { id: string; title: string; previousOwnerId: string | null };
  committeeId: string;
};

/** อ่าน DATABASE_URL จาก .env (Playwright ไม่โหลด .env ให้) แล้วยืนยันว่าเป็นฐานข้อมูลบนเครื่องนี้ */
export function requireLocalDatabase() {
  if (!process.env.DATABASE_URL) {
    const envFile = path.join(__dirname, "..", "..", ".env");
    const line = fs
      .readFileSync(envFile, "utf8")
      .split(/\r?\n/)
      .find((row) => row.trim().startsWith("DATABASE_URL="));
    if (!line) throw new Error("E2E: ไม่พบ DATABASE_URL ใน .env");
    process.env.DATABASE_URL = line.slice(line.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "");
  }
  const host = new URL(process.env.DATABASE_URL).hostname;
  if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
    throw new Error(`E2E: ปฏิเสธการรันกับฐานข้อมูลที่ไม่ใช่เครื่องนี้ (host: ${host})`);
  }
}

export function createPrisma() {
  requireLocalDatabase();
  return new PrismaClient();
}

export function readUsers(): E2EUsers {
  return JSON.parse(fs.readFileSync(AUTH_FILE, "utf8")) as E2EUsers;
}

/** ลบทุกอย่างที่ E2E สร้าง: บัญชี e2e_*, ภารกิจ [E2E]* และคืนเจ้าของงานย่อยที่ยืมมา — เรียกซ้ำได้ */
export async function cleanup(prisma: PrismaClient) {
  if (fs.existsSync(AUTH_FILE)) {
    const saved = readUsers();
    await prisma.subtask.updateMany({
      where: { id: saved.ownSubtask.id },
      data: { owner_id: saved.ownSubtask.previousOwnerId }
    });
  }
  const tasks = await prisma.task.findMany({ where: { title: { startsWith: E2E_TASK_PREFIX } }, select: { id: true } });
  const taskIds = tasks.map((task) => task.id);
  if (taskIds.length) {
    const subtasks = await prisma.subtask.findMany({ where: { task_id: { in: taskIds } }, select: { id: true } });
    await prisma.$transaction([
      prisma.auditLog.deleteMany({ where: { entity_id: { in: [...taskIds, ...subtasks.map((subtask) => subtask.id)] } } }),
      prisma.comment.deleteMany({ where: { task_id: { in: taskIds } } }),
      prisma.taskDependency.deleteMany({ where: { OR: [{ task_id: { in: taskIds } }, { depends_on_id: { in: taskIds } }] } }),
      prisma.subtask.deleteMany({ where: { task_id: { in: taskIds } } }),
      prisma.task.deleteMany({ where: { id: { in: taskIds } } })
    ]);
  }
  const users = await prisma.user.findMany({ where: { name: { startsWith: "E2E " } }, select: { id: true } });
  const userIds = users.map((user) => user.id);
  if (userIds.length) {
    await prisma.$transaction([
      prisma.comment.deleteMany({ where: { user_id: { in: userIds } } }),
      prisma.auditLog.deleteMany({ where: { user_id: { in: userIds } } }),
      prisma.committeeMember.deleteMany({ where: { user_id: { in: userIds } } }),
      prisma.userRole.deleteMany({ where: { user_id: { in: userIds } } }),
      prisma.organizationMember.deleteMany({ where: { user_id: { in: userIds } } }),
      prisma.user.deleteMany({ where: { id: { in: userIds } } })
    ]);
  }
  if (fs.existsSync(AUTH_FILE)) fs.unlinkSync(AUTH_FILE);
}

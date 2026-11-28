/* eslint-disable */
/**
 * แก้วันจัดงานรอบ 2570 ให้ตรงเอกสารโครงการครั้งที่ 31: 27 มี.ค. – 2 เม.ย. 2570 (เดิมในระบบ 29 มี.ค. – 5 เม.ย.)
 *
 *   ดูก่อน (ไม่เขียนอะไร):  docker exec -i yunnansports-web node - < prisma/manual-imports/set-event-dates-2570.cjs
 *   เขียนจริง:              docker exec -i yunnansports-web node - --apply < prisma/manual-imports/set-event-dates-2570.cjs
 *
 * สิ่งที่ทำ: แก้ Project.event_date / event_end_date และข้อความ edition ของโครงการรอบ 2570 + AuditLog + ล้าง cache
 * สิ่งที่ไม่ทำ: ไม่แก้กำหนดส่งของภารกิจ/งานย่อยใด ๆ — แค่แสดงรายการภารกิจที่กำหนดส่งเลยวันปิดงานใหม่ ให้ไปปรับเองในระบบ
 * รันซ้ำได้ — ถ้าวันตรงแล้วจะไม่เปลี่ยนอะไร
 */
const { PrismaClient } = require("@prisma/client");

const APPLY = process.argv.includes("--apply");
const TEST_ROLLBACK = process.env.TEST_ROLLBACK === "1";
const START = new Date("2027-03-27T08:00:00+07:00");
const END = new Date("2027-04-02T18:00:00+07:00");
const OLD_EDITION = "รอบจัดงาน 29 มี.ค. – 5 เม.ย. 2570";
const NEW_EDITION = "รอบจัดงาน 27 มี.ค. – 2 เม.ย. 2570";
const GOV = "อำนวยการและการเงิน";
const OPS = "กีฬา สถานที่ และความปลอดภัย";

const prisma = new PrismaClient();
const day = (d) => (d ? new Date(d.getTime() + 7 * 3600000).toISOString().slice(0, 16).replace("T", " ") : "-");

async function main() {
  // หาโครงการจากคณะหลัก (เหมือนสคริปต์นำเข้าคณะกรรมการ) — ไม่พึ่ง slug ซึ่งอาจว่างใน production
  const known = await prisma.committee.findMany({
    where: { deleted_at: null, name: { in: [GOV, OPS] } },
    select: { project_id: true }
  });
  const projectIds = [...new Set(known.map((c) => c.project_id))];
  if (projectIds.length !== 1) throw new Error(`ต้องเจอโครงการเดียวที่มีคณะ "${OPS}" และ "${GOV}" (เจอ ${projectIds.length})`);
  const project = await prisma.project.findUnique({ where: { id: projectIds[0] } });

  console.log(`โครงการ: ${project.name} (${project.edition})`);
  console.log(`  วันเริ่ม : ${day(project.event_date)}  ->  ${day(START)}`);
  console.log(`  วันสิ้นสุด: ${day(project.event_end_date)}  ->  ${day(END)}`);

  const data = {};
  if (project.event_date.getTime() !== START.getTime()) data.event_date = START;
  if (!project.event_end_date || project.event_end_date.getTime() !== END.getTime()) data.event_end_date = END;
  if (project.edition === OLD_EDITION) {
    data.edition = NEW_EDITION;
    console.log(`  ข้อความรอบงาน: "${OLD_EDITION}" -> "${NEW_EDITION}"`);
  } else if (project.edition !== NEW_EDITION) {
    console.log(`  ข้อความรอบงาน "${project.edition}" ถูกแก้เองมาก่อน — ไม่แตะ`);
  }

  const late = await prisma.task.findMany({
    where: { project_id: project.id, deleted_at: null, due_date: { gt: END }, status: { notIn: ["DONE", "VERIFIED"] } },
    select: { code: true, title: true, due_date: true },
    orderBy: { due_date: "asc" }
  });
  if (late.length) {
    console.log(`\nภารกิจที่กำหนดส่งเลยวันปิดงานใหม่ (${late.length} งาน) — สคริปต์นี้ไม่แก้ให้ ตรวจแล้วปรับเองในระบบ:`);
    for (const t of late) console.log(`  ${t.code}\t${day(t.due_date)}\t${t.title}`);
  }

  if (Object.keys(data).length === 0) {
    console.log("\nวันจัดงานตรงอยู่แล้ว — ไม่มีอะไรต้องเปลี่ยน");
    return;
  }
  if (!APPLY) {
    console.log("\n(ดูก่อนเท่านั้น — ยังไม่ได้บันทึก) ถ้าถูกต้อง รันซ้ำพร้อม --apply");
    return;
  }

  const actor = await prisma.user.findFirst({ where: { username: "admin", deleted_at: null }, select: { id: true } });
  try {
    await prisma.$transaction(async (tx) => {
      await tx.project.update({ where: { id: project.id }, data });
      await tx.auditLog.create({
        data: {
          user_id: actor?.id ?? null,
          project_id: project.id,
          action: "Set event dates (script)",
          entity_type: "Project",
          entity_id: project.id,
          old_value: JSON.stringify({ event_date: project.event_date, event_end_date: project.event_end_date, edition: project.edition }),
          new_value: JSON.stringify(data)
        }
      });
      if (TEST_ROLLBACK) throw new Error("__ROLLBACK__");
    });
  } catch (e) {
    if (e.message !== "__ROLLBACK__") throw e;
    console.log("\nทดสอบเสร็จ (TEST_ROLLBACK: ย้อนกลับแล้ว ไม่มีการบันทึก)");
    return;
  }

  if (process.env.REDIS_URL) {
    const Redis = require("ioredis");
    const redis = new Redis(process.env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1 });
    try {
      await redis.connect();
      const keys = [];
      let cursor = "0";
      do {
        const [next, batch] = await redis.scan(cursor, "MATCH", "mis:v1:project:*", "COUNT", 200);
        cursor = next;
        keys.push(...batch);
      } while (cursor !== "0");
      if (keys.length) await redis.del(...keys);
      console.log(`\nล้าง cache ${keys.length} คีย์`);
    } catch (e) {
      console.log(`\n(ล้าง cache ไม่สำเร็จ: ${e.message} — ข้อมูลจะอัปเดตเมื่อ cache หมดอายุ)`);
    } finally {
      redis.disconnect();
    }
  }
  console.log("\nบันทึกแล้ว");
}

main()
  .catch((e) => {
    console.error("\n!! ผิดพลาด ไม่ได้บันทึกอะไร:", e.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

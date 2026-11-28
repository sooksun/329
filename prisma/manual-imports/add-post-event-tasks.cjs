/* eslint-disable */
/**
 * เพิ่มภารกิจหลังจบงาน 4 รายการกลับเข้าโครงการรอบ 2570 (ระยะที่ 5 "สรุปผล" ของเอกสารโครงการครั้งที่ 31)
 *
 *   ดูก่อน (ไม่เขียนอะไร):  docker exec -i yunnansports-web node - < prisma/manual-imports/add-post-event-tasks.cjs
 *   เขียนจริง:              docker exec -i yunnansports-web node - --apply < prisma/manual-imports/add-post-event-tasks.cjs
 *
 * สิ่งที่ทำ: สร้างภารกิจ P3-01..P3-04 + งานย่อย (สถานะ "ยังไม่เริ่ม") ในคณะที่กำหนด, เจ้าของงาน = หัวหน้าคณะ
 *           งานย่อยยังไม่มอบหมายใคร — ให้หัวหน้าคณะมอบหมายเองในระบบ · บันทึก AuditLog · ล้าง cache
 * สิ่งที่ไม่ทำ: ไม่แก้/ไม่ลบภารกิจเดิม · ข้ามชื่อภารกิจที่มีอยู่แล้ว (รันซ้ำได้ ไม่สร้างซ้ำ)
 * หมายเหตุ: ภารกิจใหม่ความคืบหน้า 0% → % ความคืบหน้ารวมของโครงการจะลดลงเล็กน้อย
 */
const { PrismaClient } = require("@prisma/client");

const APPLY = process.argv.includes("--apply");
const TEST_ROLLBACK = process.env.TEST_ROLLBACK === "1";
const GOV = "อำนวยการและการเงิน";
const OPS = "กีฬา สถานที่ และความปลอดภัย";
const DOC = "เอกสารและติดตามงาน";
const at = (d, h) => new Date(`${d}T${String(h).padStart(2, "0")}:00:00+07:00`);

// กำหนดเวลาอิงวันปิดงาน 2 เม.ย. 2570 และระยะ "สรุปผล เม.ย.–พ.ค. 2570"
const TASKS = [
  {
    code: "P3-01",
    title: "จัดทำรายงานผลกีฬา",
    committee: DOC,
    start: at("2027-04-03", 9),
    due: at("2027-04-09", 17),
    subtasks: ["รวบรวมผลการแข่งขันทุกประเภท", "ตรวจสอบความถูกต้อง", "สรุปทีมชนะเลิศ", "สรุปทีมรองชนะเลิศ", "จัดทำตารางเหรียญ/รางวัล", "อัปโหลดไฟล์ผลการแข่งขัน", "ประกาศผลอย่างเป็นทางการ"],
    outputs: ["รายงานผลการแข่งขัน", "ตารางรางวัล", "ไฟล์ประกาศผล"]
  },
  {
    code: "P3-02",
    title: "ปิดงบประมาณโครงการ",
    committee: GOV,
    start: at("2027-04-05", 9),
    due: at("2027-04-30", 17),
    subtasks: ["รวบรวมรายรับ", "รวบรวมรายจ่าย", "ตรวจใบเสร็จ/หลักฐานจ่าย", "เปรียบเทียบงบประมาณแผนกับใช้จริง", "ตรวจรายการเกินงบ", "สรุปยอดคงเหลือ", "จัดทำรายงานการเงิน", "เสนอคณะกรรมการรับทราบ"],
    outputs: ["รายงานการเงิน", "ใบเสร็จ/หลักฐานจ่าย", "Dashboard งบประมาณ"]
  },
  {
    code: "P3-03",
    title: "จัดทำรายงานสรุปโครงการ",
    committee: DOC,
    start: at("2027-04-12", 9),
    due: at("2027-05-15", 17),
    subtasks: ["รวบรวมภาพกิจกรรม", "รวบรวมเอกสารประกอบ", "รวบรวมรายงานแต่ละฝ่าย", "สรุปปัญหาและอุปสรรค", "สรุปข้อเสนอแนะ", "สร้าง PowerPoint รายงานผล", "สร้าง PDF รายงานฉบับสมบูรณ์", "เก็บเป็นคลังความรู้ปีถัดไป"],
    outputs: ["PowerPoint สรุปผล", "PDF รายงานผล", "Gallery ภาพกิจกรรม"]
  },
  {
    code: "P3-04",
    title: "ประชุม After Action Review",
    committee: DOC,
    start: at("2027-04-12", 9),
    due: at("2027-04-25", 17),
    subtasks: ["เชิญหัวหน้าฝ่ายประชุมสรุป", "วิเคราะห์สิ่งที่ทำได้ดี", "วิเคราะห์สิ่งที่ต้องปรับปรุง", "วิเคราะห์ปัญหาระบบงาน", "วิเคราะห์งบประมาณ", "วิเคราะห์ความเสี่ยงที่เกิดจริง", "บันทึกข้อเสนอแนะปีถัดไป", "สร้าง Template โครงการปีถัดไป"],
    outputs: ["รายงาน AAR", "รายการข้อเสนอแนะ", "Template ปีถัดไป"]
  }
];

const prisma = new PrismaClient();
const day = (d) => new Date(d.getTime() + 7 * 3600000).toISOString().slice(0, 10);

async function main() {
  const known = await prisma.committee.findMany({ where: { deleted_at: null, name: { in: [GOV, OPS] } }, select: { project_id: true } });
  const projectIds = [...new Set(known.map((c) => c.project_id))];
  if (projectIds.length !== 1) throw new Error(`ต้องเจอโครงการเดียวที่มีคณะ "${OPS}" และ "${GOV}" (เจอ ${projectIds.length})`);
  const projectId = projectIds[0];
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { name: true, edition: true } });
  console.log(`โครงการ: ${project.name} (${project.edition})\n`);

  const actor = await prisma.user.findFirst({ where: { username: "admin", deleted_at: null }, select: { id: true } });
  const todo = [];
  for (const t of TASKS) {
    const byTitle = await prisma.task.findFirst({ where: { project_id: projectId, title: t.title, deleted_at: null }, select: { code: true } });
    if (byTitle) {
      console.log(`= ${t.title} — มีอยู่แล้ว (${byTitle.code}) ข้าม`);
      continue;
    }
    // code เป็น unique ทั้งระบบ (รวมแถวที่ถูกลบแบบ soft delete และโครงการอื่น) → เช็กทั้งหมด
    const byCode = await prisma.task.findUnique({ where: { code: t.code }, select: { title: true, deleted_at: true } });
    if (byCode) {
      throw new Error(`รหัส ${t.code} ถูกใช้แล้วโดย "${byCode.title}"${byCode.deleted_at ? " (ถูกลบไปแล้ว)" : ""} — หยุดเพื่อไม่ให้ชนกัน`);
    }
    const committee = await prisma.committee.findFirst({
      where: { project_id: projectId, name: t.committee, deleted_at: null },
      select: {
        id: true,
        plans: { where: { deleted_at: null }, orderBy: { created_at: "asc" }, take: 1, select: { id: true, name: true } },
        members: {
          where: { position: { startsWith: "หัวหน้า" }, user: { deleted_at: null } },
          take: 1,
          select: { user: { select: { id: true, name: true } } }
        }
      }
    });
    if (!committee) throw new Error(`ไม่พบคณะ "${t.committee}"`);
    const plan = committee.plans[0];
    if (!plan) throw new Error(`คณะ "${t.committee}" ไม่มีแผนงาน`);
    const head = committee.members[0] ? committee.members[0].user : null;
    console.log(`+ ${t.code} ${t.title}`);
    console.log(`    คณะ: ${t.committee} · แผนงาน: ${plan.name}`);
    console.log(`    เจ้าของงาน: ${head ? head.name : "(ไม่มีหัวหน้าคณะ — เว้นว่าง)"}`);
    console.log(`    ${day(t.start)} ถึง ${day(t.due)} · งานย่อย ${t.subtasks.length} รายการ`);
    todo.push({ t, committeeId: committee.id, planId: plan.id, ownerId: head ? head.id : null });
  }

  if (todo.length === 0) {
    console.log("\nครบอยู่แล้ว — ไม่มีอะไรต้องเพิ่ม");
    return;
  }
  const subCount = todo.reduce((s, x) => s + x.t.subtasks.length, 0);
  if (!APPLY) {
    console.log(`\n(ดูก่อนเท่านั้น — ยังไม่ได้บันทึก) จะเพิ่ม ${todo.length} ภารกิจ ${subCount} งานย่อย · ถ้าถูกต้อง รันซ้ำพร้อม --apply`);
    return;
  }

  const actorId = actor ? actor.id : null;
  try {
    await prisma.$transaction(
      async (tx) => {
        const createdCodes = [];
        for (const { t, committeeId, planId, ownerId } of todo) {
          const task = await tx.task.create({
            data: {
              project_id: projectId,
              committee_id: committeeId,
              plan_id: planId,
              code: t.code,
              title: t.title,
              description: `Priority P3 | หลักฐานที่ต้องแนบ: ${t.outputs.join(", ")}`,
              success_criteria: `สำเร็จเมื่อดำเนินงานครบและมีหลักฐาน: ${t.outputs.join(", ")}`,
              status: "NOT_STARTED",
              priority: "LOW",
              start_date: t.start,
              due_date: t.due,
              owner_id: ownerId,
              reviewer_id: actorId,
              created_by: actorId
            }
          });
          await tx.subtask.createMany({
            data: t.subtasks.map((title) => ({ task_id: task.id, title, status: "NOT_STARTED", created_by: actorId }))
          });
          createdCodes.push(t.code);
        }
        await tx.auditLog.create({
          data: {
            user_id: actorId,
            project_id: projectId,
            action: "Add post-event tasks (script)",
            entity_type: "Task",
            entity_id: "",
            new_value: JSON.stringify({ tasks: createdCodes, subtasks: subCount })
          }
        });
        if (TEST_ROLLBACK) throw new Error("__ROLLBACK__");
      },
      { timeout: 60000, maxWait: 20000 }
    );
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
  console.log(`\nบันทึกแล้ว: ${todo.length} ภารกิจ ${subCount} งานย่อย`);
}

main()
  .catch((e) => {
    console.error("\n!! ผิดพลาด ไม่ได้บันทึกอะไร:", e.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

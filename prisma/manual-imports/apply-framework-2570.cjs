/* eslint-disable */
/**
 * ปรับกรอบงานรอบ 2570 ให้ตรงเอกสารโครงการครั้งที่ 31 + รายการ "กิจกรรมที่จำเป็นต้องทำ" ของคณะทำงาน
 *
 *   ดูก่อน (ไม่เขียนอะไร):  docker exec -i yunnansports-web node - < prisma/manual-imports/apply-framework-2570.cjs
 *   เขียนจริง:              docker exec -i yunnansports-web node - --apply < prisma/manual-imports/apply-framework-2570.cjs
 *   ทำบางส่วน:              ... node - --apply --part=schedule        (schedule | subtasks | tasks คั่นด้วย ,)
 *
 * 3 ส่วน:
 *   schedule  จัดกำหนดเวลาภารกิจเดิมใหม่ตาม 5 ระยะ (เตรียมการ → ประชาสัมพันธ์ → ก่อนแข่งขัน → แข่งขัน → สรุปผล)
 *             - ข้ามภารกิจที่เสร็จแล้ว (DONE/VERIFIED) และภารกิจที่ชื่อไม่ตรงกับที่คาดไว้
 *             - ภารกิจสถานะ "ล่าช้า" ที่กำหนดส่งใหม่ยังไม่ถึง → คืนสถานะเป็น กำลังทำ/ยังไม่เริ่ม
 *   subtasks  เพิ่มงานย่อยให้ภารกิจเดิม (ข้ามถ้ามีชื่อเดียวกันอยู่แล้ว)
 *   tasks     เพิ่มภารกิจใหม่ 5 รายการ + งานย่อย (ข้ามถ้ามีชื่อเดียวกันอยู่แล้ว)
 *
 * ไม่ลบอะไร · ไม่แตะความคืบหน้า/หลักฐาน/ผู้รับผิดชอบเดิม · รันซ้ำได้ · ทั้งหมดอยู่ในทรานแซกชันเดียว
 * งานย่อยใหม่ยังไม่มอบหมายใคร — ให้หัวหน้าคณะมอบหมายเองในระบบ
 */
const GOV = "อำนวยการและการเงิน";
const OPS = "กีฬา สถานที่ และความปลอดภัย";
const HOST = "พิธีการ สวัสดิการ และประชาสัมพันธ์";
const DOC = "เอกสารและติดตามงาน";

const PHASES = {
  1: "ระยะ 1 เตรียมการ (ถึง ม.ค. 2570)",
  2: "ระยะ 2 ประชาสัมพันธ์/รับสมัคร (ก.พ. 2570)",
  3: "ระยะ 3 ก่อนการแข่งขัน (1–26 มี.ค. 2570)",
  4: "ระยะ 4 การแข่งขัน (27 มี.ค. – 2 เม.ย. 2570)",
  5: "ระยะ 5 สรุปผล (เม.ย. – พ.ค. 2570)"
};

// [รหัส, ชื่อที่คาดไว้, ระยะ, เริ่ม, กำหนดส่ง] — ระยะจัดตาม "กำหนดส่ง"
const SCHEDULE = [
  ["P0-01", "กำหนดขอบเขตการจัดงาน", 1, "2026-12-01", "2026-12-15"],
  ["P0-02", "จัดโครงสร้างคณะกรรมการ", 1, "2026-12-01", "2026-12-15"],
  ["P1-12", "ระบบสื่อสารภายในคณะทำงาน", 1, "2026-12-01", "2026-12-15"],
  ["P0-03", "กำหนดบทบาทหน้าที่แต่ละฝ่าย", 1, "2026-12-08", "2026-12-22"],
  ["P1-13", "จัดทำ Timeline หลัก", 1, "2026-12-08", "2026-12-22"],
  ["P0-06", "ตรวจสอบพื้นที่จัดการแข่งขัน", 1, "2026-12-08", "2026-12-28"],
  ["P2-09", "บันทึกข้อมูลในระบบ MIS", 1, "2026-12-08", "2026-12-31"],
  ["P0-04", "จัดทำงบประมาณรวมทั้งโครงการ", 1, "2026-12-15", "2027-01-10"],
  ["P0-05", "กำหนดแหล่งงบประมาณ", 1, "2026-12-15", "2027-01-10"],
  ["P1-01", "กำหนดประเภทกีฬา", 1, "2026-12-15", "2027-01-10"],
  ["P1-15", "วิเคราะห์ความเสี่ยงหลัก", 1, "2026-12-22", "2027-01-15"],
  ["P1-02", "จัดทำระเบียบการแข่งขัน", 1, "2026-12-22", "2027-01-20"],
  ["P0-07", "กำหนดผังพื้นที่จัดงาน", 1, "2026-12-28", "2027-01-20"],
  ["P1-11", "จัดทำแผนประชาสัมพันธ์", 1, "2027-01-05", "2027-01-31"],
  ["P1-05", "จัดหากรรมการตัดสิน", 2, "2027-01-05", "2027-02-15"],
  ["P0-08", "จัดทำแผนความปลอดภัย", 2, "2027-01-15", "2027-02-15"],
  ["P1-16", "แผนสำรองเหตุฉุกเฉิน", 2, "2027-01-15", "2027-02-15"],
  ["P1-03", "ระบบลงทะเบียนทีมและนักกีฬา", 2, "2027-01-20", "2027-02-28"],
  ["P0-09", "จัดระบบปฐมพยาบาล", 2, "2027-01-15", "2027-02-28"],
  ["P1-06", "ออกแบบพิธีเปิด", 2, "2027-01-10", "2027-02-28"],
  ["P1-07", "ออกแบบพิธีปิดและมอบรางวัล", 2, "2027-01-10", "2027-02-28"],
  ["P1-09", "วางแผนอาหาร", 2, "2027-01-15", "2027-02-28"],
  ["P1-08", "การแสดงวัฒนธรรม", 3, "2027-01-10", "2027-03-10"],
  ["P2-06", "จัดหาอุปกรณ์กีฬา", 3, "2027-02-01", "2027-03-10"],
  ["P2-07", "จัดเตรียมรางวัล", 3, "2027-02-01", "2027-03-10"],
  ["P1-04", "จัดตารางการแข่งขัน", 3, "2027-03-01", "2027-03-15"],
  ["P1-10", "จัดเตรียมน้ำดื่ม", 3, "2027-02-15", "2027-03-20"],
  ["P2-01", "เตรียมเต็นท์ โต๊ะ เก้าอี้", 3, "2027-03-01", "2027-03-24"],
  ["P2-02", "ระบบไฟฟ้าและเครื่องเสียง", 3, "2027-03-01", "2027-03-24"],
  ["P2-04", "จัดจุดลงทะเบียน", 3, "2027-03-10", "2027-03-26"],
  ["P2-10", "เปิดศูนย์ประสานงานกลาง", 3, "2027-03-20", "2027-03-26"],
  ["P1-14", "ติดตามงานล่าช้า", 3, "2026-12-01", "2027-03-26"],
  ["P2-11", "ควบคุมพิธีเปิด", 4, "2027-03-29", "2027-03-29"],
  ["P2-12", "ควบคุมการแข่งขัน", 4, "2027-03-27", "2027-04-02"],
  ["P2-13", "ดูแลอาหารและน้ำดื่มวันงาน", 4, "2027-03-27", "2027-04-02"],
  ["P2-14", "ควบคุมความปลอดภัยวันงาน", 4, "2027-03-27", "2027-04-02"]
];

// งานย่อยที่เพิ่มให้ภารกิจเดิม (ภารกิจคล้ายกันมีอยู่แล้ว แต่ยังไม่มีรายละเอียดนี้)
const NEW_SUBTASKS = [
  ["P0-03", "กำหนดบทบาทหน้าที่แต่ละฝ่าย", ["แบ่งงานระหว่างคณะกรรมการกลางกีฬา 329 กับคณะกรรมการดำเนินงานชุมชนบ้านพญาไพร"]],
  ["P0-04", "จัดทำงบประมาณรวมทั้งโครงการ", ["เทียบประมาณการของแต่ละฝ่ายกับยอดงบที่หาได้ (เกิน/เพียงพอ) เพื่อประกอบการตัดสินใจ"]],
  ["P0-05", "กำหนดแหล่งงบประมาณ", ["สรุปยอดรวมงบประมาณที่คาดว่าจะได้จากทุกแหล่ง"]],
  [
    "P0-06",
    "ตรวจสอบพื้นที่จัดการแข่งขัน",
    ["สำรวจอาคารและห้องในโรงเรียนที่ใช้ได้", "สำรวจห้องน้ำ-ห้องส้วมและจำนวนที่รองรับได้", "สำรวจระบบน้ำและแหล่งน้ำสำรอง"]
  ],
  [
    "P1-09",
    "วางแผนอาหาร",
    ["จัดทำเมนูอาหารรายวันตลอด 7 วัน", "จัดทำรายการวัตถุดิบและปริมาณของแต่ละวัน", "กำหนดผู้รับผิดชอบทำอาหารแต่ละวัน/แต่ละมื้อ"]
  ],
  ["P1-11", "จัดทำแผนประชาสัมพันธ์", ["เชิญชวนชุมชนใกล้เคียงและชุมชนที่ยังไม่เคยเข้าร่วมแข่งขัน"]],
  [
    "P2-06",
    "จัดหาอุปกรณ์กีฬา",
    ["จัดเตรียมป้ายเปลี่ยนตัว อุปกรณ์นับคะแนน และสกอร์บอร์ดให้ครบทุกสนาม", "ตรวจเช็กความพร้อมอุปกรณ์ทุกสนามให้เสร็จภายใน 10 มี.ค. 2570"]
  ]
];

// ภารกิจใหม่ (ไม่มีภารกิจเดิมที่ครอบคลุม)
const NEW_TASKS = [
  {
    code: "P0-10",
    title: "ประชุมเตรียมการและประสานชุมชนเจ้าภาพ",
    priority: "P0",
    committee: GOV,
    phase: 1,
    start: "2026-12-01",
    due: "2026-12-20",
    subtasks: [
      "เตรียมและจัดประชุมครั้งที่ 1 ชี้แจงกรอบภารกิจการเป็นเจ้าภาพ",
      "ทำหนังสือเชิญผู้ใหญ่บ้านและคณะกรรมการหมู่บ้านในพื้นที่ทั้ง 4 หมู่บ้าน",
      "ประชุมขอความอนุเคราะห์ใช้สถานที่ของโรงเรียนและชุมชน",
      "ประชุมชี้แจงกรอบงานให้ชุมชนและโรงเรียนทราบ",
      "บันทึกมติและข้อตกลงการใช้สถานที่",
      "แจ้งผลการประชุมให้ทุกฝ่ายทราบ"
    ],
    outputs: ["รายงานการประชุม", "หนังสือเชิญประชุม", "หนังสืออนุญาตใช้สถานที่"]
  },
  {
    code: "P1-17",
    title: "ระดมทุนและจำหน่ายเสื้อที่ระลึก",
    priority: "P1",
    committee: GOV,
    phase: 3,
    start: "2026-12-15",
    due: "2027-03-15",
    subtasks: [
      "วางแนวทางและขั้นตอนการระดมทุนแต่ละประเภท",
      "ออกแบบและสั่งผลิตเสื้อที่ระลึก",
      "จัดทำระบบขายเสื้อออนไลน์",
      "จัดทำระบบรับบริจาคออนไลน์",
      "จัดทีมรับบริจาคและออกใบรับ",
      "เยี่ยมสวัสดีปีใหม่ชุมชนในประเทศเพื่อขอรับการสนับสนุน",
      "เยี่ยมสวัสดีปีใหม่ชุมชนต่างประเทศเพื่อขอรับการสนับสนุน",
      "สรุปยอดระดมทุนและบันทึกเข้าทะเบียนผู้สนับสนุน"
    ],
    outputs: ["แผนระดมทุน", "รายงานยอดขายเสื้อและยอดบริจาค", "ทะเบียนผู้สนับสนุน"]
  },
  {
    code: "P1-18",
    title: "จัดที่พักและเส้นทางรองรับนักกีฬา",
    priority: "P1",
    committee: OPS,
    phase: 2,
    start: "2027-01-05",
    due: "2027-02-28",
    subtasks: [
      "ประมาณจำนวนผู้เข้าพักของแต่ละชุมชน (รวมประมาณ 4,000 คน)",
      "สำรวจแหล่งที่พัก เช่น โรงเรียน วัด บ้านพัก",
      "จัดสรรที่พักให้แต่ละทีม/ชุมชน",
      "วางผังที่พักและสิ่งอำนวยความสะดวก (ห้องน้ำ น้ำ ไฟฟ้า)",
      "จัดทำแผนที่เส้นทางการเดินทางและที่พัก",
      "ประชาสัมพันธ์ที่พักและเส้นทางให้ทุกทีมทราบ",
      "จัดผู้ดูแลประจำจุดที่พัก"
    ],
    outputs: ["ผังที่พัก", "ตารางจัดสรรที่พักรายทีม", "แผนที่เส้นทางและที่พัก"]
  },
  {
    code: "P1-19",
    title: "ถ่ายทอดสดและรายงานผลออนไลน์",
    priority: "P1",
    committee: HOST,
    phase: 3,
    start: "2027-02-01",
    due: "2027-03-20",
    subtasks: [
      "วางแผนการถ่ายทอดสดรายสนาม (เป้าหมายให้ได้มากที่สุด/ทุกสนาม)",
      "จัดหาทีมงาน อุปกรณ์ และอินเทอร์เน็ตสำหรับถ่ายทอดสด",
      "เตรียมช่อง Facebook กีฬา 329 สำหรับรายงานผลและไลฟ์สด",
      "ศึกษาการเปิดช่องไลฟ์สดบนทีวี",
      "กำหนดกีฬาและนัดสำคัญที่ต้องถ่ายทอดสด",
      "ทดสอบระบบถ่ายทอดสดก่อนวันงาน",
      "รายงานผลและไลฟ์สดบน Facebook ทุกวันแข่งขัน"
    ],
    outputs: ["แผนการถ่ายทอดสด", "ผลทดสอบระบบถ่ายทอดสด", "ลิงก์ไลฟ์สด/โพสต์รายงานผล"]
  },
  {
    code: "P1-20",
    title: "ประสานสัญญาณโทรศัพท์และปรับปรุงเส้นทาง",
    priority: "P1",
    committee: OPS,
    phase: 2,
    start: "2026-12-15",
    due: "2027-02-20",
    subtasks: [
      "ทำหนังสือถึงผู้ให้บริการโทรศัพท์ (AIS, True) ขอขยายสัญญาณ ณ จุดแข่งขัน",
      "ติดตามการติดตั้งและทดสอบสัญญาณก่อนวันงาน",
      "สำรวจและเคลียร์เส้นทางเข้าพื้นที่จัดงาน",
      "ทำหนังสือขอ อบต.เทอดไทย ปรับปรุงถนน",
      "ติดตามการปรับปรุงถนนให้เสร็จก่อนวันงานอย่างน้อย 1 เดือน (ภายใน ก.พ. 2570)"
    ],
    outputs: ["สำเนาหนังสือถึงผู้ให้บริการโทรศัพท์และ อบต.", "ผลทดสอบสัญญาณ", "ภาพถนนก่อน-หลังปรับปรุง"]
  }
];

const PRIORITY = { P0: "CRITICAL", P1: "HIGH", P2: "MEDIUM", P3: "LOW" };
const at = (d, h) => new Date(`${d}T${String(h).padStart(2, "0")}:00:00+07:00`);

module.exports = { PHASES, SCHEDULE, NEW_SUBTASKS, NEW_TASKS, at };

// ---------- ด้านล่างทำงานเฉพาะเมื่อรันไฟล์นี้โดยตรง (seed แค่ require ข้อมูลด้านบน) ----------
// รันผ่าน stdin (`node - < ไฟล์`) จะไม่มี require.main และ module.id เป็น "[stdin]" → นับเป็นการรันโดยตรงด้วย
if (require.main === module || (require.main === undefined && module.id === "[stdin]")) {
  const { PrismaClient } = require("@prisma/client");
  const args = process.argv.slice(2);
  const APPLY = args.includes("--apply");
  const TEST_ROLLBACK = process.env.TEST_ROLLBACK === "1";
  const partArg = args.find((a) => a.startsWith("--part="));
  const ALL_PARTS = ["schedule", "subtasks", "tasks"];
  const PARTS = partArg ? partArg.slice(7).split(",").map((s) => s.trim()).filter(Boolean) : ALL_PARTS;
  const unknown = args.filter((a) => a !== "--apply" && !a.startsWith("--part="));

  const prisma = new PrismaClient();
  const day = (d) => new Date(d.getTime() + 7 * 3600000).toISOString().slice(0, 10);

  async function main() {
    if (unknown.length) throw new Error(`ไม่รู้จักตัวเลือก: ${unknown.join(" ")}`);
    const badPart = PARTS.filter((p) => !ALL_PARTS.includes(p));
    if (badPart.length) throw new Error(`--part ไม่ถูกต้อง: ${badPart.join(",")} (ใช้ได้: ${ALL_PARTS.join(", ")})`);

    const known = await prisma.committee.findMany({ where: { deleted_at: null, name: { in: [GOV, OPS] } }, select: { project_id: true } });
    const projectIds = [...new Set(known.map((c) => c.project_id))];
    if (projectIds.length !== 1) throw new Error(`ต้องเจอโครงการเดียวที่มีคณะ "${OPS}" และ "${GOV}" (เจอ ${projectIds.length})`);
    const projectId = projectIds[0];
    const project = await prisma.project.findUnique({ where: { id: projectId }, select: { name: true, edition: true } });
    console.log(`โครงการ: ${project.name} (${project.edition})`);
    console.log(`ส่วนที่ทำ: ${PARTS.join(", ")}`);

    const actor = await prisma.user.findFirst({ where: { username: "admin", deleted_at: null }, select: { id: true } });
    const actorId = actor ? actor.id : null;
    const now = new Date();
    const tasks = await prisma.task.findMany({
      where: { project_id: projectId, deleted_at: null },
      select: {
        id: true,
        code: true,
        title: true,
        status: true,
        start_date: true,
        due_date: true,
        reported_progress: true,
        subtasks: { where: { deleted_at: null }, select: { title: true } }
      }
    });
    const byCode = new Map(tasks.map((t) => [t.code, t]));
    const titles = new Set(tasks.map((t) => t.title));

    // ---- schedule ----
    const scheduleOps = [];
    if (PARTS.includes("schedule")) {
      let phase = 0;
      const skipped = [];
      for (const [code, title, ph, s, d] of SCHEDULE) {
        const task = byCode.get(code);
        if (!task) {
          skipped.push(`${code} ${title} — ไม่พบในระบบ`);
          continue;
        }
        if (task.title !== title) {
          skipped.push(`${code} — ในระบบชื่อ "${task.title}" ไม่ใช่ "${title}"`);
          continue;
        }
        if (task.status === "DONE" || task.status === "VERIFIED") {
          skipped.push(`${code} ${title} — เสร็จแล้ว ไม่แตะ`);
          continue;
        }
        const start = at(s, 9);
        const due = at(d, 17);
        if (due < now) {
          skipped.push(`${code} ${title} — กำหนดส่งใหม่ ${d} ผ่านมาแล้ว ไม่แตะ (ปรับเองในระบบ)`);
          continue;
        }
        const same = task.start_date.getTime() === start.getTime() && task.due_date.getTime() === due.getTime();
        const undelay = task.status === "DELAYED" ? (task.reported_progress > 0 ? "IN_PROGRESS" : "NOT_STARTED") : null;
        if (same && !undelay) continue;
        if (ph !== phase) {
          phase = ph;
          console.log(`\n${PHASES[ph]}`);
        }
        console.log(
          `  ${code}  ${day(task.start_date)}→${day(task.due_date)}  =>  ${s}→${d}  ${title}${undelay ? `  [ล่าช้า → ${undelay}]` : ""}`
        );
        scheduleOps.push({ id: task.id, code, data: { start_date: start, due_date: due, ...(undelay ? { status: undelay } : {}) } });
      }
      if (skipped.length) {
        console.log("\nข้าม (กำหนดเวลา):");
        for (const s of skipped) console.log(`  - ${s}`);
      }
      if (!scheduleOps.length) console.log("\nกำหนดเวลา: ไม่มีอะไรต้องเปลี่ยน");
    }

    // ---- subtasks ----
    const subtaskOps = [];
    if (PARTS.includes("subtasks")) {
      console.log("\nงานย่อยที่จะเพิ่มให้ภารกิจเดิม:");
      for (const [code, title, list] of NEW_SUBTASKS) {
        const task = byCode.get(code);
        if (!task || task.title !== title) {
          console.log(`  - ข้าม ${code} ${title} — ${task ? `ในระบบชื่อ "${task.title}"` : "ไม่พบในระบบ"}`);
          continue;
        }
        const have = new Set(task.subtasks.map((s) => s.title));
        const add = list.filter((x) => !have.has(x));
        if (!add.length) continue;
        console.log(`  ${code} ${title}`);
        for (const x of add) console.log(`      + ${x}`);
        subtaskOps.push({ taskId: task.id, code, titles: add });
      }
      if (!subtaskOps.length) console.log("  (ครบอยู่แล้ว)");
    }

    // ---- tasks ----
    const taskOps = [];
    if (PARTS.includes("tasks")) {
      console.log("\nภารกิจใหม่:");
      for (const t of NEW_TASKS) {
        if (titles.has(t.title)) {
          console.log(`  = ${t.title} — มีอยู่แล้ว ข้าม`);
          continue;
        }
        const clash = await prisma.task.findUnique({ where: { code: t.code }, select: { title: true, deleted_at: true } });
        if (clash) throw new Error(`รหัส ${t.code} ถูกใช้แล้วโดย "${clash.title}"${clash.deleted_at ? " (ถูกลบไปแล้ว)" : ""} — หยุดเพื่อไม่ให้ชนกัน`);
        const committee = await prisma.committee.findFirst({
          where: { project_id: projectId, name: t.committee, deleted_at: null },
          select: {
            id: true,
            plans: { where: { deleted_at: null }, orderBy: { created_at: "asc" }, take: 1, select: { id: true } },
            members: { where: { position: { startsWith: "หัวหน้า" }, user: { deleted_at: null } }, take: 1, select: { user: { select: { id: true, name: true } } } }
          }
        });
        if (!committee) throw new Error(`ไม่พบคณะ "${t.committee}"`);
        if (!committee.plans[0]) throw new Error(`คณะ "${t.committee}" ไม่มีแผนงาน`);
        const head = committee.members[0] ? committee.members[0].user : null;
        console.log(`  + ${t.code} ${t.title}  [${t.priority}]`);
        console.log(`      คณะ: ${t.committee} · เจ้าของงาน: ${head ? head.name : "(ไม่มีหัวหน้าคณะ — เว้นว่าง)"}`);
        console.log(`      ${t.start} → ${t.due} · ${PHASES[t.phase]} · งานย่อย ${t.subtasks.length} รายการ`);
        taskOps.push({ t, committeeId: committee.id, planId: committee.plans[0].id, ownerId: head ? head.id : null });
      }
      if (!taskOps.length) console.log("  (ครบอยู่แล้ว)");
    }

    const newSub = subtaskOps.reduce((s, o) => s + o.titles.length, 0);
    const newTaskSub = taskOps.reduce((s, o) => s + o.t.subtasks.length, 0);
    console.log(
      `\nสรุป: ปรับกำหนดเวลา ${scheduleOps.length} ภารกิจ · เพิ่มงานย่อย ${newSub} รายการในภารกิจเดิม · เพิ่มภารกิจใหม่ ${taskOps.length} รายการ (${newTaskSub} งานย่อย)`
    );
    if (!scheduleOps.length && !subtaskOps.length && !taskOps.length) return;
    if (!APPLY) {
      console.log("(ดูก่อนเท่านั้น — ยังไม่ได้บันทึก) ถ้าถูกต้อง รันซ้ำพร้อม --apply");
      return;
    }

    try {
      await prisma.$transaction(
        async (tx) => {
          for (const op of scheduleOps) await tx.task.update({ where: { id: op.id }, data: { ...op.data, updated_by: actorId } });
          for (const op of subtaskOps) {
            await tx.subtask.createMany({
              data: op.titles.map((title) => ({ task_id: op.taskId, title, status: "NOT_STARTED", created_by: actorId }))
            });
          }
          for (const { t, committeeId, planId, ownerId } of taskOps) {
            const task = await tx.task.create({
              data: {
                project_id: projectId,
                committee_id: committeeId,
                plan_id: planId,
                code: t.code,
                title: t.title,
                description: `Priority ${t.priority} | หลักฐานที่ต้องแนบ: ${t.outputs.join(", ")}`,
                success_criteria: `สำเร็จเมื่อดำเนินงานครบและมีหลักฐาน: ${t.outputs.join(", ")}`,
                status: "NOT_STARTED",
                priority: PRIORITY[t.priority],
                start_date: at(t.start, 9),
                due_date: at(t.due, 17),
                owner_id: ownerId,
                reviewer_id: actorId,
                is_critical: t.priority === "P0",
                weight: t.priority === "P0" ? 2 : 1,
                created_by: actorId
              }
            });
            await tx.subtask.createMany({
              data: t.subtasks.map((title) => ({ task_id: task.id, title, status: "NOT_STARTED", created_by: actorId }))
            });
          }
          await tx.auditLog.create({
            data: {
              user_id: actorId,
              project_id: projectId,
              action: "Apply framework 2570 (script)",
              entity_type: "Task",
              entity_id: "",
              new_value: JSON.stringify({
                rescheduled: scheduleOps.map((o) => o.code),
                subtasksAddedTo: subtaskOps.map((o) => o.code),
                newTasks: taskOps.map((o) => o.t.code)
              })
            }
          });
          if (TEST_ROLLBACK) throw new Error("__ROLLBACK__");
        },
        { timeout: 120000, maxWait: 20000 }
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
    console.log("\nบันทึกแล้ว");
  }

  main()
    .catch((e) => {
      console.error("\n!! ผิดพลาด ไม่ได้บันทึกอะไร:", e.message);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}

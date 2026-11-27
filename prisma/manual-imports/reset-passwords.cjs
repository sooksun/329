/* eslint-disable */
/**
 * ตั้งรหัสผ่านสุ่มใหม่ให้บัญชีผู้ใช้ — รันใน container ของเว็บ:
 *
 *   ดูก่อน (ไม่เขียนอะไร):  docker exec -i yunnansports-web node prisma/manual-imports/reset-passwords.cjs
 *   เขียนจริง:              docker exec -i yunnansports-web node prisma/manual-imports/reset-passwords.cjs --apply
 *   (ถ้า image ยังไม่มีไฟล์นี้: docker exec -i yunnansports-web node - --apply < prisma/manual-imports/reset-passwords.cjs)
 *
 * ขอบเขต (ค่าเริ่มต้น = ทุกบัญชีที่ยังใช้งาน ยกเว้น admin):
 *   --include-admin        รวมบัญชี admin ด้วย (ต้องตั้งใจ — ถ้าทำรหัสหาย จะไม่มีใครเข้าจัดการผู้ใช้ได้)
 *   --only=user1,user2     เฉพาะ username ที่ระบุ
 *   --committee="ชื่อคณะ"  เฉพาะสมาชิกของคณะนั้น
 *
 * สิ่งที่ทำ: เปลี่ยน password_hash (bcrypt) ในทรานแซกชันเดียว + บันทึก AuditLog (ไม่เก็บรหัสผ่าน)
 * รหัสผ่านใหม่แสดงบนหน้าจอครั้งเดียว — คัดลอกเก็บทันที ระบบเก็บแต่ hash เรียกดูย้อนหลังไม่ได้
 * รหัสผ่านเดิมใช้ไม่ได้ทันที · ผู้ที่ login ค้างอยู่ยังใช้งานต่อได้จนกว่า session จะหมดอายุ
 * รันซ้ำ = สุ่มรหัสชุดใหม่ทั้งหมดอีกรอบ (ชุดก่อนหน้าใช้ไม่ได้)
 */
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const { PrismaClient } = require("@prisma/client");

const args = process.argv.slice(2);
const APPLY = args.includes("--apply");
const INCLUDE_ADMIN = args.includes("--include-admin");
const TEST_ROLLBACK = process.env.TEST_ROLLBACK === "1"; // ใช้ทดสอบ: ทำทุกอย่างแล้ว rollback
const argValue = (name) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : null;
};
const ONLY = (argValue("only") || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const COMMITTEE = argValue("committee");

const known = new Set(["--apply", "--include-admin"]);
const unknown = args.filter((a) => !known.has(a) && !a.startsWith("--only=") && !a.startsWith("--committee="));

// ตัดตัวอักษรที่สับสนง่าย (0/O, 1/l/I) — รูปแบบ xxxx-xxxx-xxxx อ่าน/พิมพ์ตามง่าย
const ALPHA = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function randomPassword() {
  let s = "";
  for (let i = 0; i < 12; i++) s += ALPHA[crypto.randomInt(ALPHA.length)];
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}

const prisma = new PrismaClient();

async function main() {
  if (unknown.length) throw new Error(`ไม่รู้จักตัวเลือก: ${unknown.join(" ")}`);

  const where = { deleted_at: null };
  if (ONLY.length) where.username = { in: ONLY };
  if (COMMITTEE) where.committeeLinks = { some: { committee: { name: COMMITTEE, deleted_at: null } } };

  let users = await prisma.user.findMany({
    where,
    select: { id: true, username: true, name: true },
    orderBy: { username: "asc" }
  });

  if (ONLY.length) {
    const found = new Set(users.map((u) => u.username));
    const missing = ONLY.filter((u) => !found.has(u));
    if (missing.length) throw new Error(`ไม่พบ username: ${missing.join(", ")}`);
  }
  const skippedAdmin = !INCLUDE_ADMIN && users.some((u) => u.username === "admin");
  if (!INCLUDE_ADMIN) users = users.filter((u) => u.username !== "admin");
  if (users.length === 0) throw new Error("ไม่มีบัญชีที่ตรงเงื่อนไข");

  console.log(`บัญชีที่จะตั้งรหัสผ่านใหม่: ${users.length} บัญชี`);
  if (skippedAdmin) console.log("(ข้าม admin — ใส่ --include-admin ถ้าต้องการรวม)");

  if (!APPLY) {
    for (const u of users) console.log(`  ${u.username}\t${u.name}`);
    console.log("\n(ดูก่อนเท่านั้น — ยังไม่ได้เปลี่ยนรหัสผ่าน) ถ้าถูกต้อง รันซ้ำพร้อม --apply");
    return;
  }

  // สุ่ม + hash ก่อนเปิดทรานแซกชัน (bcrypt ช้า) แล้วเขียนทีเดียว — สำเร็จทั้งหมดหรือไม่เปลี่ยนเลย
  const rows = [];
  for (const u of users) {
    const password = randomPassword();
    rows.push({ ...u, password, hash: await bcrypt.hash(password, 10) });
  }
  const actor = await prisma.user.findFirst({ where: { username: "admin", deleted_at: null }, select: { id: true } });

  let rolledBack = false;
  try {
    await prisma.$transaction(
      async (tx) => {
        for (const r of rows) {
          await tx.user.update({ where: { id: r.id }, data: { password_hash: r.hash } });
        }
        await tx.auditLog.create({
          data: {
            user_id: actor?.id ?? null,
            action: "Reset passwords (script)",
            entity_type: "User",
            entity_id: "",
            new_value: JSON.stringify({ count: rows.length, usernames: rows.map((r) => r.username) })
          }
        });
        if (TEST_ROLLBACK) throw new Error("__ROLLBACK__");
      },
      { timeout: 120000, maxWait: 20000 }
    );
  } catch (e) {
    if (e.message !== "__ROLLBACK__") throw e;
    rolledBack = true;
  }

  if (rolledBack) {
    console.log("\nทดสอบเสร็จ (TEST_ROLLBACK: ทุกอย่างถูกย้อนกลับ ไม่มีการเปลี่ยนรหัสผ่าน)");
    return;
  }

  console.log("\n================ รหัสผ่านใหม่ (แสดงครั้งเดียว — คัดลอกเก็บไว้แล้วแจกรายคน) ================");
  console.log("username\tpassword\tname");
  for (const r of rows) console.log(`${r.username}\t${r.password}\t${r.name}`);
  console.log(`\nบันทึกแล้ว ${rows.length} บัญชี — แจ้งผู้ใช้ให้เปลี่ยนรหัสผ่านเองที่ /profile หลัง login ครั้งแรก`);
}

main()
  .catch((e) => {
    console.error("\n!! ผิดพลาด ไม่ได้เปลี่ยนรหัสผ่าน:", e.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

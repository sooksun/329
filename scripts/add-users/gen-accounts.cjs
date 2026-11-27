// สร้างบัญชีผู้ใช้ฝ่ายละ N คน (ค่าเริ่มต้น 10) พร้อมรหัสผ่านสุ่มรายคน
// usage: node scripts/add-users/gen-accounts.cjs [perCommittee=10]
// ผลลัพธ์ (อยู่ใน storage/credentials/ ซึ่ง gitignore — ห้าม commit):
//   - accounts-<date>.csv / .html  : ใบรายชื่อ username + password (plaintext) สำหรับแจกผู้ใช้
//   - apply-<date>.js              : สคริปต์เพิ่มผู้ใช้ (มีแต่ bcrypt hash) รันได้ทั้ง local และ production
//       local:      node storage/credentials/apply-<date>.js
//       production: docker exec -i yunnansports-web node - < apply-<date>.js
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");

const PER = Number(process.argv[2] || 10);
const ROOT = path.join(__dirname, "..", "..");
const OUT = path.join(ROOT, "storage", "credentials");
const stamp = new Date().toISOString().slice(0, 10);

// ชื่อฝ่ายต้องตรงกับ Committee.name ใน DB
const groups = [
  { abbr: "gov", committee: "อำนวยการและการเงิน", label: "ฝ่ายอำนวยการและการเงิน", finance: true },
  { abbr: "ops", committee: "กีฬา สถานที่ และความปลอดภัย", label: "ฝ่ายกีฬา สถานที่ และความปลอดภัย" },
  { abbr: "host", committee: "พิธีการ สวัสดิการ และประชาสัมพันธ์", label: "ฝ่ายพิธีการ สวัสดิการ และประชาสัมพันธ์" },
  { abbr: "mis", committee: "เอกสารและติดตามงาน", label: "ฝ่ายเอกสารและติดตามงาน" },
];

// ตัดตัวอักษรที่สับสนง่าย (0/O, 1/l/I)
const ALPHA = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const randPass = () => {
  let s = "";
  while (s.length < 8) s += ALPHA[crypto.randomInt(ALPHA.length)];
  return s.slice(0, 4) + "-" + s.slice(4) + crypto.randomInt(10);
};

const accounts = [];
for (const g of groups) {
  for (let i = 1; i <= PER; i++) {
    const nn = String(i).padStart(2, "0");
    const password = randPass();
    accounts.push({
      username: `${g.abbr}${nn}`,
      name: `เจ้าหน้าที่${g.label.replace(/^ฝ่าย/, "ฝ่าย")} ${nn}`,
      committee: g.committee,
      label: g.label,
      roles: g.finance ? ["Task Owner", "Finance Officer"] : ["Task Owner"],
      password,
      hash: bcrypt.hashSync(password, 10),
    });
  }
}

fs.mkdirSync(OUT, { recursive: true });

// 1) CSV (UTF-8 BOM ให้ Excel อ่านภาษาไทยได้)
const csv = ["ฝ่าย,ชื่อผู้ใช้ (username),รหัสผ่าน (password),ชื่อที่แสดง"]
  .concat(accounts.map(a => [a.label, a.username, a.password, a.name].map(v => `"${v}"`).join(",")))
  .join("\r\n");
fs.writeFileSync(path.join(OUT, `accounts-${stamp}.csv`), "﻿" + csv);

// 2) HTML ใบรายชื่อ (พิมพ์เป็น PDF ได้)
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
let sections = "";
for (const g of groups) {
  const rows = accounts.filter(a => a.committee === g.committee)
    .map((a, i) => `<tr><td class="n">${i + 1}</td><td class="m">${esc(a.username)}</td><td class="m">${esc(a.password)}</td><td>${esc(a.name)}</td><td>${esc(a.roles.join(", "))}</td></tr>`).join("");
  sections += `<section><h2>${esc(g.label)}</h2><table><thead><tr><th>#</th><th>ชื่อผู้ใช้</th><th>รหัสผ่าน</th><th>ชื่อที่แสดง (แก้ได้ที่ “โปรไฟล์ของฉัน”)</th><th>สิทธิ์</th></tr></thead><tbody>${rows}</tbody></table></section>`;
}
fs.writeFileSync(path.join(OUT, `accounts-${stamp}.html`), `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>บัญชีผู้ใช้ MIS 329</title><style>
@page{size:A4;margin:14mm 12mm}body{font-family:"Leelawadee UI",Tahoma,sans-serif;font-size:10pt;color:#1b1f24}
h1{font-size:16pt;margin:0 0 1mm}.sub{color:#555;margin:0 0 4mm}.warn{background:#fff7ed;border:1px solid #fdba74;padding:2mm 3mm;border-radius:1.5mm;font-size:9pt;margin-bottom:4mm}
h2{font-size:12pt;color:#1f3b57;margin:5mm 0 1.5mm}section{break-inside:avoid}
table{width:100%;border-collapse:collapse}th,td{border:1px solid #d6dbe1;padding:1.3mm 2mm;text-align:left}th{background:#eef2f6;font-size:9pt}
.n{text-align:center;width:7mm}.m{font-family:Consolas,monospace;font-size:10.5pt}
</style></head><body><h1>บัญชีผู้ใช้ระบบ MIS กีฬา 329 — ฝ่ายละ ${PER} คน</h1>
<p class="sub">สร้างเมื่อ ${stamp} · รวม ${accounts.length} บัญชี</p>
<div class="warn"><b>เอกสารลับ:</b> แจกเฉพาะเจ้าของบัญชี · ผู้ใช้ควรเปลี่ยนรหัสผ่านและชื่อจริงที่เมนู “โปรไฟล์ของฉัน” หลังเข้าใช้ครั้งแรก</div>
${sections}</body></html>`);

// 3) สคริปต์ apply (ไม่มี plaintext) — idempotent: ข้าม username ที่มีอยู่แล้ว ไม่แก้รหัสผ่านเดิม
const payload = accounts.map(({ username, name, committee, roles, hash }) => ({ username, name, committee, roles, hash }));
const apply = `// เพิ่มบัญชีผู้ใช้ฝ่ายงาน ${accounts.length} บัญชี (สร้างโดย scripts/add-users/gen-accounts.cjs ${stamp})
// ไม่ลบ/ไม่แก้ข้อมูลเดิม: username ที่มีอยู่แล้วจะถูกข้าม
const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [process.cwd()] }));
const p = new PrismaClient();
const ACCOUNTS = ${JSON.stringify(payload)};
(async () => {
  const roles = await p.role.findMany({ where: { name: { in: ["Task Owner", "Finance Officer"] } } });
  const roleId = Object.fromEntries(roles.map(r => [r.name, r.id]));
  for (const n of ["Task Owner", "Finance Officer"]) if (!roleId[n]) throw new Error("ไม่พบ role: " + n);
  let created = 0, skipped = 0;
  for (const a of ACCOUNTS) {
    const committees = await p.committee.findMany({ where: { name: a.committee, deleted_at: null }, select: { id: true, project: { select: { organization_id: true } } } });
    if (!committees.length) throw new Error("ไม่พบฝ่าย: " + a.committee);
    if (await p.user.findUnique({ where: { username: a.username } })) { skipped++; console.log("skip (มีอยู่แล้ว)", a.username); continue; }
    await p.$transaction(async tx => {
      const u = await tx.user.create({ data: { username: a.username, name: a.name, password_hash: a.hash, roles: { create: a.roles.map(r => ({ role_id: roleId[r] })) } } });
      for (const org of [...new Set(committees.map(c => c.project.organization_id))])
        await tx.organizationMember.create({ data: { organization_id: org, user_id: u.id } });
      for (const c of committees)
        await tx.committeeMember.create({ data: { committee_id: c.id, user_id: u.id, position: "เจ้าหน้าที่" } });
    });
    created++;
  }
  console.log(\`เสร็จ: สร้างใหม่ \${created} บัญชี, ข้าม \${skipped} บัญชี\`);
})().catch(e => { console.error("ERROR:", e.message); process.exit(1); }).finally(() => p.$disconnect());
`;
fs.writeFileSync(path.join(OUT, `apply-${stamp}.js`), apply);

console.log(`สร้าง ${accounts.length} บัญชี → ${OUT}`);

// usage: node gen.js data.json out.html [sourceLabel]
const fs = require('fs');
const [, , inFile, outFile, srcLabel = 'production'] = process.argv;
const d = JSON.parse(fs.readFileSync(inFile, 'utf8').replace(/^\uFEFF/, ''));
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ST = { NOT_STARTED: ['ยังไม่เริ่ม', 'ns'], IN_PROGRESS: ['กำลังดำเนินการ', 'ip'], SUBMITTED: ['ส่งตรวจแล้ว', 'sb'], DONE: ['เสร็จแล้ว', 'dn'], DELAYED: ['ล่าช้า', 'dl'], BLOCKED: ['ติดขัด', 'dl'], CANCELLED: ['ยกเลิก', 'ns'] };
const st = s => { const [l, c] = ST[s] || [s, 'ns']; return `<span class="st ${c}">${l}</span>`; };
const thMonths = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const thDate = iso => { const [y, m, dd] = iso.slice(0, 10).split('-').map(Number); return `${dd} ${thMonths[m - 1]} ${y + 543}`; };
const bar = (v) => `<div class="pc"><div class="bar"><i style="width:${Math.max(0, Math.min(100, v))}%"></i></div><b>${v}%</b></div>`;
const avg = a => a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : 0;
const done = s => s === 'DONE';

const at = new Date(d.at);
const atTxt = `${thDate(d.at)} เวลา ${at.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' })} น.`;

let body = '';
let summaryRows = '';
let tot = { t: 0, td: 0, s: 0, sd: 0, rp: [], vp: [] };
for (const [pid, pname, edition] of d.pj) {
  const cms = d.cm.filter(c => c[1] === pid);
  const ptasks = d.tk.filter(t => cms.some(c => c[0] === t[0]));
  if (!ptasks.length) continue;
  body += `<h1 class="proj">${esc(pname)} <small>${esc(edition)}</small></h1>`;
  for (const [cid, , cname, cowner] of cms) {
    const ts = ptasks.filter(t => t[0] === cid);
    if (!ts.length) continue;
    const subs = ts.flatMap(t => t[8]);
    const rp = avg(ts.map(t => t[5])), vp = avg(ts.map(t => t[6]));
    const tdn = ts.filter(t => done(t[3])).length, sdn = subs.filter(s => done(s[2])).length;
    tot.t += ts.length; tot.td += tdn; tot.s += subs.length; tot.sd += sdn; tot.rp.push(...ts.map(t => t[5])); tot.vp.push(...ts.map(t => t[6]));
    summaryRows += `<tr><td>${esc(pname)}</td><td>${esc(cname)}</td><td>${esc(cowner)}</td><td class="n">${tdn}/${ts.length}</td><td class="n">${sdn}/${subs.length}</td><td>${bar(rp)}</td><td>${bar(vp)}</td></tr>`;
    body += `<section class="cm"><h2>ฝ่าย${esc(cname)}</h2><p class="meta">หัวหน้าฝ่าย: <b>${esc(cowner)}</b> · งานหลัก ${ts.length} งาน (เสร็จ ${tdn}) · งานรอง ${subs.length} งาน (เสร็จ ${sdn}) · ความคืบหน้าเฉลี่ย ${rp}% (ตรวจรับแล้ว ${vp}%)</p>
<table class="tk"><colgroup><col style="width:9%"><col style="width:37%"><col style="width:18%"><col style="width:11%"><col style="width:11%"><col style="width:14%"></colgroup>
<thead><tr><th>รหัส</th><th>งานหลัก / งานรอง</th><th>ผู้รับผิดชอบ</th><th>กำหนดเสร็จ</th><th>สถานะ</th><th>% เสร็จ (รายงาน / ตรวจรับ)</th></tr></thead>`;
    for (const [, code, title, status, due, trp, tvp, owner, sts] of ts) {
      body += `<tbody class="grp"><tr class="main"><td class="code">${esc(code)}</td><td><b>${esc(title)}</b></td><td>${esc(owner) || '<i class="na">ยังไม่กำหนด</i>'}</td><td>${thDate(due)}</td><td>${st(status)}</td><td>${bar(trp)}<div class="vp">ตรวจรับ ${tvp}%</div></td></tr>`;
      sts.forEach(([stitle, sowner, sstatus, srp, svp], i) => {
        body += `<tr class="sub"><td class="code">${esc(code)}.${i + 1}</td><td>↳ ${esc(stitle)}</td><td>${esc(sowner) || '<i class="na">ยังไม่กำหนด</i>'}</td><td></td><td>${st(sstatus)}</td><td>${bar(srp)}<div class="vp">ตรวจรับ ${svp}%</div></td></tr>`;
      });
      body += `</tbody>`;
    }
    body += `</table></section>`;
  }
}

const html = `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>รายงานสถานะงาน MIS 329</title><style>
@page{size:A4 landscape;margin:12mm 10mm 14mm}
*{box-sizing:border-box}body{font-family:"Leelawadee UI",Tahoma,sans-serif;font-size:9.5pt;color:#1b1f24;margin:0}
.cover h1{font-size:20pt;margin:0 0 2mm}.cover .sub{color:#555;margin:0 0 5mm}
.kpis{display:flex;gap:4mm;margin:0 0 5mm}.kpi{flex:1;border:1px solid #d6dbe1;border-radius:2mm;padding:3mm 4mm}.kpi .v{font-size:17pt;font-weight:700}.kpi .l{color:#555;font-size:8.5pt}
h1.proj{font-size:14pt;margin:0 0 3mm;padding:2mm 3mm;background:#1f3b57;color:#fff;border-radius:1.5mm;break-before:page}h1.proj small{font-weight:400;font-size:9.5pt;opacity:.85;margin-left:2mm}
h2{font-size:12pt;margin:4mm 0 1mm;color:#1f3b57;break-after:avoid}.meta{margin:0 0 2mm;color:#444;font-size:9pt;break-after:avoid}
table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{border:1px solid #d6dbe1;padding:1.2mm 2mm;vertical-align:middle;text-align:left;overflow-wrap:anywhere}
thead th{background:#eef2f6;font-weight:700;font-size:9pt}thead{display:table-header-group}
tr{break-inside:avoid}tr.main td{background:#f7f9fb;border-top:1.5px solid #9fb0c2}tr.sub td{font-size:9pt;color:#333}tr.sub td:nth-child(2){padding-left:5mm}
.code{font-family:Consolas,monospace;font-size:8.5pt;color:#555}.n{text-align:center}.na{color:#b45309}
.pc{display:flex;align-items:center;gap:2mm}.bar{flex:1;height:2.2mm;background:#e5e9ee;border-radius:1mm;overflow:hidden}.bar i{display:block;height:100%;background:#2f7d4f}.pc b{min-width:9mm;text-align:right;font-size:8.5pt}
.vp{font-size:7.5pt;color:#666;margin-top:.5mm}
.st{display:inline-block;padding:.3mm 1.8mm;border-radius:3mm;font-size:8pt;white-space:nowrap}.ns{background:#eceff3;color:#444}.ip{background:#dbeafe;color:#1e40af}.sb{background:#ede9fe;color:#5b21b6}.dn{background:#dcfce7;color:#166534}.dl{background:#fee2e2;color:#991b1b}
.note{color:#555;font-size:8.5pt;margin-top:3mm;line-height:1.5}
</style></head><body>
<div class="cover"><h1>รายงานสถานะงานทั้งหมด — ระบบ MIS กีฬา 329 ชาวจีนยูนาน</h1>
<p class="sub">ข้อมูลจากระบบ (${esc(srcLabel)}) ณ วันที่ ${atTxt} · จัดแยกตามฝ่าย → งานหลัก → งานรอง</p>
<div class="kpis"><div class="kpi"><div class="v">${tot.td}/${tot.t}</div><div class="l">งานหลักที่เสร็จแล้ว</div></div><div class="kpi"><div class="v">${tot.sd}/${tot.s}</div><div class="l">งานรองที่เสร็จแล้ว</div></div><div class="kpi"><div class="v">${avg(tot.rp)}%</div><div class="l">ความคืบหน้าเฉลี่ย (ตามที่รายงาน)</div></div><div class="kpi"><div class="v">${avg(tot.vp)}%</div><div class="l">ความคืบหน้าที่ตรวจรับแล้ว</div></div></div>
<table><colgroup><col style="width:17%"><col style="width:20%"><col style="width:15%"><col style="width:9%"><col style="width:9%"><col style="width:15%"><col style="width:15%"></colgroup>
<thead><tr><th>โครงการ</th><th>ฝ่าย</th><th>หัวหน้าฝ่าย</th><th>งานหลักเสร็จ</th><th>งานรองเสร็จ</th><th>% เฉลี่ย (รายงาน)</th><th>% เฉลี่ย (ตรวจรับ)</th></tr></thead><tbody>${summaryRows}</tbody></table>
<p class="note"><b>คำอธิบาย:</b> “% รายงาน” = ความคืบหน้าที่ผู้รับผิดชอบรายงาน · “% ตรวจรับ” = ความคืบหน้าที่ผ่านการตรวจหลักฐานแล้ว · งานถือว่า “เสร็จ” เมื่อสถานะเป็น <span class="st dn">เสร็จแล้ว</span> (หลักฐานอนุมัติ + ตรวจรับ 100%) · ค่าเฉลี่ยเป็นค่าเฉลี่ยอย่างง่ายของงานหลักในฝ่าย</p></div>
${body}</body></html>`;
fs.writeFileSync(outFile, html);
console.log('ok', JSON.stringify({t:tot.t,td:tot.td,s:tot.s,sd:tot.sd}));

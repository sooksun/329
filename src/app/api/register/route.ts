import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// endpoint สาธารณะ (ไม่ต้อง login) → จำกัดจำนวนต่อ IP แบบ in-memory เหมือน login-rate-limit (เพียงพอสำหรับ instance เดียว)
const WINDOW_MS = 15 * 60 * 1000;
const MAX_PER_IP = 5;
const MAX_TRACKED_IPS = 5000;
const hits = new Map<string, { count: number; firstAt: number }>();

function clientIp(request: Request) {
  // ใช้ค่าท้ายสุดของ x-forwarded-for (ที่ reverse proxy เติม) — ค่าแรกผู้ใช้ปลอมได้
  return request.headers.get("x-forwarded-for")?.split(",").pop()?.trim() || "unknown";
}

function allow(ip: string) {
  const now = Date.now();
  const rec = hits.get(ip);
  if (!rec || now - rec.firstAt > WINDOW_MS) {
    if (hits.size >= MAX_TRACKED_IPS) hits.clear();
    hits.set(ip, { count: 1, firstAt: now });
    return true;
  }
  rec.count += 1;
  return rec.count <= MAX_PER_IP;
}

function text(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max + 1) : "";
}

export async function POST(request: Request) {
  if (!allow(clientIp(request))) {
    return NextResponse.json({ error: "ส่งแบบฟอร์มบ่อยเกินไป กรุณาลองใหม่ภายหลัง" }, { status: 429 });
  }

  const body = await request.json().catch(() => null);
  const village = text(body?.village, 120);
  const contactName = text(body?.contactName, 120);
  const phone = text(body?.phone, 32);
  const email = text(body?.email, 191);

  if (!village || !contactName || !phone) {
    return NextResponse.json({ error: "กรุณากรอกหมู่บ้าน ชื่อผู้ติดต่อ และเบอร์โทรให้ครบ" }, { status: 400 });
  }
  if (village.length > 120 || contactName.length > 120 || email.length > 191) {
    return NextResponse.json({ error: "ข้อมูลยาวเกินไป" }, { status: 400 });
  }
  if (!/^[0-9+\-\s()]{6,32}$/.test(phone)) {
    return NextResponse.json({ error: "รูปแบบเบอร์โทรไม่ถูกต้อง" }, { status: 400 });
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "รูปแบบอีเมลไม่ถูกต้อง" }, { status: 400 });
  }

  await prisma.teamRegistration.create({
    data: { village, contact_name: contactName, phone, email: email || null }
  });
  return NextResponse.json({ ok: true }, { status: 201 });
}

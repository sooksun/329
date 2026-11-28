import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiSession } from "@/server/auth/session";
import { getCommitteeAccessContext } from "@/server/auth/committee-access";
import { canDownloadFile, canViewTask, forbiddenResponse } from "@/server/permissions/assert";
import { userCanAccessProject } from "@/server/tenant/project-access";
import { openObjectStream } from "@/server/storage/object-store";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;
  if (!canDownloadFile(auth.user)) return forbiddenResponse();

  const { id } = await context.params;
  const fileAsset = await prisma.fileAsset.findFirst({
    where: { id, deleted_at: null }
  });
  // คืน 404 (ไม่ใช่ 403) เมื่อไฟล์อยู่นอกโปรเจกต์ที่ผู้ใช้เข้าถึงได้ — กัน IDOR ข้ามคณะ/โปรเจกต์
  if (!fileAsset || !(await userCanAccessProject(auth.user, fileAsset.project_id))) {
    return NextResponse.json({ error: "ไม่พบไฟล์" }, { status: 404 });
  }

  // ไฟล์ที่เป็นหลักฐานของภารกิจ: ดาวน์โหลดได้เฉพาะผู้ที่เห็นภารกิจนั้น (ผู้ใช้ทั่วไป = งานของตนเอง)
  // ตอบ 404 เหมือนไฟล์ไม่มีอยู่ — ไม่บอกว่าไฟล์ของงานคนอื่นมีจริง
  const evidenceTasks = await prisma.evidence.findMany({
    where: { file_asset_id: fileAsset.id, deleted_at: null, task_id: { not: null } },
    select: {
      task: {
        select: {
          committee_id: true,
          owner_id: true,
          reviewer_id: true,
          subtasks: { where: { deleted_at: null }, select: { owner_id: true } }
        }
      }
    }
  });
  if (evidenceTasks.length) {
    const access = await getCommitteeAccessContext(auth.user, fileAsset.project_id);
    const allowed = evidenceTasks.some((item) => item.task && canViewTask(auth.user, item.task, access));
    if (!allowed) return NextResponse.json({ error: "ไม่พบไฟล์" }, { status: 404 });
  }

  try {
    const webStream = await openObjectStream(fileAsset);
    const safeName = fileAsset.original_filename.replace(/[^\w.\-()\u0E00-\u0E7F ]+/g, "_");
    return new NextResponse(webStream, {
      headers: {
        "Content-Type": fileAsset.mime_type || "application/octet-stream",
        "Content-Length": String(fileAsset.byte_size),
        // attachment + nosniff: กันไฟล์อัปโหลด (เช่น .html/.svg) รันเป็นสคริปต์ใน origin เดียวกัน
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(safeName)}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store"
      }
    });
  } catch {
    return NextResponse.json({ error: "ไม่พบไฟล์บนที่เก็บข้อมูล" }, { status: 404 });
  }
}

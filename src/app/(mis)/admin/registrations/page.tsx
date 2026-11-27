import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { PageHeader, PageStack } from "@/components/page/page-layout";
import { Card } from "@/components/ui";
import { authOptions } from "@/lib/auth";
import { formatThaiDateTimeShort } from "@/lib/format-date";
import { prisma } from "@/lib/prisma";
import { can, permissions } from "@/lib/rbac";
import { getSessionUser } from "@/server/auth/session";

export const metadata: Metadata = {
  title: "แจ้งความประสงค์เข้าร่วม"
};
export const dynamic = "force-dynamic";

const MAX_ROWS = 500;

export default async function AdminRegistrationsPage() {
  const session = await getServerSession(authOptions);
  const user = getSessionUser(session);
  if (!user) redirect("/login");
  // มีข้อมูลติดต่อส่วนบุคคล (เบอร์โทร/อีเมล) → เฉพาะ admin
  if (!can(user.roles, permissions.admin)) redirect("/dashboard");

  const [total, rows] = await Promise.all([
    prisma.teamRegistration.count(),
    prisma.teamRegistration.findMany({ orderBy: { created_at: "desc" }, take: MAX_ROWS })
  ]);

  return (
    <PageStack>
      <PageHeader
        title="แจ้งความประสงค์เข้าร่วม"
        subtitle={
          total > MAX_ROWS
            ? `ข้อมูลจากแบบฟอร์มหน้า /register — แสดง ${MAX_ROWS} รายการล่าสุดจากทั้งหมด ${total} รายการ`
            : `ข้อมูลจากแบบฟอร์มหน้า /register — ทั้งหมด ${total} รายการ`
        }
      />
      <Card className="p-4 sm:p-6">
        {rows.length === 0 ? (
          <p className="text-sm text-[#667085]">ยังไม่มีผู้แจ้งความประสงค์</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-[640px] w-full text-left text-sm">
              <thead className="bg-[#fbfaf5] text-xs font-black uppercase text-[#667085]">
                <tr>
                  <th className="px-3 py-2">เวลาที่ส่ง</th>
                  <th className="px-3 py-2">หมู่บ้าน / ทีม</th>
                  <th className="px-3 py-2">ผู้ติดต่อ</th>
                  <th className="px-3 py-2">เบอร์โทร</th>
                  <th className="px-3 py-2">อีเมล</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-t border-[#eee9dc]">
                    <td className="whitespace-nowrap px-3 py-2">{formatThaiDateTimeShort(row.created_at)}</td>
                    <td className="px-3 py-2 font-bold">{row.village}</td>
                    <td className="px-3 py-2">{row.contact_name}</td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <a href={`tel:${row.phone.replace(/[^0-9+]/g, "")}`} className="underline">
                        {row.phone}
                      </a>
                    </td>
                    <td className="px-3 py-2">{row.email ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </PageStack>
  );
}

import { notFound } from "next/navigation";
import { TasksExportActions, TaskExportDownloadButton } from "@/components/tasks-export-actions";
import { MetricGrid, MetricTile, PageHeader, PageLink, PageStack, SectionCard } from "@/components/page/page-layout";
import { TASK_EXPORT_HEADERS } from "@/lib/task-export";
import { getTaskExportPageData } from "@/server/project/loaders/task-export";

const PAGE_SIZE = 40;

/** เลขหน้าที่จะแสดงเป็นปุ่ม: หน้าแรก หน้าสุดท้าย และรอบหน้าปัจจุบัน — null คือจุดไข่ปลา */
function pageWindow(current: number, total: number): Array<number | null> {
  const wanted = new Set([1, total, current - 1, current, current + 1]);
  const pages = [...wanted].filter((page) => page >= 1 && page <= total).sort((a, b) => a - b);
  const result: Array<number | null> = [];
  for (const page of pages) {
    const previous = result[result.length - 1];
    if (typeof previous === "number" && page - previous > 1) result.push(null);
    result.push(page);
  }
  return result;
}

type TaskExportPageProps = {
  searchParams?: Promise<{ committee?: string; page?: string }>;
};

export default async function TaskExportPage({ searchParams }: TaskExportPageProps) {
  const params = (await searchParams) ?? {};
  const committeeId = params.committee?.trim() || undefined;
  const data = await getTaskExportPageData(committeeId);
  if (!data) notFound();

  const totalRows = data.rows.length;
  const totalPages = Math.max(1, Math.ceil(totalRows / PAGE_SIZE));
  const requestedPage = Number.parseInt(params.page ?? "1", 10);
  // เลขหน้าที่ไม่ถูกต้องหรือเกินช่วง (เช่น เปลี่ยนตัวกรองแล้วแถวลดลง) ให้ตกมาอยู่ในช่วงที่มีจริง
  const page = Math.min(totalPages, Math.max(1, Number.isFinite(requestedPage) ? requestedPage : 1));
  const firstIndex = (page - 1) * PAGE_SIZE;
  const previewRows = data.rows.slice(firstIndex, firstIndex + PAGE_SIZE);
  const pageHref = (target: number) => {
    const query = new URLSearchParams();
    if (committeeId) query.set("committee", committeeId);
    if (target > 1) query.set("page", String(target));
    const text = query.toString();
    return text ? `/tasks/export?${text}` : "/tasks/export";
  };

  return (
    <PageStack>
      <PageHeader
        title="ส่งออกภารกิจและงานย่อย"
        subtitle={`${data.project.name} · ${data.summary.taskCount} ภารกิจ · ${data.summary.subtaskCount} งานย่อย · ${data.summary.rowCount} แถวในไฟล์`}
        actions={
          <>
            <PageLink href="/tasks">กลับบอร์ดภารกิจ</PageLink>
            <TasksExportActions committeeId={data.selectedCommitteeId} />
          </>
        }
      />

      <MetricGrid columns="responsive">
        <MetricTile label="ภารกิจ" value={data.summary.taskCount} note="ตามสิทธิ์ที่เห็น" />
        <MetricTile label="งานย่อย" value={data.summary.subtaskCount} note="รวมทุกภารกิจ" />
        <MetricTile label="แถวส่งออก" value={data.summary.rowCount} note="1 แถวต่อ 1 งานย่อย" />
      </MetricGrid>

      <SectionCard title="ตัวกรองคณะ">
        <div className="flex flex-wrap gap-2">
          <PageLink href="/tasks/export" active={!committeeId}>
            ทุกคณะ
          </PageLink>
          {data.committees.map((committee) => (
            <PageLink key={committee.id} href={`/tasks/export?committee=${committee.id}`} active={committeeId === committee.id}>
              {committee.name}
            </PageLink>
          ))}
        </div>
      </SectionCard>

      <SectionCard title="คอลัมน์ในไฟล์ส่งออก">
        <ul className="grid gap-2 text-sm text-[#475467] sm:grid-cols-2">
          {TASK_EXPORT_HEADERS.map((header) => (
            <li key={header.key}>
              <b className="text-[#101827]">{header.label}</b>
              <span className="text-[#667085]"> ({header.key})</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs leading-relaxed text-[#667085]">
          งานย่อยใช้ฟิลด์ <b>notes</b> เป็นรายละเอียด (description) — เกณฑ์ความสำเร็จของงานย่อยยังว่างในระบบ จึงส่งออกเป็นค่าว่าง
          ภารกิจที่ไม่มีงานย่อยจะมี 1 แถวโดยคอลัมน์งานย่อยว่าง
        </p>
      </SectionCard>

      <SectionCard
        title="ข้อมูลที่จะส่งออก"
        action={
          <TaskExportDownloadButton
            format="csv"
            committeeId={data.selectedCommitteeId}
            variant="ghost"
            label="ดาวน์โหลด CSV ทั้งหมด"
            className="w-full sm:w-auto"
          />
        }
      >
        <div className="mis-table-scroll -mx-1 px-1">
          <table className="w-full min-w-[960px] text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b text-[#667085]">
                {TASK_EXPORT_HEADERS.map((header) => (
                  <th key={header.key} className="px-2 py-2 font-bold">
                    {header.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {previewRows.map((row, index) => (
                <tr key={`${row.task_code}-${firstIndex + index}`} className="border-b border-[#f0ebe0] align-top">
                  {TASK_EXPORT_HEADERS.map((header) => (
                    <td key={header.key} className="max-w-[220px] px-2 py-2 whitespace-pre-wrap break-words">
                      {row[header.key] || "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!previewRows.length ? <p className="text-sm text-[#667085]">ไม่มีข้อมูลตามตัวกรองนี้</p> : null}
        {previewRows.length ? (
          <nav aria-label="เลือกหน้าของตาราง" className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#667085]">
              แสดงแถว {firstIndex + 1}–{firstIndex + previewRows.length} จาก {totalRows} แถว
            </p>
            {totalPages > 1 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {page > 1 ? <PageLink href={pageHref(page - 1)}>ก่อนหน้า</PageLink> : null}
                {pageWindow(page, totalPages).map((target, index) =>
                  target === null ? (
                    <span key={`gap-${index}`} className="px-1 text-sm text-[#667085]">
                      …
                    </span>
                  ) : (
                    <PageLink key={target} href={pageHref(target)} active={target === page}>
                      {target}
                    </PageLink>
                  )
                )}
                {page < totalPages ? <PageLink href={pageHref(page + 1)}>ถัดไป</PageLink> : null}
              </div>
            ) : null}
          </nav>
        ) : null}
      </SectionCard>
    </PageStack>
  );
}

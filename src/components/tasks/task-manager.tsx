"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { readApiError } from "@/lib/messages";
import { completionModeLabels, type TaskCompletionMode } from "@/lib/rules";
import { toastConfirm, toastCreated, toastDeleted, toastError, toastSaved } from "@/lib/toast";

export type ManagedSubtask = { id: string; title: string };

export type ManagedTask = {
  id: string;
  code: string;
  title: string;
  description: string;
  success_criteria: string;
  completion_mode: TaskCompletionMode;
  priority: string;
  status: string;
  start_date: string;
  due_date: string;
  due_label: string;
  /** ผู้ใช้ปัจจุบันแก้/ลบภารกิจนี้ได้ (หัวหน้าคณะ: เฉพาะงานของตนเอง) */
  can_manage: boolean;
  committee_id: string;
  committee_name: string;
  owner_id: string;
  owner_name: string;
  subtasks: ManagedSubtask[];
};

export type ManagedCommittee = { id: string; name: string; members: { id: string; name: string }[] };

const priorities: [string, string][] = [
  ["CRITICAL", "P0 · สำคัญมาก"],
  ["HIGH", "P1 · สูง"],
  ["MEDIUM", "P2 · ปานกลาง"],
  ["LOW", "P3 · ต่ำ"]
];
const priorityShort: Record<string, string> = { CRITICAL: "P0", HIGH: "P1", MEDIUM: "P2", LOW: "P3" };

/** ข้อความเกณฑ์ตั้งต้นของแต่ละวิธีปิดงาน — ใช้เติมให้อัตโนมัติเมื่อผู้ใช้ยังไม่ได้เขียนเกณฑ์เอง */
const defaultCriteria: Record<TaskCompletionMode, string> = {
  EVIDENCE: "สำเร็จเมื่อดำเนินงานครบและมีหลักฐานแนบ",
  OWNER_CONFIRM: "ยืนยันจากเจ้าของงานว่าเสร็จ (ไม่ต้องแนบเอกสารหรือรูปภาพ)"
};

const inputClass = "mt-1 w-full rounded border border-[#d8d1c1] bg-white px-2 py-2 text-sm";

type FormState = {
  id: string | null;
  committee_id: string;
  title: string;
  description: string;
  success_criteria: string;
  completion_mode: TaskCompletionMode;
  priority: string;
  start_date: string;
  due_date: string;
  owner_id: string;
  subtasks: string;
};

async function api(url: string, method: string, body?: unknown) {
  const response = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  if (!response.ok) throw new Error(await readApiError(response, "ทำรายการไม่สำเร็จ"));
}

export function TaskManager({
  tasks,
  committees,
  manageCommitteeIds,
  today
}: {
  tasks: ManagedTask[];
  committees: ManagedCommittee[];
  /** คณะที่ผู้ใช้เพิ่ม/แก้/ลบภารกิจได้ */
  manageCommitteeIds: string[];
  today: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [committeeFilter, setCommitteeFilter] = useState("");
  const [query, setQuery] = useState("");
  const [form, setForm] = useState<FormState | null>(null);
  const [subtaskEdit, setSubtaskEdit] = useState<{ id: string; title: string } | null>(null);
  const [subtaskAdd, setSubtaskAdd] = useState<{ taskId: string; title: string } | null>(null);

  const manageable = useMemo(() => new Set(manageCommitteeIds), [manageCommitteeIds]);
  const manageCommittees = committees.filter((committee) => manageable.has(committee.id));
  const canAdd = manageCommittees.length > 0;

  const visible = useMemo(() => {
    const text = query.trim().toLowerCase();
    return tasks.filter((task) => {
      if (committeeFilter && task.committee_id !== committeeFilter) return false;
      if (!text) return true;
      return [task.code, task.title, task.description, task.success_criteria, task.owner_name, ...task.subtasks.map((s) => s.title)]
        .join(" ")
        .toLowerCase()
        .includes(text);
    });
  }, [tasks, committeeFilter, query]);

  async function run(action: () => Promise<void>, onSuccess: () => void) {
    setBusy(true);
    try {
      await action();
      onSuccess();
      router.refresh();
    } catch (error) {
      toastError(error instanceof Error ? error.message : "ทำรายการไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  function openCreate() {
    const committee = manageCommittees.find((c) => c.id === committeeFilter) ?? manageCommittees[0];
    setForm({
      id: null,
      committee_id: committee?.id ?? "",
      title: "",
      description: "",
      success_criteria: defaultCriteria.OWNER_CONFIRM,
      completion_mode: "OWNER_CONFIRM",
      priority: "MEDIUM",
      start_date: today,
      due_date: today,
      owner_id: "",
      subtasks: ""
    });
  }

  function openEdit(task: ManagedTask) {
    setForm({
      id: task.id,
      committee_id: task.committee_id,
      title: task.title,
      description: task.description,
      success_criteria: task.success_criteria,
      completion_mode: task.completion_mode,
      priority: task.priority,
      start_date: task.start_date,
      due_date: task.due_date,
      owner_id: task.owner_id,
      subtasks: ""
    });
  }

  function setMode(mode: TaskCompletionMode) {
    setForm((current) => {
      if (!current) return current;
      // ถ้าเกณฑ์ยังเป็นข้อความตั้งต้น (หรือว่าง) ให้เปลี่ยนตามวิธีปิดงาน — ถ้าผู้ใช้เขียนเองแล้ว ไม่แตะ
      const untouched = !current.success_criteria.trim() || Object.values(defaultCriteria).includes(current.success_criteria.trim());
      return { ...current, completion_mode: mode, success_criteria: untouched ? defaultCriteria[mode] : current.success_criteria };
    });
  }

  function submitForm(event: React.FormEvent) {
    event.preventDefault();
    if (!form) return;
    const base = {
      title: form.title,
      description: form.description,
      success_criteria: form.success_criteria,
      completion_mode: form.completion_mode,
      priority: form.priority,
      start_date: form.start_date,
      due_date: form.due_date
    };
    if (form.id) {
      const id = form.id;
      void run(
        () => api(`/api/tasks/${id}`, "PATCH", { ...base, ...(form.owner_id ? { owner_id: form.owner_id } : {}) }),
        () => {
          toastSaved("บันทึกภารกิจแล้ว");
          setForm(null);
        }
      );
    } else {
      void run(
        () =>
          api("/api/tasks", "POST", {
            ...base,
            committee_id: form.committee_id,
            owner_id: form.owner_id || undefined,
            subtasks: form.subtasks
              .split("\n")
              .map((line) => line.trim())
              .filter(Boolean)
          }),
        () => {
          toastCreated("เพิ่มภารกิจแล้ว");
          setForm(null);
        }
      );
    }
  }

  function deleteTask(task: ManagedTask) {
    toastConfirm(`ลบภารกิจ ${task.code} "${task.title}" พร้อมงานย่อย ${task.subtasks.length} รายการ?`, () =>
      run(
        () => api(`/api/tasks/${task.id}`, "DELETE"),
        () => toastDeleted("ลบภารกิจแล้ว")
      )
    );
  }

  function deleteSubtask(subtask: ManagedSubtask) {
    toastConfirm(`ลบงานย่อย "${subtask.title}"?`, () =>
      run(
        () => api(`/api/subtasks/${subtask.id}`, "DELETE"),
        () => toastDeleted("ลบงานย่อยแล้ว")
      )
    );
  }

  function saveSubtaskEdit() {
    if (!subtaskEdit) return;
    const { id, title } = subtaskEdit;
    void run(
      () => api(`/api/subtasks/${id}`, "PATCH", { title }),
      () => {
        toastSaved("บันทึกงานย่อยแล้ว");
        setSubtaskEdit(null);
      }
    );
  }

  function saveSubtaskAdd() {
    if (!subtaskAdd) return;
    const { taskId, title } = subtaskAdd;
    void run(
      () => api(`/api/tasks/${taskId}/subtasks`, "POST", { title }),
      () => {
        toastCreated("เพิ่มงานย่อยแล้ว");
        setSubtaskAdd(null);
      }
    );
  }

  const formCommittee = form ? committees.find((committee) => committee.id === form.committee_id) : undefined;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="กรองตามคณะ"
          value={committeeFilter}
          onChange={(event) => setCommitteeFilter(event.target.value)}
          className="h-11 w-full rounded border border-[#d8d1c1] bg-white px-2 text-sm sm:h-10 sm:w-auto"
        >
          <option value="">ทุกคณะ</option>
          {committees.map((committee) => (
            <option key={committee.id} value={committee.id}>
              {committee.name}
            </option>
          ))}
        </select>
        <input
          aria-label="ค้นหาภารกิจ"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="ค้นหารหัส ชื่อภารกิจ งานย่อย หรือเจ้าของงาน"
          className="h-11 min-w-0 basis-full rounded border border-[#d8d1c1] bg-white px-3 text-sm sm:h-10 sm:flex-1 sm:basis-0"
        />
        {canAdd ? (
          <Button variant="gold" onClick={openCreate} disabled={busy}>
            <Plus size={16} /> เพิ่มภารกิจ
          </Button>
        ) : null}
      </div>
      <p className="text-xs text-[#667085]">
        แสดง {visible.length} จาก {tasks.length} ภารกิจ
        {canAdd ? "" : " · คุณดูได้อย่างเดียว — เพิ่ม/แก้/ลบได้เฉพาะหัวหน้าคณะหรือผู้ดูแลโครงการ"}
      </p>

      <div className="overflow-x-auto rounded-md border border-[#e7e2d7] bg-white">
        <table className="w-full min-w-[1080px] text-left text-sm">
          <thead className="bg-[#fbfaf5] text-xs font-black text-[#667085]">
            <tr>
              <th className="px-3 py-2">รหัส</th>
              <th className="px-3 py-2">คณะกรรมการ</th>
              <th className="px-3 py-2">ภารกิจ</th>
              <th className="px-3 py-2">เกณฑ์ความสำเร็จ</th>
              <th className="whitespace-nowrap px-3 py-2">ต้องเสร็จภายใน</th>
              <th className="px-3 py-2">งานย่อย</th>
              <th className="px-3 py-2">จัดการ</th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-[#667085]">
                  ไม่พบภารกิจ
                </td>
              </tr>
            ) : null}
            {visible.map((task) => {
              const editable = task.can_manage;
              // เทียบสตริง YYYY-MM-DD ได้ตรงๆ — งานที่ปิดแล้วไม่นับว่าเลยกำหนด
              const overdue = task.status !== "DONE" && task.due_date < today;
              return (
                <tr key={task.id} className="border-t border-[#eee9dc] align-top">
                  <td className="whitespace-nowrap px-3 py-3 font-bold">
                    <Link href={`/tasks/detail?id=${task.id}`} className="text-[#123f76] underline">
                      {task.code}
                    </Link>
                    <div className="mt-1 text-xs font-normal text-[#667085]">{priorityShort[task.priority] ?? task.priority}</div>
                  </td>
                  <td className="px-3 py-3">{task.committee_name}</td>
                  <td className="max-w-[260px] px-3 py-3">
                    <div className="font-bold text-[#101827]">{task.title}</div>
                    {task.description ? <div className="mt-1 text-xs leading-relaxed text-[#667085]">{task.description}</div> : null}
                    <div className="mt-1 text-xs text-[#475467]">{task.owner_name || "ยังไม่มีเจ้าของงาน"}</div>
                  </td>
                  <td className="max-w-[240px] px-3 py-3">
                    <Badge tone={task.completion_mode === "OWNER_CONFIRM" ? "gold" : "blue"}>
                      {task.completion_mode === "OWNER_CONFIRM" ? "เจ้าของงานยืนยัน" : "ต้องมีหลักฐาน"}
                    </Badge>
                    <div className="mt-1 text-xs leading-relaxed text-[#475467]">{task.success_criteria}</div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    <div className={overdue ? "font-bold text-[#b42318]" : "font-bold text-[#101827]"}>{task.due_label}</div>
                    {overdue ? <div className="mt-1 text-xs text-[#b42318]">เลยกำหนดแล้ว</div> : null}
                  </td>
                  <td className="min-w-[260px] px-3 py-3">
                    <ul className="space-y-1">
                      {task.subtasks.map((subtask) => (
                        <li key={subtask.id} className="flex items-start gap-1">
                          {subtaskEdit?.id === subtask.id ? (
                            <>
                              <input
                                aria-label="ชื่องานย่อย"
                                autoFocus
                                value={subtaskEdit.title}
                                onChange={(event) => setSubtaskEdit({ id: subtask.id, title: event.target.value })}
                                onKeyDown={(event) => {
                                  if (event.key === "Enter") saveSubtaskEdit();
                                  if (event.key === "Escape") setSubtaskEdit(null);
                                }}
                                className="h-8 min-w-0 flex-1 rounded border border-[#d8d1c1] px-2 text-xs"
                              />
                              <button type="button" onClick={saveSubtaskEdit} disabled={busy} className="h-8 rounded bg-[#123f76] px-2 text-xs font-bold text-white">
                                บันทึก
                              </button>
                              <button type="button" onClick={() => setSubtaskEdit(null)} aria-label="ยกเลิก" className="h-8 px-1 text-[#667085]">
                                <X size={14} />
                              </button>
                            </>
                          ) : (
                            <>
                              <span className="flex-1 text-xs leading-relaxed text-[#101827]">• {subtask.title}</span>
                              {editable ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setSubtaskEdit({ id: subtask.id, title: subtask.title })}
                                    aria-label={`แก้ไขงานย่อย ${subtask.title}`}
                                    className="p-1 text-[#123f76] hover:bg-[#eef3f9]"
                                  >
                                    <Pencil size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => deleteSubtask(subtask)}
                                    disabled={busy}
                                    aria-label={`ลบงานย่อย ${subtask.title}`}
                                    className="p-1 text-[#b91528] hover:bg-[#fff5f6]"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </>
                              ) : null}
                            </>
                          )}
                        </li>
                      ))}
                      {task.subtasks.length === 0 ? <li className="text-xs text-[#98a2b3]">ยังไม่มีงานย่อย</li> : null}
                    </ul>
                    {editable ? (
                      subtaskAdd?.taskId === task.id ? (
                        <div className="mt-2 flex gap-1">
                          <input
                            aria-label="ชื่องานย่อยใหม่"
                            autoFocus
                            value={subtaskAdd.title}
                            onChange={(event) => setSubtaskAdd({ taskId: task.id, title: event.target.value })}
                            onKeyDown={(event) => {
                              if (event.key === "Enter") saveSubtaskAdd();
                              if (event.key === "Escape") setSubtaskAdd(null);
                            }}
                            placeholder="ชื่องานย่อยใหม่"
                            className="h-8 min-w-0 flex-1 rounded border border-[#d8d1c1] px-2 text-xs"
                          />
                          <button type="button" onClick={saveSubtaskAdd} disabled={busy} className="h-8 rounded bg-[#123f76] px-2 text-xs font-bold text-white">
                            เพิ่ม
                          </button>
                          <button type="button" onClick={() => setSubtaskAdd(null)} aria-label="ยกเลิก" className="h-8 px-1 text-[#667085]">
                            <X size={14} />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setSubtaskAdd({ taskId: task.id, title: "" })}
                          className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-[#123f76] hover:underline"
                        >
                          <Plus size={13} /> เพิ่มงานย่อย
                        </button>
                      )
                    ) : null}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    {editable ? (
                      <div className="flex flex-col gap-2">
                        <Button onClick={() => openEdit(task)} disabled={busy} className="sm:min-h-9">
                          <Pencil size={14} /> แก้ไข
                        </Button>
                        <Button variant="danger" onClick={() => deleteTask(task)} disabled={busy} className="sm:min-h-9">
                          <Trash2 size={14} /> ลบ
                        </Button>
                      </div>
                    ) : (
                      <span className="text-xs text-[#98a2b3]">ดูอย่างเดียว</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {form ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-3 sm:p-6" role="dialog" aria-modal="true" aria-label={form.id ? "แก้ไขภารกิจ" : "เพิ่มภารกิจ"}>
          <form onSubmit={submitForm} className="w-full max-w-2xl rounded-lg bg-white p-4 shadow-xl sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-black text-[#101827]">{form.id ? "แก้ไขภารกิจ" : "เพิ่มภารกิจ"}</h2>
              <button type="button" onClick={() => setForm(null)} aria-label="ปิด" className="p-2 text-[#667085]">
                <X size={18} />
              </button>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-bold sm:col-span-2">
                คณะกรรมการ
                <select
                  className={inputClass}
                  value={form.committee_id}
                  disabled={Boolean(form.id)}
                  onChange={(event) => setForm({ ...form, committee_id: event.target.value, owner_id: "" })}
                  required
                >
                  {(form.id ? committees : manageCommittees).map((committee) => (
                    <option key={committee.id} value={committee.id}>
                      {committee.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-bold sm:col-span-2">
                ชื่อภารกิจ
                <input className={inputClass} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} maxLength={191} required />
              </label>
              <label className="text-sm font-bold sm:col-span-2">
                รายละเอียดภารกิจ
                <textarea className={inputClass} rows={2} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
              </label>

              <fieldset className="sm:col-span-2">
                <legend className="text-sm font-bold">วิธีปิดงาน</legend>
                <div className="mt-1 grid gap-2 sm:grid-cols-2">
                  {(Object.keys(completionModeLabels) as TaskCompletionMode[]).reverse().map((mode) => (
                    <label
                      key={mode}
                      className={`flex cursor-pointer items-start gap-2 rounded border p-2 text-sm ${
                        form.completion_mode === mode ? "border-[#b68a2e] bg-[#fbf6ea]" : "border-[#d8d1c1]"
                      }`}
                    >
                      <input type="radio" name="completion_mode" className="mt-1" checked={form.completion_mode === mode} onChange={() => setMode(mode)} />
                      <span>{completionModeLabels[mode]}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="text-sm font-bold sm:col-span-2">
                เกณฑ์ความสำเร็จภารกิจ
                <textarea
                  className={inputClass}
                  rows={2}
                  value={form.success_criteria}
                  onChange={(event) => setForm({ ...form, success_criteria: event.target.value })}
                  required
                />
              </label>

              <label className="text-sm font-bold">
                ความสำคัญ
                <select className={inputClass} value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })}>
                  {priorities.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-bold">
                เจ้าของงาน
                <select className={inputClass} value={form.owner_id} onChange={(event) => setForm({ ...form, owner_id: event.target.value })}>
                  <option value="">{form.id ? "(คงเดิม)" : "(หัวหน้าคณะ)"}</option>
                  {(formCommittee?.members ?? []).map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-bold">
                วันเริ่ม
                <input type="date" className={inputClass} value={form.start_date} onChange={(event) => setForm({ ...form, start_date: event.target.value })} required />
              </label>
              <label className="text-sm font-bold">
                วันที่ต้องเสร็จ (ช้าที่สุด)
                <input type="date" className={inputClass} value={form.due_date} min={form.start_date} onChange={(event) => setForm({ ...form, due_date: event.target.value })} required />
              </label>

              {form.id ? null : (
                <label className="text-sm font-bold sm:col-span-2">
                  งานย่อย (บรรทัดละ 1 รายการ — เว้นว่างได้)
                  <textarea className={inputClass} rows={4} value={form.subtasks} onChange={(event) => setForm({ ...form, subtasks: event.target.value })} />
                </label>
              )}
            </div>

            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <Button onClick={() => setForm(null)} disabled={busy}>
                ยกเลิก
              </Button>
              <Button type="submit" variant="gold" disabled={busy}>
                {busy ? "กำลังบันทึก..." : form.id ? "บันทึก" : "เพิ่มภารกิจ"}
              </Button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}

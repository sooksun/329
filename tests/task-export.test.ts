import { describe, expect, it } from "vitest";
import { buildTaskExportRows, taskExportRowsToCsv } from "../src/lib/task-export";

describe("task export", () => {
  it("builds one row per subtask with parent task fields", () => {
    const rows = buildTaskExportRows([
      {
        code: "P0-01",
        title: "ภารกิจหลัก",
        description: "รายละเอียดภารกิจ",
        success_criteria: "เกณฑ์ภารกิจ",
        due_label: "20 มี.ค. 2570",
        committee: { name: "ฝ่ายกีฬา" },
        subtasks: [
          { title: "งานย่อย 1", notes: "รายละเอียดย่อย 1" },
          { title: "งานย่อย 2", notes: null }
        ]
      }
    ]);

    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      task_code: "P0-01",
      task_title: "ภารกิจหลัก",
      subtask_title: "งานย่อย 1",
      subtask_description: "รายละเอียดย่อย 1"
    });
    // วันที่ต้องเสร็จเป็นของภารกิจ — ซ้ำทุกแถวงานย่อยของภารกิจนั้น
    expect(rows.map((row) => row.task_due_date)).toEqual(["20 มี.ค. 2570", "20 มี.ค. 2570"]);
  });

  it("includes task-only row when no subtasks", () => {
    const rows = buildTaskExportRows([
      {
        code: "P1-01",
        title: "ภารกิจเดี่ยว",
        description: null,
        success_criteria: "ครบตามแผน",
        due_label: "1 เม.ย. 2570",
        committee: { name: "ฝ่ายเอกสาร" },
        subtasks: []
      }
    ]);

    expect(rows).toHaveLength(1);
    expect(rows[0].subtask_title).toBe("");
    expect(rows[0].task_success_criteria).toBe("ครบตามแผน");
  });

  it("neutralizes spreadsheet formula-injection cells", () => {
    const csv = taskExportRowsToCsv([
      {
        task_code: "=1+1",
        committee_name: "คณะ",
        task_title: "+SUM(A1)",
        task_description: "-2",
        task_success_criteria: "@cmd",
        task_due_date: "",
        subtask_title: "",
        subtask_description: "",
        subtask_success_criteria: ""
      }
    ]);
    expect(csv).toContain("'=1+1");
    expect(csv).toContain("'+SUM(A1)");
    expect(csv).toContain("'-2");
    expect(csv).toContain("'@cmd");
  });

  it("escapes csv cells with commas and quotes", () => {
    const csv = taskExportRowsToCsv([
      {
        task_code: "X",
        committee_name: "คณะ",
        task_title: 'ชื่อ "พิเศษ", มีคอมม่า',
        task_description: "",
        task_success_criteria: "",
        task_due_date: "",
        subtask_title: "",
        subtask_description: "",
        subtask_success_criteria: ""
      }
    ]);
    expect(csv).toContain('"ชื่อ ""พิเศษ"", มีคอมม่า"');
    expect(csv.startsWith("\uFEFF")).toBe(true);
  });
});

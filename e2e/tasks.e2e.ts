import { expect, test } from "./support/test";
import { confirmToast, expectHealthyPage, login, watchForProblems } from "./support/app";
import { E2E_TASK_PREFIX, readUsers } from "./support/db";

test.describe("ภารกิจ — ผู้ดูแลระบบ", () => {
  test.beforeEach(async ({ page }) => {
    await login(page, "admin");
  });

  test("เพิ่ม แก้ไข และลบภารกิจกับงานย่อยในหน้ารายการภารกิจ", async ({ page }) => {
    const noProblems = watchForProblems(page);
    const title = `${E2E_TASK_PREFIX} ภารกิจทดสอบ ${Date.now()}`;
    await page.goto("/tasks/manage");

    // เพิ่มภารกิจ
    await page.getByRole("button", { name: "เพิ่มภารกิจ" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("ชื่อภารกิจ").fill(title);
    await dialog.getByRole("button", { name: "เพิ่มภารกิจ" }).click();
    await expect(dialog).toBeHidden();

    await page.getByLabel("ค้นหาภารกิจ").fill(title);
    const row = page.locator("tbody tr").filter({ hasText: title });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("เจ้าของงานยืนยัน");

    // เพิ่มงานย่อย
    await row.getByRole("button", { name: "เพิ่มงานย่อย" }).click();
    await row.getByLabel("ชื่องานย่อยใหม่").fill("งานย่อยทดสอบ ก");
    await row.getByLabel("ชื่องานย่อยใหม่").press("Enter");
    await expect(row).toContainText("งานย่อยทดสอบ ก");

    // แก้ชื่องานย่อย
    await row.getByRole("button", { name: "แก้ไขงานย่อย งานย่อยทดสอบ ก" }).click();
    await row.getByLabel("ชื่องานย่อย", { exact: true }).fill("งานย่อยทดสอบ ข");
    await row.getByLabel("ชื่องานย่อย", { exact: true }).press("Enter");
    await expect(row).toContainText("งานย่อยทดสอบ ข");

    // แก้ไขภารกิจ: เปลี่ยนชื่อ
    await row.getByRole("button", { name: "แก้ไข", exact: true }).click();
    await dialog.getByLabel("ชื่อภารกิจ").fill(`${title} (แก้แล้ว)`);
    await dialog.getByRole("button", { name: "บันทึก", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator("tbody tr").filter({ hasText: `${title} (แก้แล้ว)` })).toHaveCount(1);

    // ลบงานย่อย แล้วลบภารกิจ
    const edited = page.locator("tbody tr").filter({ hasText: `${title} (แก้แล้ว)` });
    await edited.getByRole("button", { name: "ลบงานย่อย งานย่อยทดสอบ ข" }).click();
    await confirmToast(page);
    await expect(edited).not.toContainText("งานย่อยทดสอบ ข");
    await edited.getByRole("button", { name: "ลบ", exact: true }).click();
    await confirmToast(page);
    await expect(page.locator("tbody tr").filter({ hasText: title })).toHaveCount(0);

    await expectHealthyPage(page);
    noProblems();
  });

  test("ฟอร์มเพิ่มภารกิจไม่ยอมให้วันเริ่มอยู่หลังวันที่ต้องเสร็จ", async ({ page }) => {
    await page.goto("/tasks/manage");
    await page.getByRole("button", { name: "เพิ่มภารกิจ" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("ชื่อภารกิจ").fill(`${E2E_TASK_PREFIX} วันผิด`);
    await dialog.getByLabel("วันเริ่ม").fill("2027-03-20");
    await dialog.getByLabel("วันที่ต้องเสร็จ (ช้าที่สุด)").fill("2027-03-10");
    await dialog.getByRole("button", { name: "เพิ่มภารกิจ" }).click();
    // เบราว์เซอร์หรือเซิร์ฟเวอร์ต้องกันไว้ — ฟอร์มยังเปิดอยู่และไม่มีภารกิจนี้ในตาราง
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "ปิด" }).click();
    await page.getByLabel("ค้นหาภารกิจ").fill(`${E2E_TASK_PREFIX} วันผิด`);
    await expect(page.locator("tbody tr").filter({ hasText: "วันผิด" })).toHaveCount(0);
  });

  test("หน้ารายการภารกิจ: ค้นหาและกรองตามคณะ", async ({ page }) => {
    const users = readUsers();
    await page.goto("/tasks/manage");
    await page.getByLabel("ค้นหาภารกิจ").fill(users.ownTaskCode);
    await expect(page.locator("tbody tr").filter({ hasText: users.ownTaskCode })).toHaveCount(1);
    await page.getByLabel("ค้นหาภารกิจ").fill("zzz-ไม่มีงานนี้แน่นอน");
    await expect(page.locator("tbody")).toContainText("ไม่พบภารกิจ");
    await page.getByLabel("ค้นหาภารกิจ").fill("");
    await page.getByLabel("กรองตามคณะ").selectOption(users.committeeId);
    await expect(page.locator("tbody tr").filter({ hasText: users.ownTaskCode })).toHaveCount(1);
    await expect(page.locator("thead")).toContainText("ต้องเสร็จภายใน");
  });

  test("หน้าส่งออกภารกิจ: pagination และตัวกรองคณะ", async ({ page }) => {
    const noProblems = watchForProblems(page);
    await page.goto("/tasks/export");
    await expect(page.locator("thead")).toContainText("วันที่ต้องเสร็จ (ช้าที่สุด)");
    const pager = page.getByRole("navigation", { name: "เลือกหน้าของตาราง" });
    await expect(pager).toContainText("แสดงแถว 1–40 จาก");
    const firstRowPage1 = await page.locator("tbody tr").first().innerText();
    await pager.getByRole("link", { name: "ถัดไป" }).click();
    await page.waitForURL("**page=2**");
    await expect(pager).toContainText("แสดงแถว 41–");
    expect(await page.locator("tbody tr").first().innerText()).not.toBe(firstRowPage1);
    await pager.getByRole("link", { name: "ก่อนหน้า" }).click();
    await expect(pager).toContainText("แสดงแถว 1–40 จาก");
    // เลขหน้าที่เกินช่วงต้องไม่ทำให้หน้าพัง
    await page.goto("/tasks/export?page=9999");
    await expect(page.locator("tbody tr").first()).toBeVisible();
    await expectHealthyPage(page);
    noProblems();
  });

  test("ดาวน์โหลดไฟล์ส่งออก CSV ได้ข้อมูลครบทุกแถว", async ({ page }) => {
    await page.goto("/tasks/export");
    const response = await page.request.get("/api/tasks/export?format=csv");
    expect(response.status()).toBe(200);
    const csv = await response.text();
    expect(csv).toContain("รหัสภารกิจ");
    expect(csv).toContain("วันที่ต้องเสร็จ (ช้าที่สุด)");
    const total = Number((await page.locator('nav[aria-label="เลือกหน้าของตาราง"]').innerText()).match(/จาก (\d+) แถว/)?.[1]);
    expect(total).toBeGreaterThan(40);
    // หัวตาราง 1 บรรทัด + อย่างน้อย 1 บรรทัดต่อแถว
    expect(csv.split("\n").length).toBeGreaterThan(total);
  });

  test("ฟอร์มบันทึกงานของงานย่อย: ตัวเลือกหลักฐาน สถานะ และระดับความสำเร็จ", async ({ page }) => {
    const noProblems = watchForProblems(page);
    const users = readUsers();
    await page.goto(`/tasks/detail?id=${users.ownTaskId}`);
    const card = page.locator("div.rounded-md.border").filter({ has: page.getByText(users.ownSubtask.title, { exact: true }) }).last();
    await card.getByRole("button", { name: "บันทึกงาน" }).click();

    // สถานะเหลือ 4 ตัวเลือก (อาจมีสถานะเดิมของงานเพิ่ม 1 ตัว)
    const options = await card.locator('select[name="status"] option').allInnerTexts();
    for (const removed of ["ส่งตรวจ", "ต้องแก้ไข", "ตรวจแล้ว"]) {
      expect(options.filter((option) => option === removed)).toEqual([]);
    }
    for (const kept of ["ยังไม่เริ่ม", "กำลังดำเนินการ", "เสร็จสิ้น", "ล่าช้า"]) expect(options).toContain(kept);

    // ระดับความสำเร็จบังคับกรอก 1–100
    const level = card.locator('input[name="reported_progress"]');
    await expect(level).toHaveAttribute("required", "");
    await expect(level).toHaveAttribute("min", "1");
    await expect(level).toHaveAttribute("max", "100");

    // เลือก "ไม่มีรูปภาพ/เอกสารยืนยัน" แล้วส่วนอัปโหลดหายทันที เลือกกลับแล้วกลับมา
    const upload = card.locator('button[type="submit"]').filter({ hasText: "อัปโหลด" });
    await card.getByLabel(/ไม่มีรูปภาพ \/ เอกสารยืนยัน/).check();
    await expect(upload).toHaveCount(0);
    await card.getByLabel(/^ใช้รูปภาพ \/ เอกสารยืนยัน/).check();
    await expect(upload).toBeVisible();

    // บันทึกจริง: ตั้งระดับความสำเร็จ แล้วค่าต้องแสดงบนการ์ด
    const before = await level.inputValue();
    const next = before === "42" ? "43" : "42";
    await level.fill(next);
    await card.getByRole("button", { name: "บันทึกงานย่อย" }).click();
    await expect(card).toContainText(`ระดับความสำเร็จ ${next}%`);

    // คืนค่าเดิม (ถ้าเดิมมีค่า) เพื่อไม่ทิ้งร่องรอยในข้อมูล local
    if (before) {
      await card.getByRole("button", { name: "บันทึกงาน" }).click();
      await card.locator('input[name="reported_progress"]').fill(before);
      await card.getByRole("button", { name: "บันทึกงานย่อย" }).click();
      await expect(card).toContainText(`ระดับความสำเร็จ ${before}%`);
    }
    await expectHealthyPage(page);
    noProblems();
  });

  test("บอร์ดภารกิจและกำหนดการแสดงภารกิจ และเปิดรายละเอียดจากบอร์ดได้", async ({ page }) => {
    const noProblems = watchForProblems(page);
    const users = readUsers();
    await page.goto("/tasks");
    await expect(page.locator("body")).toContainText(users.ownTaskCode);
    await page.goto("/timeline");
    await expect(page.locator("body")).toContainText(users.ownTaskCode);
    await page.goto(`/tasks/detail?id=${users.ownTaskId}`);
    await expect(page.locator("body")).toContainText(users.ownTaskCode);
    await expect(page.getByRole("heading", { name: "ความคิดเห็น" })).toBeVisible();
    await page.goto("/tasks/detail?id=no-such-task-id");
    await expect(page.locator("body")).toContainText("ไม่พบข้อมูล");
    noProblems();
  });
});

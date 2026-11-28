import { expect, test } from "./support/test";
import { expectHealthyPage, login, watchForProblems } from "./support/app";
import { readUsers } from "./support/db";

// เจ้าหน้าที่ทั่วไป (Task Owner): รับผิดชอบงานย่อย 1 งานในภารกิจ ownTask เท่านั้น
test.describe("สิทธิ์ของผู้ใช้ทั่วไป", () => {
  test.beforeEach(async ({ page }) => {
    await login(page, "staff");
  });

  test("เห็นเฉพาะงานของตนเองในบอร์ด รายการ ส่งออก และกำหนดการ", async ({ page }) => {
    const noProblems = watchForProblems(page);
    const users = readUsers();
    for (const path of ["/tasks", "/tasks/manage", "/tasks/export", "/timeline"]) {
      await page.goto(path);
      // textContent: รวมรายการที่ซ่อนตามขนาดจอด้วย (เช่น รายการแบบมือถือของหน้ากำหนดการ)
      const text = (await page.locator("main").textContent()) ?? "";
      const codes = [...new Set(text.match(/P[0-3]-\d\d/g) ?? [])];
      expect(codes, `รหัสภารกิจที่เห็นใน ${path}`).toEqual([users.ownTaskCode]);
      await expectHealthyPage(page);
    }
    noProblems();
  });

  test("เปิดงานของคนอื่นด้วยลิงก์ตรงไม่ได้ และ API ปฏิเสธ", async ({ page }) => {
    const users = readUsers();
    await page.goto(`/tasks/detail?id=${users.foreignTaskId}`);
    await expect(page.getByRole("heading", { name: "ไม่มีสิทธิ์เข้าถึงภารกิจนี้" })).toBeVisible();

    const patch = await page.request.patch(`/api/tasks/${users.foreignTaskId}`, { data: { title: "x" } });
    expect(patch.status()).toBe(403);
    const comment = await page.request.post(`/api/tasks/${users.foreignTaskId}/comments`, { data: { body: "x" } });
    expect(comment.status()).toBe(403);
    const dependencies = await page.request.get(`/api/tasks/${users.foreignTaskId}/dependencies`);
    expect(dependencies.status()).toBe(403);
    const create = await page.request.post("/api/tasks", {
      data: { committee_id: users.committeeId, title: "[E2E] ไม่ควรสร้างได้", start_date: "2027-01-01", due_date: "2027-01-02" }
    });
    expect(create.status()).toBe(403);
  });

  test("ในงานของตนเอง แก้ได้เฉพาะงานย่อยที่ตนรับผิดชอบ", async ({ page }) => {
    const users = readUsers();
    await page.goto(`/tasks/detail?id=${users.ownTaskId}`);
    await expect(page.locator("body")).toContainText("คุณแก้ไขได้เฉพาะงานย่อยที่ตนเองรับผิดชอบ");
    await expect(page.getByRole("button", { name: "บันทึกงาน", exact: true })).toHaveCount(1);
    // ตัวภารกิจแก้ไม่ได้
    const patch = await page.request.patch(`/api/tasks/${users.ownTaskId}`, { data: { title: "x" } });
    expect(patch.status()).toBe(403);
    // หน้ารายการภารกิจไม่มีปุ่มเพิ่ม/แก้/ลบ
    await page.goto("/tasks/manage");
    await expect(page.getByRole("button", { name: "เพิ่มภารกิจ" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "แก้ไข", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "ลบ", exact: true })).toHaveCount(0);
  });

  test("เมนูผู้ดูแลระบบเข้าไม่ได้", async ({ page }) => {
    for (const path of ["/admin/users", "/admin/registrations", "/admin/reset", "/audit-log"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1, name: /จัดการผู้ใช้|แจ้งความประสงค์|รีเซ็ตข้อมูล|Audit Log/ })).toHaveCount(0);
    }
    expect((await page.request.get("/api/users")).status()).toBe(403);
    expect((await page.request.get("/api/audit-logs")).status()).toBe(403);
  });

  test("เมนูทั่วไปเปิดได้ไม่มี error", async ({ page }) => {
    const noProblems = watchForProblems(page);
    for (const path of ["/dashboard", "/committees", "/evidence", "/budget", "/risks", "/meetings", "/reports", "/profile", "/mobile"]) {
      const response = await page.goto(path);
      expect(response?.status(), `สถานะของ ${path}`).toBeLessThan(400);
      await expectHealthyPage(page);
    }
    noProblems();
  });
});

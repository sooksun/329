import { expect, test } from "./support/test";
import { expectHealthyPage, login, watchForProblems } from "./support/app";

// ทุกเมนูในแถบด้านข้าง (src/components/mis-shell.tsx) + เมนูเฉพาะผู้ดูแลระบบ
const ADMIN_MENUS: Array<{ path: string; heading: string }> = [
  { path: "/dashboard", heading: "ภาพรวมโครงการ" },
  { path: "/committees", heading: "คณะอนุกรรมการ" },
  { path: "/tasks", heading: "บอร์ดภารกิจ" },
  { path: "/tasks/manage", heading: "รายการภารกิจ" },
  { path: "/tasks/export", heading: "ส่งออกภารกิจและงานย่อย" },
  { path: "/evidence", heading: "คลังหลักฐาน" },
  { path: "/timeline", heading: "กำหนดการและไทม์ไลน์" },
  { path: "/budget", heading: "งบประมาณโครงการ" },
  { path: "/risks", heading: "ทะเบียนความเสี่ยง" },
  { path: "/meetings", heading: "การประชุม" },
  { path: "/reports", heading: "รายงาน PowerPoint" },
  { path: "/profile", heading: "โปรไฟล์ของฉัน" },
  { path: "/mobile", heading: "ขั้นตอนบนมือถือ" },
  { path: "/admin/users", heading: "จัดการผู้ใช้" },
  { path: "/admin/registrations", heading: "แจ้งความประสงค์เข้าร่วม" },
  { path: "/audit-log", heading: "บันทึกการตรวจสอบ (Audit Log)" },
  { path: "/admin/reset", heading: "รีเซ็ตข้อมูลเริ่มงานจริง" }
];

test.describe("ทุกเมนู — ผู้ดูแลระบบ", () => {
  test.beforeEach(async ({ page }) => {
    await login(page, "admin");
  });

  for (const menu of ADMIN_MENUS) {
    test(`เปิด ${menu.path} ได้และไม่มี error`, async ({ page }) => {
      const noProblems = watchForProblems(page);
      const response = await page.goto(menu.path);
      expect(response?.status(), `สถานะของ ${menu.path}`).toBeLessThan(400);
      await expect(page.getByRole("heading", { level: 1, name: menu.heading })).toBeVisible();
      await expectHealthyPage(page);
      noProblems();
    });
  }

  test("เปิด /tasks/detail (ไม่ระบุงาน) แล้วแสดงภารกิจแรก", async ({ page }) => {
    const noProblems = watchForProblems(page);
    await page.goto("/tasks/detail");
    await expect(page.getByRole("heading", { name: "งานย่อย" })).toBeVisible();
    await expectHealthyPage(page);
    noProblems();
  });

  test("กดเมนูในแถบด้านข้างครบทุกรายการแล้วไปถูกหน้า", async ({ page }) => {
    const noProblems = watchForProblems(page);
    const nav = page.locator("aside, nav").first();
    for (const menu of ADMIN_MENUS.filter((item) => item.path !== "/admin/reset")) {
      await page.goto("/dashboard");
      const link = page.locator(`a[href="${menu.path}"]`).first();
      await expect(link, `ลิงก์เมนู ${menu.path}`).toBeVisible();
      await link.click();
      await page.waitForURL(`**${menu.path}`);
      await expect(page.getByRole("heading", { level: 1, name: menu.heading })).toBeVisible();
    }
    await expect(nav).toBeVisible();
    noProblems();
  });
});

test.describe("หน้าสาธารณะ", () => {
  for (const path of ["/", "/login", "/register", "/teams", "/teams/map"]) {
    test(`เปิด ${path} ได้โดยไม่ต้องเข้าสู่ระบบ`, async ({ page }) => {
      const noProblems = watchForProblems(page);
      const response = await page.goto(path);
      expect(response?.status(), `สถานะของ ${path}`).toBeLessThan(400);
      await expectHealthyPage(page);
      noProblems();
    });
  }

  test("หน้าภายในพาไปหน้าเข้าสู่ระบบเมื่อยังไม่ได้ login", async ({ page }) => {
    await page.goto("/tasks");
    await page.waitForURL("**/login**");
    await expect(page.locator('input[name="username"]')).toBeVisible();
  });

  test("รหัสผ่านผิดเข้าสู่ระบบไม่ได้", async ({ page }) => {
    await page.goto("/login");
    await page.locator('input[name="username"]').fill("e2e_no_such_user");
    await page.locator('input[name="password"]').fill("wrong-password");
    await page.getByRole("button", { name: "เข้าสู่ระบบ" }).click();
    await expect(page).toHaveURL(/\/login/);
    await expect(page.locator('input[name="username"]')).toBeVisible();
  });
});

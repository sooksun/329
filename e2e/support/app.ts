import { expect, type Page } from "@playwright/test";
import { readUsers } from "./db";

/** เข้าสู่ระบบผ่านฟอร์มจริง แล้วรอจนถึงหน้าภาพรวม */
export async function login(page: Page, who: "admin" | "staff") {
  const users = readUsers();
  await page.goto("/login");
  await page.locator('input[name="username"]').fill(users[who].username);
  await page.locator('input[name="password"]').fill(users.password);
  await page.getByRole("button", { name: "เข้าสู่ระบบ" }).click();
  await page.waitForURL("**/dashboard", { timeout: 60_000 });
}

/**
 * เก็บปัญหาที่ผู้ใช้จะเจอระหว่างเปิดหน้า: error ของ JavaScript, console.error และ response 5xx
 * คืนฟังก์ชันสำหรับตรวจว่าไม่มีปัญหา
 */
export function watchForProblems(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const text = message.text();
    // 4xx ที่ทดสอบตั้งใจให้เกิด ไม่นับ — นับเฉพาะ error จริงของแอป
    if (/Failed to load resource: the server responded with a status of 4\d\d/.test(text)) return;
    problems.push(`console: ${text.slice(0, 300)}`);
  });
  page.on("response", (response) => {
    if (response.status() >= 500) problems.push(`HTTP ${response.status()} ${response.url()}`);
  });
  return () => expect(problems, problems.join("\n")).toEqual([]);
}

/** หน้าไม่ล้ม: ไม่ใช่หน้า error ของ Next และไม่ใช่ error boundary ของแอป */
export async function expectHealthyPage(page: Page) {
  const body = page.locator("body");
  await expect(body).not.toContainText("Application error");
  await expect(body).not.toContainText("Unhandled Runtime Error");
  await expect(body).not.toContainText("โหลดหน้านี้ไม่สำเร็จ");
}

/** กดปุ่ม "ยืนยัน" ในกล่องยืนยัน (toast) ของแอป */
export async function confirmToast(page: Page) {
  await page.locator(".Toastify__toast").getByRole("button", { name: "ยืนยัน", exact: true }).last().click();
}

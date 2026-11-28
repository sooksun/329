import { expect, test } from "./support/test";
import { login } from "./support/app";
import { readUsers } from "./support/db";

// ไฟล์นี้เปลี่ยนชื่อผู้ใช้/รหัสผ่านของบัญชี staff แล้วคืนค่าเดิมเมื่อจบ — ตั้งชื่อไฟล์ให้รันหลัง access.e2e.ts
test.describe("โปรไฟล์: เปลี่ยนชื่อผู้ใช้และรหัสผ่าน", () => {
  test("กติกาใหม่: อักขระอังกฤษอย่างน้อย 6 ตัว และเข้าสู่ระบบด้วยค่าใหม่ได้", async ({ page }) => {
    const users = readUsers();
    const newUsername = `E2eStaff${Date.now().toString().slice(-6)}`;
    const newPassword = "AbCdEf";
    await login(page, "staff");
    await page.goto("/profile");

    const username = page.locator('input[name="username"]');
    const current = page.locator('input[name="current_password"]');
    const password = page.locator('input[name="password"]');
    const save = page.getByRole("button", { name: "บันทึกโปรไฟล์" });
    await expect(page.locator("form").filter({ has: save })).toContainText("อย่างน้อย 6 ตัว");

    // ชื่อผู้ใช้สั้นเกิน → ถูกปฏิเสธ
    await username.fill("abc");
    await save.click();
    await expect(page.locator(".Toastify__toast").last()).toContainText("ชื่อผู้ใช้ไม่ถูกต้อง");

    // ชื่อผู้ใช้ภาษาไทย → ถูกปฏิเสธ
    await username.fill("สมชายใจดีมาก");
    await save.click();
    await expect(page.locator(".Toastify__toast").last()).toContainText("ชื่อผู้ใช้ไม่ถูกต้อง");

    // รหัสผ่านปัจจุบันผิด → ถูกปฏิเสธ
    await username.fill(newUsername);
    await current.fill("not-the-password");
    await password.fill(newPassword);
    await save.click();
    await expect(page.locator(".Toastify__toast").last()).toContainText("รหัสผ่านปัจจุบันไม่ถูกต้อง");

    // เปลี่ยนสำเร็จ
    await current.fill(users.password);
    await password.fill(newPassword);
    await save.click();
    await expect(page.locator(".Toastify__toast").last()).toContainText("บันทึกโปรไฟล์แล้ว");

    // ออกจากระบบ แล้วเข้าด้วยค่าใหม่ (พิมพ์ชื่อผู้ใช้เป็นตัวเล็กทั้งหมดก็ต้องเข้าได้)
    await page.context().clearCookies();
    await page.goto("/login");
    await page.locator('input[name="username"]').fill(newUsername.toLowerCase());
    await page.locator('input[name="password"]').fill(newPassword);
    await page.getByRole("button", { name: "เข้าสู่ระบบ" }).click();
    await page.waitForURL("**/dashboard", { timeout: 60_000 });

    // ชื่อผู้ใช้เดิมใช้ไม่ได้แล้ว
    await page.context().clearCookies();
    await page.goto("/login");
    await page.locator('input[name="username"]').fill(users.staff.username);
    await page.locator('input[name="password"]').fill(users.password);
    await page.getByRole("button", { name: "เข้าสู่ระบบ" }).click();
    await expect(page).toHaveURL(/\/login/);

    // คืนค่าเดิมผ่าน API ด้วยบัญชีใหม่ เพื่อให้ไฟล์ทดสอบอื่นยังใช้บัญชีเดิมได้
    await page.goto("/login");
    await page.locator('input[name="username"]').fill(newUsername);
    await page.locator('input[name="password"]').fill(newPassword);
    await page.getByRole("button", { name: "เข้าสู่ระบบ" }).click();
    await page.waitForURL("**/dashboard", { timeout: 60_000 });
    const restore = await page.request.patch("/api/users/me", {
      data: { name: "E2E staff", username: users.staff.username, current_password: newPassword, password: users.password }
    });
    expect(restore.status()).toBe(200);
  });
});

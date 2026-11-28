import { test as base, expect } from "@playwright/test";

/**
 * test ของโปรเจกต์: page.goto รอจนหน้า "นิ่ง" (โหลด + hydrate เสร็จ) ก่อนคืนค่า
 * ถ้ากดหรือพิมพ์ก่อน React พร้อม ฟอร์มจะถูกส่งแบบ HTML ธรรมดาหรือค่าที่พิมพ์หาย
 */
export const test = base.extend({
  page: async ({ page }, provide) => {
    const originalGoto = page.goto.bind(page);
    page.goto = async (url, options) => {
      const response = await originalGoto(url, options);
      // จำกัดเวลา: บางหน้ามีการเรียก API เป็นระยะ จึงอาจไม่ "นิ่ง" สนิท
      await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => undefined);
      return response;
    };
    await provide(page);
  }
});

export { expect };

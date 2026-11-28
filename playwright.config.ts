import { defineConfig } from "@playwright/test";

// E2E รันกับ build แบบ production บนเครื่องนี้ + ฐานข้อมูล local เท่านั้น
// (e2e/support/start-server.cjs และ global-setup ปฏิเสธฐานข้อมูลที่ไม่ใช่ localhost)
const PORT = Number(process.env.E2E_PORT ?? 3077);
const BASE_URL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  // ลงท้าย .e2e.ts เพื่อไม่ให้ vitest (ที่จับ *.test.ts / *.spec.ts) หยิบไปรัน
  testMatch: "**/*.e2e.ts",
  globalSetup: "./e2e/global-setup.ts",
  globalTeardown: "./e2e/global-teardown.ts",
  // ข้อมูลใช้ร่วมกัน (ฐานข้อมูลเดียว) — รันทีละไฟล์ให้ผลนิ่ง
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  outputDir: "e2e/.results",
  use: {
    baseURL: BASE_URL,
    // ใช้ Edge ที่มีในเครื่อง — ไม่ต้องดาวน์โหลดเบราว์เซอร์ของ Playwright
    channel: "msedge",
    locale: "th-TH",
    timezoneId: "Asia/Bangkok",
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure"
  },
  webServer: {
    // build แล้ว start — เซิร์ฟเวอร์ dev ช้าและค้างเมื่อเปิดหลายสิบหน้าติดกัน
    command: "node e2e/support/start-server.cjs",
    url: `${BASE_URL}/login`,
    reuseExistingServer: false,
    timeout: 420_000,
    env: { E2E_PORT: String(PORT) }
  }
});

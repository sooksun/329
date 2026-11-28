import { cleanup, createPrisma } from "./support/db";

/** ลบบัญชีและข้อมูลที่ E2E สร้าง และคืนเจ้าของงานย่อยที่ยืมมา */
export default async function globalTeardown() {
  const prisma = createPrisma();
  try {
    await cleanup(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

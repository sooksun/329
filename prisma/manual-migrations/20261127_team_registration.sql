-- 2026-11-27 ตารางเก็บแบบฟอร์มแจ้งความประสงค์เข้าร่วมจากหน้า /register
-- เพิ่มตารางใหม่อย่างเดียว · ไม่แตะตาราง/ข้อมูลเดิม · ไม่แตะตาราง `calendar` · รันซ้ำได้ (IF NOT EXISTS)
-- ห้ามใช้ prisma db push — รันไฟล์นี้กับฐานข้อมูลโดยตรง แล้ว deploy โค้ด

CREATE TABLE IF NOT EXISTS `TeamRegistration` (
  `id` VARCHAR(191) NOT NULL,
  `village` VARCHAR(191) NOT NULL,
  `contact_name` VARCHAR(191) NOT NULL,
  `phone` VARCHAR(32) NOT NULL,
  `email` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  INDEX `TeamRegistration_created_at_idx` (`created_at`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

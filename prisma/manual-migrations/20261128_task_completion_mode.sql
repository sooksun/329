-- 2026-11-28 วิธีปิดงานของภารกิจ: EVIDENCE (เดิม — ต้องมีหลักฐานอนุมัติ) / OWNER_CONFIRM (เจ้าของงานยืนยันว่าเสร็จ)
-- เพิ่มคอลัมน์เดียวในตาราง `Task` · ภารกิจเดิมทุกงานได้ค่า EVIDENCE (พฤติกรรมเหมือนเดิม) · ไม่แตะข้อมูลอื่น · ไม่แตะตาราง `calendar`
-- ต้องรันไฟล์นี้ "ก่อน" deploy โค้ด — ถ้า deploy ก่อน ทุกหน้าที่อ่านภารกิจจะ error เพราะหาคอลัมน์ไม่เจอ
-- รันซ้ำได้: ตรวจก่อนว่ามีคอลัมน์แล้วหรือยัง (ใช้ได้ทั้ง MySQL และ MariaDB) · ห้ามใช้ prisma db push

SET @has_col := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Task' AND COLUMN_NAME = 'completion_mode'
);
SET @ddl := IF(
  @has_col = 0,
  'ALTER TABLE `Task` ADD COLUMN `completion_mode` ENUM(''EVIDENCE'', ''OWNER_CONFIRM'') NOT NULL DEFAULT ''EVIDENCE'' AFTER `success_criteria`',
  'SELECT ''completion_mode already exists'' AS note'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

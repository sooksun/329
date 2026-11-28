-- 2026-11-28 งานย่อย: ตัวเลือก "ใช้รูปภาพ/เอกสารยืนยัน" (ค่าเริ่มต้น) หรือ "ไม่มีรูปภาพ/เอกสารยืนยัน" (ซ่อนส่วนอัปโหลด)
-- เพิ่มคอลัมน์เดียวในตาราง `Subtask` · งานย่อยเดิมทุกงานได้ค่า 1 (พฤติกรรมเหมือนเดิม) · ไม่แตะข้อมูลอื่น · ไม่แตะตาราง `calendar`
-- ต้องรันไฟล์นี้ "ก่อน" deploy โค้ด — ถ้า deploy ก่อน ทุกหน้าที่อ่านงานย่อยจะ error เพราะหาคอลัมน์ไม่เจอ
-- รันซ้ำได้: ตรวจก่อนว่ามีคอลัมน์แล้วหรือยัง (ใช้ได้ทั้ง MySQL และ MariaDB) · ห้ามใช้ prisma db push

SET @has_col := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Subtask' AND COLUMN_NAME = 'needs_evidence'
);
SET @ddl := IF(
  @has_col = 0,
  'ALTER TABLE `Subtask` ADD COLUMN `needs_evidence` BOOLEAN NOT NULL DEFAULT TRUE AFTER `notes`',
  'SELECT ''needs_evidence already exists'' AS note'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

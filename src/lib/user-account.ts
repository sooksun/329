/** ชื่อผู้ใช้: อักขระภาษาอังกฤษ ตัวเล็ก/ตัวใหญ่ (มีตัวเลข . _ - ปนได้) 6–32 ตัว */
const USERNAME_PATTERN = /^[A-Za-z0-9._-]{6,32}$/;
/** รหัสผ่าน: อักขระภาษาอังกฤษ ตัวเลข หรือสัญลักษณ์บนแป้นอังกฤษ (ไม่มีช่องว่าง/อักษรไทย) 6–128 ตัว */
const PASSWORD_PATTERN = /^[\x21-\x7E]+$/;
export const USERNAME_HINT = "ใช้อักขระภาษาอังกฤษ ตัวเล็กหรือตัวใหญ่ก็ได้ อย่างน้อย 6 ตัว (ใส่ตัวเลข . _ - ได้ ห้ามเว้นวรรค)";
export const PASSWORD_HINT = "ใช้อักขระภาษาอังกฤษ ตัวเล็กหรือตัวใหญ่ก็ได้ อย่างน้อย 6 ตัว (ใส่ตัวเลขและสัญลักษณ์ได้ ห้ามเว้นวรรค)";

/**
 * เก็บชื่อผู้ใช้ตามตัวพิมพ์ที่ผู้ใช้ตั้ง (ตัดช่องว่างหัวท้ายเท่านั้น)
 * คอลัมน์ username เป็น collation แบบไม่แยกตัวพิมพ์ — ตรวจซ้ำและ login จึงไม่แยกตัวเล็ก/ตัวใหญ่อยู่แล้ว
 */
export function normalizeUsername(value: string) {
  return value.trim();
}

const THAI_LEADING_VOWELS = new Set(["เ", "แ", "โ", "ใ", "ไ"]);
const THAI_LOW_AFTER_HO = new Set(["ง", "ญ", "น", "ม", "ย", "ร", "ล", "ว"]);

function thaiWordInitial(word: string) {
  let w = word.replace(/^(แซ่|แช่)(?=\S)/, "");
  if (!w) w = word;
  let i = 0;
  while (i < w.length && THAI_LEADING_VOWELS.has(w[i])) i++;
  if (w[i] === "ห" && THAI_LOW_AFTER_HO.has(w[i + 1] ?? "")) i++;
  return w[i] ?? "";
}

/** ตัวย่อ 2 ตัวจากชื่อ-นามสกุล เช่น "สินชัย แซ่ลี 李靜平" → "สล" (ข้ามสระนำ, ห นำ, คำว่า "แซ่", ตัวอักษรจีน) */
export function nameInitials(fullName: string) {
  const words = fullName
    .trim()
    .split(/\s+/)
    .filter((w) => /[฀-๿a-zA-Z]/.test(w));
  const initials = words
    .slice(0, 2)
    .map((w) => (/^[฀-๿]/.test(w) ? thaiWordInitial(w) : w[0].toUpperCase()))
    .join("");
  return initials || fullName.trim().slice(0, 2);
}

/**
 * ตรวจชื่อผู้ใช้ — ถ้าส่ง current มาและไม่ได้เปลี่ยน จะไม่ตรวจรูปแบบ
 * (บัญชีเดิมที่ชื่อสั้นกว่า 6 ตัวยังบันทึกข้อมูลอื่นได้โดยไม่ถูกบังคับเปลี่ยนชื่อ)
 */
export function validateUsername(value: string, current?: string) {
  const username = normalizeUsername(value);
  if (!username) return "กรุณาระบุชื่อผู้ใช้";
  if (current !== undefined && username === current) return null;
  if (!USERNAME_PATTERN.test(username)) return `ชื่อผู้ใช้ไม่ถูกต้อง — ${USERNAME_HINT}`;
  return null;
}

export function validatePassword(value: string, options?: { required?: boolean }) {
  if (!value) {
    return options?.required ? "กรุณาระบุรหัสผ่าน" : null;
  }
  if (value.length < 6) return "รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร";
  if (!PASSWORD_PATTERN.test(value)) return `รหัสผ่านไม่ถูกต้อง — ${PASSWORD_HINT}`;
  if (value.length > 128) return "รหัสผ่านยาวเกินไป (ไม่เกิน 128 ตัวอักษร)";
  return null;
}

export function validateProfileInput(input: {
  name: string;
  username: string;
  password?: string;
  currentPassword?: string;
  /** ชื่อผู้ใช้ที่บันทึกอยู่ — ไม่เปลี่ยนก็ไม่ตรวจรูปแบบ */
  currentUsername?: string;
}) {
  const name = input.name.trim();
  if (!name) return "กรุณาระบุชื่อ-นามสกุล";
  const usernameError = validateUsername(input.username, input.currentUsername);
  if (usernameError) return usernameError;
  if (input.password) {
    const passwordError = validatePassword(input.password, { required: true });
    if (passwordError) return passwordError;
    if (!input.currentPassword?.trim()) return "กรุณากรอกรหัสผ่านปัจจุบันเพื่อเปลี่ยนรหัสผ่านใหม่";
  }
  return null;
}

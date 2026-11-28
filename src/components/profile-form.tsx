"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui";
import { toastError, toastSaved } from "@/lib/toast";
import { PASSWORD_HINT, USERNAME_HINT } from "@/lib/user-account";

type ProfileFormProps = {
  initial: { name: string; username: string };
};

export function ProfileForm({ initial }: ProfileFormProps) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/users/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: String(form.get("name") ?? ""),
          username: String(form.get("username") ?? ""),
          current_password: String(form.get("current_password") ?? "") || undefined,
          password: String(form.get("password") ?? "") || undefined
        })
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "บันทึกไม่สำเร็จ");
      toastSaved("บันทึกโปรไฟล์แล้ว — ถ้าเปลี่ยนชื่อผู้ใช้หรือรหัสผ่าน ให้ใช้ค่าใหม่ในการเข้าสู่ระบบครั้งถัดไป");
      router.refresh();
    } catch (error) {
      toastError(error instanceof Error ? error.message : "บันทึกไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="space-y-4" onSubmit={save}>
      <label className="block text-sm font-bold">
        ชื่อ-นามสกุล
        <input name="name" className="mt-1 h-11 w-full rounded-md border px-3" defaultValue={initial.name} required />
      </label>
      <label className="block text-sm font-bold">
        ชื่อผู้ใช้ (ไม่ต้องเป็นอีเมล)
        <input
          name="username"
          className="mt-1 h-11 w-full rounded-md border px-3"
          defaultValue={initial.username}
          autoComplete="username"
          maxLength={32}
          autoCapitalize="none"
          spellCheck={false}
          required
        />
        <span className="mt-1 block text-xs font-normal text-[#667085]">
          เปลี่ยนได้ตามต้องการ — {USERNAME_HINT} · ถ้าไม่เปลี่ยน ใช้ชื่อเดิมต่อได้
        </span>
      </label>
      <hr className="border-[#e7e2d7]" />
      <p className="text-sm font-bold text-[#123f76]">เปลี่ยนรหัสผ่าน (เว้นว่างถ้าไม่เปลี่ยน)</p>
      <label className="block text-sm font-bold">
        รหัสผ่านปัจจุบัน
        <input name="current_password" type="password" className="mt-1 h-11 w-full rounded-md border px-3" autoComplete="current-password" />
      </label>
      <label className="block text-sm font-bold">
        รหัสผ่านใหม่
        <input
          name="password"
          type="password"
          className="mt-1 h-11 w-full rounded-md border px-3"
          minLength={6}
          maxLength={128}
          pattern="[!-~]{6,128}"
          title={PASSWORD_HINT}
          autoComplete="new-password"
        />
        <span className="mt-1 block text-xs font-normal text-[#667085]">{PASSWORD_HINT}</span>
      </label>
      <Button type="submit" variant="gold" disabled={saving} className="w-full justify-center sm:w-auto">
        {saving ? "กำลังบันทึก..." : "บันทึกโปรไฟล์"}
      </Button>
    </form>
  );
}

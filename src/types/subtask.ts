export type SubtaskEvidenceItem = {
  id: string;
  caption: string;
  status: string;
  fileAssetId: string;
  filename: string;
  mimeType: string;
};

export type SubtaskItem = {
  id: string;
  title: string;
  notes: string | null;
  /** false = งานย่อยนี้ไม่ใช้รูปภาพ/เอกสารยืนยัน — ซ่อนส่วนอัปโหลด */
  needs_evidence: boolean;
  /** ผู้ใช้ปัจจุบันแก้ไขงานย่อยนี้ได้ (เจ้าของภารกิจ/หัวหน้าคณะ/ผู้ดูแล หรือผู้รับผิดชอบงานย่อยนี้) */
  can_edit: boolean;
  status: string;
  reported_progress: number;
  verified_progress: number;
  owner?: { id: string; name: string; username: string } | null;
  evidence: SubtaskEvidenceItem[];
};

export type StorageDriver = "local" | "s3";

export function getStorageDriver(): StorageDriver {
  return process.env.STORAGE_DRIVER === "s3" ? "s3" : "local";
}

export function isS3Storage() {
  return getStorageDriver() === "s3";
}

export function s3Config() {
  // ค่า minioadmin ใช้ได้เฉพาะ dev (docker-compose MinIO) — production ต้องตั้ง key จริง ไม่ fallback เป็นรหัสเริ่มต้น
  if (process.env.NODE_ENV === "production" && (!process.env.S3_ACCESS_KEY || !process.env.S3_SECRET_KEY)) {
    throw new Error("STORAGE_DRIVER=s3 ต้องตั้ง S3_ACCESS_KEY และ S3_SECRET_KEY ใน production");
  }
  return {
    bucket: process.env.S3_BUCKET ?? "mis-uploads",
    region: process.env.S3_REGION ?? "us-east-1",
    endpoint: process.env.S3_ENDPOINT,
    accessKeyId: process.env.S3_ACCESS_KEY ?? "minioadmin",
    secretAccessKey: process.env.S3_SECRET_KEY ?? "minioadmin",
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false"
  };
}

export function evidenceObjectKey(projectId: string, filename: string) {
  return `projects/${projectId}/evidence/${filename}`;
}

export function reportObjectKey(projectId: string, filename: string) {
  return `projects/${projectId}/reports/${filename}`;
}

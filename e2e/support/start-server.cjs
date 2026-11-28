// เซิร์ฟเวอร์สำหรับ E2E: build แบบ production แล้ว start โดยใช้ค่าจาก .env (ฐานข้อมูล local) เท่านั้น
// `next start` จะอ่าน .env.production ด้วย — ค่าที่มีเฉพาะในไฟล์นั้น (REDIS_URL ฯลฯ) ถูกล้างเป็นค่าว่างที่นี่
// เพื่อไม่ให้การทดสอบไปแตะบริการของ production
const fs = require("node:fs");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");

const root = path.join(__dirname, "..", "..");
const port = process.env.E2E_PORT || "3077";

function readEnvFile(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (match) out[match[1]] = match[2].replace(/^["']|["']$/g, "");
  }
  return out;
}

const local = readEnvFile(path.join(root, ".env"));
if (!local.DATABASE_URL) throw new Error("E2E: ไม่พบ DATABASE_URL ใน .env");
const host = new URL(local.DATABASE_URL).hostname;
if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
  throw new Error(`E2E: ปฏิเสธการรันกับฐานข้อมูลที่ไม่ใช่เครื่องนี้ (host: ${host})`);
}

const env = { ...process.env, ...local, NEXTAUTH_URL: `http://localhost:${port}` };
for (const key of Object.keys(readEnvFile(path.join(root, ".env.production")))) {
  if (!(key in local) && key !== "NODE_ENV") env[key] = "";
}
delete env.PORT;

const next = path.join(root, "node_modules", "next", "dist", "bin", "next");
const build = spawnSync(process.execPath, [next, "build"], { cwd: root, env, stdio: "inherit" });
if (build.status !== 0) process.exit(build.status ?? 1);

const server = spawn(process.execPath, [next, "start", "-p", port], { cwd: root, env, stdio: "inherit" });
const stop = () => server.kill();
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
process.on("exit", stop);
server.on("exit", (code) => process.exit(code ?? 0));

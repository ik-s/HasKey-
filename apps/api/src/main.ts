import { createServer } from "node:http";
import { createAppFromEnv } from "./config.js";
import { loadEnvFile } from "./env-file.js";

const fromFile = loadEnvFile();
if (fromFile.length) console.log(`.env: ${fromFile.length}개 값 읽음`);

const app = await createAppFromEnv();
const port = Number(process.env.PORT ?? 8790);
createServer((req, res) => void app.handler(req, res)).listen(port, process.env.HOST ?? "127.0.0.1", () => {
  console.log(`api [${app.mode}] ${app.describe} → http://localhost:${port}/api/view`);
});
// 진행 중 HSP 결제는 15초마다 조회 (HSP 가이드 8절)
if (app.pollMs > 0) {
  setInterval(() => app.engine.poll().catch((e: unknown) => console.error("poll", e)), app.pollMs);
}

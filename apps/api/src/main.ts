import { createServer } from "node:http";
import { createAppFromEnv } from "./config.js";
import { loadEnvFile } from "./env-file.js";

const fromFile = loadEnvFile();
if (fromFile === null) console.log(".env 없음: 기본 mock 으로 실행 (live 는 cp .env.example .env 후 .env 의 MODE 를 바꾸세요)");
else console.log(`.env: ${fromFile.length}개 값 읽음`);

const app = await createAppFromEnv();
const port = Number(process.env.PORT ?? 8790);
createServer((req, res) => void app.handler(req, res)).listen(port, process.env.HOST ?? "127.0.0.1", () => {
  console.log(`api [${app.mode}] ${app.describe} → http://localhost:${port}/api/view`);
});
// 진행 중 HSP 결제는 15초마다 조회 (HSP 가이드 8절)
if (app.pollMs > 0) {
  setInterval(() => app.engine.poll().catch((e: unknown) => console.error("poll", e)), app.pollMs);
}

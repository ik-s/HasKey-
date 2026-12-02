// 레포 루트의 .env 를 읽어 process.env 에 넣는다. 이미 있는 환경변수(셸·키체인에서 꺼낸 값)는 덮어쓰지 않고, 빈 값은 건너뛴다.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";

export function loadEnvFile(path = join(import.meta.dirname, "..", "..", "..", ".env")): string[] {
  if (!existsSync(path)) return [];
  const parsed = parseEnv(readFileSync(path, "utf8")) as Record<string, string>;
  const set: string[] = [];
  for (const [k, v] of Object.entries(parsed)) {
    if (v === "" || process.env[k] !== undefined) continue;
    process.env[k] = v;
    set.push(k);
  }
  return set;
}

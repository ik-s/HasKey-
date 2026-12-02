// 데모용 새 키를 만들어 맥 키체인에 저장하고, ~/.zshrc 의 API_KEYS 목록에도 이름을 넣는다 (key-list에 보이게).
// 값은 화면에 출력하지 않고 주소만 보여 준다. 이름은 모두 HASHKEY_ 로 시작한다.
//   pnpm --filter @offchase/hashkey-vault run keys:new
// 이미 있는 이름은 건드리지 않는다. 예전 이름(접두어 없음)으로 만든 키가 있으면 새 이름으로 옮긴다.

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const BASE = ["DEPLOYER_PRIVATE_KEY", "BUYER_AGENT_KEY", "BUYER_AGENT_KEY_2", "SUPPLIER_AGENT_KEY", "ADMIN_PRIVATE_KEY", "VERIFIER_KEY"];
// ADMIN_PRIVATE_KEY: 서버가 관리자 서명을 대신할 때만 쓴다 (MetaMask로 가면 쓰지 않음)
// VERIFIER_KEY: 오프체인 검증 서비스. 금고 가디언(동결만 가능) + EvidenceRegistry 등록 키
const user = process.env.USER!;

const get = (n: string): string | undefined => {
  try {
    return execFileSync("security", ["find-generic-password", "-a", user, "-s", n, "-w"], { stdio: ["ignore", "pipe", "ignore"] }).toString().trim() || undefined;
  } catch {
    return undefined;
  }
};
const put = (n: string, v: string) => execFileSync("security", ["add-generic-password", "-U", "-a", user, "-s", n, "-w", v], { stdio: "ignore" });
const del = (n: string) => execFileSync("security", ["delete-generic-password", "-a", user, "-s", n], { stdio: "ignore" });

const names: string[] = [];
for (const b of BASE) {
  const n = `HASHKEY_${b}`;
  names.push(n);
  const cur = get(n);
  if (cur) {
    console.log(`= ${n} 이미 있음 · 주소 ${privateKeyToAccount(cur as Hex).address}`);
    continue;
  }
  const old = get(b);
  if (old) {
    put(n, old);
    del(b);
    console.log(`→ ${b} 를 ${n} 로 옮김 · 주소 ${privateKeyToAccount(old as Hex).address}`);
    continue;
  }
  const k = generatePrivateKey();
  put(n, k);
  console.log(`✓ ${n} 저장 · 주소 ${privateKeyToAccount(k).address}`);
}

// ~/.zshrc 의 API_KEYS=(...) 에 이름 추가 (key-add와 같은 방식)
const rc = join(homedir(), ".zshrc");
try {
  const text = readFileSync(rc, "utf8");
  const m = /^API_KEYS=\(([^)]*)\)/m.exec(text);
  if (!m) throw new Error("API_KEYS 줄 없음");
  const list = m[1]!.split(/\s+/).filter(Boolean);
  const add = names.filter((n) => !list.includes(n));
  const drop = new Set(BASE); // 예전 이름은 목록에서 뺀다
  const next = [...list.filter((n) => !drop.has(n)), ...add];
  if (add.length || next.length !== list.length + add.length) {
    writeFileSync(rc, text.replace(m[0], `API_KEYS=(${next.join(" ")})`));
    console.log(`\n~/.zshrc API_KEYS 목록 갱신: ${add.join(" ") || "(변경 없음)"}`);
  }
  console.log("새 터미널을 열거나 `source ~/.zshrc` 뒤 `key-list` 로 확인하세요.");
} catch (e) {
  console.log(`\n~/.zshrc 자동 갱신 실패 (${(e as Error).message}). API_KEYS 목록에 직접 추가: ${names.join(" ")}`);
}
console.log("테스트넷 HSK는 HASHKEY_DEPLOYER_PRIVATE_KEY 주소에만 받으면 된다 (배포 스크립트가 다른 주소에 가스를 나눠 줌).");

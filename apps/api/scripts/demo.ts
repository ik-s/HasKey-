// 키 탈취 데모를 API로 한 바퀴 (서버가 떠 있어야 함). API=http://localhost:8790 pnpm demo
//   관리자 키가 서버에 없으면(MetaMask) 폐기 단계에서 멈추고 무엇을 보내야 하는지 알려준다.

const API = process.env.API ?? "http://localhost:8790";

async function call(method: string, path: string, body?: unknown) {
  const r = await fetch(API + path, { method, headers: { "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const j = (await r.json()) as Record<string, unknown>;
  if (!r.ok) {
    const e = j.error as { code: string; message: string; details?: unknown };
    console.error(`✗ ${method} ${path}: ${e.code} ${e.message}`);
    if (e.details) console.error(JSON.stringify(e.details, null, 2));
    process.exit(1);
  }
  return j as any;
}

const line = (v: any) => {
  console.log(`\n[${v.demo.step}/8] ${v.demo.title}`);
  for (const p of v.payments) console.log(`  ${p.id.padEnd(8)} ${String(p.amount).padStart(6)} USDC → ${p.counterparty.padEnd(8)} ${p.state.padEnd(9)} moved ${p.moved ?? "확인 전"}${p.reason ? ` · ${p.reason}` : ""}${p.txs?.length ? ` · ${p.txs.map((t: any) => t.url ?? t.hash).join(" ")}` : ""}`);
  for (const a of v.agents) console.log(`  ${a.id.padEnd(16)} ${a.version} ${a.status.text}${a.blockedAttempts ? ` · blocked ${a.blockedAttempts}` : ""}`);
  console.log(`  vault ${v.vault.address} balance ${v.vault.balance} USDC`);
};
const view = () => call("GET", "/api/view?scope=operator");
const step = async (method: string, path: string, body?: unknown) => {
  await call(method, path, body);
  line(await view());
};

await step("POST", "/api/demo/reset");
await step("POST", "/api/demo/start");
await step("POST", "/api/demo/detect");
await step("POST", "/api/agents/AGT-BEANLAB-01/revoke", {});
await step("POST", "/api/demo/attempt");
await step("POST", "/api/incidents/INC-2026-001/review");
await step("POST", "/api/demo/replace");
await call("POST", "/api/demo/settle");
let v = await view();
for (let i = 0; i < 60 && v.demo.step < 8; i++) {
  await new Promise((r) => setTimeout(r, 5000));
  v = await view();
}
line(v);
await step("POST", "/api/demo/retry");
v = await view();
const atk = v.payments.filter((p: any) => p.attack);
const ok = v.demo.step === 8 && v.demo.duplicateRejected && atk.every((p: any) => p.state === "blocked" && p.moved === 0) && v.payments.find((p: any) => p.id === "PAY-002")?.state === "settled";
console.log(ok ? "\nAll steps as expected: stolen key moved 0, new agent settled, duplicate rejected." : "\nUnexpected result");
process.exit(ok ? 0 : 1);

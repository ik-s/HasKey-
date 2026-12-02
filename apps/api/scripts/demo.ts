// Run against a separately started local mock API.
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
  console.log(`\n[${v.demo.step}/9] ${v.demo.title}`);
  for (const p of v.payments) console.log(`  ${p.id.padEnd(8)} ${String(p.amount).padStart(6)} USDC → ${p.counterparty.padEnd(8)} ${p.state.padEnd(9)} moved ${p.moved ?? "확인 전"}${p.reason ? ` · ${p.reason}` : ""}${p.txs?.length ? ` · ${p.txs.map((t: any) => t.url ?? t.hash).join(" ")}` : ""}`);
  for (const a of v.agents) console.log(`  ${a.id.padEnd(16)} ${a.version} ${a.status.text}${a.blockedAttempts ? ` · blocked ${a.blockedAttempts}` : ""}`);
  console.log(`  vault ${v.vault.address} balance ${v.vault.balance} USDC`);
};
const view = () => call("GET", "/api/view?scope=operator");
const step = async (method: string, path: string, body?: unknown) => {
  await call(method, path, body);
  line(await view());
};

const initial = await view();
if (initial.mode !== "mock") throw new Error("자동 시연은 로컬 Mock 환경에서만 실행합니다.");
for (const path of ["demo/reset","demo/start","documents/sample/mismatch","documents/propose","documents/decide",
  "incidents/INC-2026-001/review","documents/sample/normal","demo/replace","documents/propose","documents/decide","demo/settle","demo/retry"]) {
  await step("POST","/api/"+path);
}
const final = await view();
const blocked = final.documents["PAY-001"], resumed = final.documents["PAY-002"];
const ok = blocked.decision.result === "REJECT" && blocked.execution.hspSubmitted === "no" &&
  blocked.execution.freeze === "confirmed" && resumed.execution.settlement === "mock" && final.demo.duplicateRejected;
console.log(ok ? "Mock demo passed" : "Unexpected result");
process.exitCode = ok ? 0 : 1;

// 키 탈취 데모 전체 흐름 (ganache에 실제 금고 + 목 HSP). 프론트 목과 같은 단계(0~9)로 진행
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMockTradeEngine } from "./mock.js";

let m: Awaited<ReturnType<typeof createMockTradeEngine>>;
beforeAll(async () => {
  m = await createMockTradeEngine();
}, 60_000);
afterAll(async () => m?.close());

describe("TradeEngine: stolen agent key", { timeout: 120_000 }, () => {
  it("runs the whole story with on-chain enforcement and evidence", async () => {
    const e = m.engine;
    await expect(e.run("detect")).rejects.toMatchObject({ code: "DEMO_ORDER" });

    await e.run("start");
    let v = await e.view("operator");
    expect(v.demo.step).toBe(2);
    expect(v.agents.map((a) => [a.id, a.version, a.status.text, a.method])).toEqual([["AGT-BEANLAB-01", "G1", "유효", "API"]]);
    expect(v.trade.contract?.hash).toMatch(/^0x/);
    expect(v.payments).toEqual([expect.objectContaining({ id: "PAY-001", amount: 1000, state: "pending", moved: null, counterparty: "생두 공급사" })]);
    expect(v.vault!.balance).toBe(10000);

    // 탈취 키로 금고 직접 호출 → 0원, 자동 동결, 사고
    await e.run("detect");
    v = await e.view("operator");
    expect(v.demo.step).toBe(3);
    const atk = v.payments.find((p) => p.id === "ATK-001")!;
    expect(atk).toMatchObject({ state: "blocked", moved: 0, attack: true, counterparty: "공격자 지갑", incidentId: "INC-2026-001" });
    expect(atk.reasonCodes).toContain("PAYEE_NOT_ALLOWED");
    expect(atk.txs![0]!.hash).toMatch(/^0x/);
    expect(v.agents[0]).toMatchObject({ chainStatus: "FROZEN", active: true, blockedAttempts: 1, status: { text: "동결 · 탈취 의심" } });
    expect(v.incident).toMatchObject({ id: "INC-2026-001", reporter: "HashKey Chain 금고 (자동 탐지)", trigger: { by: "tripwire" } });
    expect(v.vault!.balance).toBe(10000);
    expect(v.demo.available).toEqual([]);

    // 폐기 반영 실패 재현 → 다시 폐기
    await e.setRevocationFailure(true);
    await e.revoke("AGT-BEANLAB-01");
    v = await e.view();
    expect(v.agents[0]).toMatchObject({ revokeState: "failed", chainStatus: "FROZEN" });
    await e.revoke("AGT-BEANLAB-01");
    v = await e.view("operator");
    expect(v.agents[0]).toMatchObject({ chainStatus: "REVOKED", status: { text: "폐기됨" }, active: false });
    expect(v.agents[0]!.revokeState).toBeUndefined();
    expect(v.demo).toMatchObject({ step: 4, available: ["attempt"], failRevocation: false });

    // 탈취 키로 PAY-001 재실행 → 금고 거부
    await e.run("attempt");
    v = await e.view("operator");
    expect(v.payments.find((p) => p.id === "PAY-001")).toMatchObject({ state: "blocked", moved: 0, reasonCodes: ["NOT_ACTIVE"], hsp: "미호출", checkedPermission: "G1 · 폐기됨" });
    expect(v.incident!.payments).toEqual(["ATK-001", "PAY-001"]);
    expect(v.incident!.status.text).toBe("지급 여부 확인 필요");

    await e.review("INC-2026-001");
    await e.run("replace");
    v = await e.view("operator");
    expect(v.demo.step).toBe(7);
    expect(v.agents.find((a) => a.id === "AGT-BEANLAB-02")).toMatchObject({ version: "G2", mandateId: 2, chainStatus: "ACTIVE" });

    await e.run("settle");
    v = await e.view("operator");
    const p2 = v.payments.find((p) => p.id === "PAY-002")!;
    expect(p2).toMatchObject({ state: "settled", hsp: "payment-finalized", scenarioAmount: 1000, moved: 0 });
    expect(p2.txs!.map((t) => t.label)).toEqual(["금고 결제 승인 (Sepolia에서 HSP 정산)", "HSP 정산 기록"]);
    expect(p2.hspTx?.url).toMatch(/^https:\/\/sepolia\.etherscan\.io\/tx\/0x/);
    expect(v.demo).toMatchObject({ step: 8, available: ["retry"] });
    expect(v.agents.find((a) => a.id === "AGT-BEANLAB-02")!.spent).toBe(1000);

    // 중복 결제 요청 → 금고 check에서 거절, tx 없음
    const before = (await e.evidence()).length;
    await e.run("retry");
    v = await e.view("operator");
    expect(v.demo.duplicateRejected).toBe(true);
    expect((await e.evidence()).length).toBe(before);
    expect(v.payments.find((p) => p.id === "PAY-002")!.history.at(-1)).toMatchObject({ id: "duplicate" });

    // 공급기업 화면: 공격 요청·사고·Agent는 안 보이고 결제 증빙만
    await e.setWorkspace("supplier");
    v = await e.view();
    expect(v.company).toBe("supplier");
    expect(v.agents).toEqual([]);
    expect(v.incident).toBeUndefined();
    expect(v.payments.map((p) => p.id)).toEqual(["PAY-001", "PAY-002"]);
    expect(v.payments[0]).toMatchObject({ counterparty: "빈랩", history: [], evidence: "관련 결제의 HSP 제출 및 대금 수취 없음" });
    await e.setWorkspace("buyer");

    const ev = (await e.evidence()).map((x) => x.name);
    expect(ev).toEqual(["PayeeSet", "MandateGranted", "MandateFrozen", "Blocked", "MandateRevoked", "Blocked", "MandateGranted", "ExternalAuthorized", "HspConfirmed"]);

    await e.run("reset");
    v = await e.view("operator");
    expect(v.demo.step).toBe(0);
    expect(v.payments).toEqual([]);
  });

  it("auto-freeze → suggested response → one approval rotates G1 to G2 → PAY-002", async () => {
    const e = m.engine;
    await e.run("start");
    await e.run("detect");
    let v = await e.view("operator");
    const recs = v.incident!.recommendations!;
    expect(recs.map((r) => r.id)).toEqual(["rotate", "revoke", "hold", "review", "payees", "limits"]);
    expect(recs.every((r) => !r.done)).toBe(true);
    expect(recs.find((r) => r.id === "limits")!.basedOn).toEqual(["OVER_PER_PAYMENT", "OVER_DAILY_CAP"]);

    const before = (await e.evidence()).length;
    await e.rotate("AGT-BEANLAB-01");
    const after = await e.evidence();
    // 한 트랜잭션: MandateRevoked(G1) + MandateGranted(G2)
    const added = after.slice(before);
    expect(added.map((x) => x.name)).toEqual(["MandateRevoked", "MandateGranted"]);
    expect(new Set(added.map((x) => x.tx_hash)).size).toBe(1);

    v = await e.view("operator");
    expect(v.demo.step).toBe(4);
    expect(v.agents.map((a) => [a.version, a.chainStatus])).toEqual([["G1", "REVOKED"], ["G2", "ACTIVE"]]);
    expect(v.incident!.recommendations!.filter((r) => r.done).map((r) => r.id)).toEqual(["rotate", "revoke"]);
    await expect(e.rotate("AGT-BEANLAB-01")).rejects.toMatchObject({ code: "NOT_ACTIVE" });

    await e.run("attempt");
    expect((await e.view()).payments.find((p) => p.id === "PAY-001")).toMatchObject({ state: "blocked", moved: 0, reasonCodes: ["NOT_CURRENT_AGENT"] });
    await e.review("INC-2026-001");
    await e.run("replace"); // G2는 이미 있으므로 다시 부여하지 않고 PAY-002만
    v = await e.view("operator");
    expect(v.agents.filter((a) => a.version === "G2")).toHaveLength(1);
    expect(v.incident!.recommendations!.filter((r) => r.action).every((r) => r.done)).toBe(true);
    expect((await e.evidence()).filter((x) => x.name === "MandateGranted")).toHaveLength(2);
    await e.run("settle");
    v = await e.view("operator");
    expect(v.payments.find((p) => p.id === "PAY-002")!.state).toBe("settled");
    await e.run("reset");
  });

  it("manual report path and external agent connection", async () => {
    const e = m.engine;
    await e.run("start");
    await expect(e.connect({ name: "x", identifier: "AGT-BEANLAB-01", method: "API", counterparty: "생두 공급사", limit: 1, token: "USDC", expires: "2099-01-01T00:00:00Z" })).rejects.toMatchObject({ code: "DUPLICATE" });
    await e.connect({ name: "정산 Agent", identifier: "AGT-EXT-01", method: "SDK", counterparty: "생두 공급사", limit: 500, token: "USDC", expires: "2099-01-01T00:00:00Z" });
    await e.report("AGT-BEANLAB-01");
    const v = await e.view("operator");
    expect(v.demo.step).toBe(3);
    expect(v.incident).toMatchObject({ reporter: "빈랩 보안 담당자", type: "Agent 인증 키 탈취 의심" });
    expect(v.incident!.trigger).toBeUndefined();
    expect(v.agents.find((a) => a.id === "AGT-EXT-01")).toMatchObject({ version: "M1", method: "SDK", active: true });
    await e.run("reset");
  });
});

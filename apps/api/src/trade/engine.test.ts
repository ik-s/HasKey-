import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createMockTradeEngine } from "./mock.js";
import { samplePdf } from "../offchain/documents.js";
import { evaluate, verifyBundle, type RegistryReader } from "../offchain/verifier.js";
import { termsHash } from "../offchain/crypto.js";
import type { Bundle } from "../offchain/records.js";

let m: Awaited<ReturnType<typeof createMockTradeEngine>>;
let first: Bundle;
beforeAll(async () => { m = await createMockTradeEngine(); },60000);
afterAll(async () => { await m?.close(); });
describe.sequential("document payment workflow", {timeout:120000}, () => {
  it("rejects a simulated proposal before HSP or vault payment and confirms Guardian freeze separately",async () => {
    const e = m.engine;
    await e.run("start");
    const prepare = vi.spyOn(m.chain().hsp,"preparePayment");
    await expect(e.decide()).rejects.toThrow();
    await expect(e.upload(Buffer.from("not PDF"),"invoice.pdf")).rejects.toThrow();
    await e.upload("mismatch","mismatch.pdf");
    await e.propose();
    const { vault, accounts } = m.chain();
    const signer = vault.as.bind(vault);
    let releaseFreeze!: () => void;
    let notifyFreeze!: () => void;
    const release = new Promise<void>(resolve => { releaseFreeze = resolve; });
    const freezeStarted = new Promise<void>(resolve => { notifyFreeze = resolve; });
    const guardian = vi.spyOn(vault, "as").mockImplementation(address => {
      const wallet = signer(address);
      if (address.toLowerCase() !== accounts.guardian.toLowerCase()) return wallet;
      return { ...wallet, freeze: async reason => {
        notifyFreeze();
        await release;
        return wallet.freeze(reason);
      } };
    });
    const deciding = e.decide();
    try {
      await Promise.race([freezeStarted, deciding.then(() => { throw new Error("Expected Guardian freeze"); })]);
      const pending = await e.view();
      expect(pending.payments[0]?.state).toBe("blocked");
      expect(pending.documents!["PAY-001"]).toMatchObject({ freezeStatus: "checking", execution: { freeze: "not-requested" } });
    } finally {
      releaseFreeze();
      await deciding.finally(() => guardian.mockRestore());
    }
    const view = await e.view();
    const doc = view.documents!["PAY-001"]!;
    expect(doc.decision).toMatchObject({result:"REJECT",reasons:["PAYEE_MISMATCH"]});
    expect(doc.request!.source).toBe("simulation");
    expect(doc.request!.payee).not.toBe(doc.contract.payee);
    expect(doc.execution).toMatchObject({hspSigned:"no",hspSubmitted:"no",actualUnits:null,freeze:"confirmed"});
    expect(doc.freezeStatus).toBeUndefined();
    expect(view.agents[0]!.chainStatus).toBe("FROZEN");
    expect((await e.evidence()).map(x=>x.name)).not.toContain("Blocked");
    expect(prepare).not.toHaveBeenCalled();
    first = await e.store.load(doc.evidenceIds[0]!);
    const second = await e.store.load(doc.evidenceIds[1]!);
    expect(first.anchor).toMatchObject({mode:"onchain",chainId:31337,registry:m.chain().registry.address});
    expect(await e.verify(first)).toMatchObject({status:"VERIFIED",decision:"REJECT",checks:{registryHash:"passed",registryEvent:"passed"}});
    expect(await e.verify(second)).toMatchObject({status:"VERIFIED",checks:{vaultFreeze:"passed"}});
    expect(first.payload.execution.freeze).toBe("not-requested");
    expect(second.payload.previousHash).toBe(termsHash(first.payload));
    expect((await e.verify(second)).checks.vaultFreeze).toBe("passed");
    await expect(e.run("settle")).rejects.toThrow();
  });
  it("replays downloaded evidence with external trust, detects edits and distinguishes missing PDF/chain",async () => {
    const e = m.engine, pdf = await e.store.original(first.payload.document.id);
    const report = await verifyBundle(first,e.trust,{},pdf);
    expect(report).toMatchObject({status:"UNVERIFIABLE",decision:"REJECT",checks:{originalPdf:"passed",decisionReplay:"passed"}});
    expect((await e.verify(first)).checks.originalPdf).toBe("not-run");
    expect((await e.verify(first,Buffer.from("altered"))).status).toBe("INVALID");
    for (const change of [(b:Bundle)=>b.payload.request.body.payee=b.payload.contract.body.payee,
      (b:Bundle)=>b.payload.request.body.amountUnits="9",(b:Bundle)=>b.payload.policy.body.maxUnits="99",
      (b:Bundle)=>b.payload.decision.body.result="APPROVE"]) {
      const copy = structuredClone(first); change(copy);
      expect((await verifyBundle(copy,e.trust)).status).toBe("INVALID");
    }
    expect((await verifyBundle(first,{...e.trust,verifier:e.trust.supplier})).status).toBe("INVALID");
    const chainTamper = structuredClone(first);
    chainTamper.payload.request.body.amountUnits = "1";
    expect((await e.verify(chainTamper)).status).toBe("TAMPERED");
    const wrongReceipt = structuredClone(first);
    wrongReceipt.anchor.tx = "0x" + "ff".repeat(32);
    expect((await e.verify(wrongReceipt)).status).toBe("INVALID");
    const anchored = structuredClone(first), hash = anchored.seal.body.payloadHash;
    const addr = e.trust.vault, tx = "0x"+"ab".repeat(32);
    Object.assign(anchored.anchor,{mode:"onchain",chainId:31337,registry:addr,tx,block:20});
    const registry: RegistryReader = {address:addr,chainId:31337,lookup:async()=>({hash,paymentId:first.payload.request.body.paymentId,tx,block:20}),confirmedEvent:async()=>true};
    expect((await verifyBundle(anchored,e.trust,{registry})).status).toBe("VERIFIED");
    expect((await verifyBundle(anchored,e.trust,{registry:{...registry,confirmedEvent:async()=>false}})).status).toBe("INVALID");
    const altered = structuredClone(anchored); altered.payload.request.body.amountUnits = "1";
    expect((await verifyBundle(altered,e.trust,{registry})).status).toBe("TAMPERED");
    expect((await verifyBundle(anchored,e.trust,{registry:{...registry,lookup:async()=>{throw Error("RPC offline");}}})).status).toBe("UNVERIFIABLE");
    const b = first.payload, req = {...b.request.body,payee:b.contract.body.payee};
    const snap = {...b.decision.body.snapshot,allowedPayee:true};
    expect(evaluate(b.contract.body,b.policy.body,{...req,amountUnits:"1"},snap,true).reasons).toEqual(["AMOUNT_MISMATCH"]);
    expect(evaluate(b.contract.body,b.policy.body,req,{...snap,available:false},true).reasons).toContain("POLICY_UNAVAILABLE");
  });
  it("quarantines the original, rotates to a fresh agent and submits the clean signed invoice only once",async () => {
    const e = m.engine;
    await e.review("INC-2026-001");
    expect((await e.view()).documents!["PAY-001"]!.documents[0]!.quarantined).toBe(true);
    await expect(e.upload("mismatch","renamed.pdf")).rejects.toThrow("격리");
    await expect(e.run("replace")).rejects.toThrow();
    await e.upload("normal","clean.pdf"); await e.run("replace");
    const replaced = await e.view();
    expect(replaced.agents[0]!.chainStatus).toBe("REVOKED");
    expect(replaced.incident?.revokedAt).toBeDefined();
    for (const history of [replaced.agents[0]!.history, replaced.incident!.timeline]) {
      expect(history.filter(entry => entry.id === "freeze" || entry.id === "revoke").map(entry => entry.title))
        .toEqual(["G1 권한 동결 확인", "G1 권한 폐기 확인"]);
    }
    await expect(e.run("settle")).rejects.toThrow();
    await e.propose(); await e.decide();
    const before = (await e.view()).documents!["PAY-002"]!;
    expect(before.decision?.result).toBe("APPROVE");
    const hsp = m.chain().hsp;
    const prepare = hsp.preparePayment.bind(hsp);
    vi.spyOn(hsp,"preparePayment").mockImplementationOnce(async (flow,payer) => {
      const prepared = await prepare(flow,payer);
      delete prepared.payment_request_id;
      return prepared;
    });
    const order = vi.spyOn(hsp,"getOrder");
    const concurrent = await Promise.allSettled([e.run("settle"),e.run("settle")]);
    expect(concurrent.filter(x=>x.status==="fulfilled")).toHaveLength(1);
    expect(order).toHaveBeenCalledOnce();
    await e.run("retry");
    const v = await e.view("operator");
    expect(v.demo.duplicateRejected).toBe(true);
    expect(v.documents!["PAY-002"]!.execution).toMatchObject({mode:"mock",settlement:"mock",actualUnits:"0",hspSigned:"yes",hspSubmitted:"yes"});
    expect((await e.evidence()).filter(x=>x.name==="ExternalAuthorized")).toHaveLength(1);
    expect(v.payments[1]).toMatchObject({ state: "settled", hspOrderCreated: true, moved: 0, scenarioAmount: v.trade.amount });
    expect(v.payments[1]!.hspTx).toBeUndefined();
    const settlement = v.payments[1]?.history.find(entry => entry.id === "settle");
    expect(settlement).toMatchObject({ title: "모의 정산 완료" });
    expect(settlement?.description).toContain("실제 지급 0 USDC");
  });
  it("records the rejection even when Guardian is unavailable",async () => {
    const e=m.engine;
    await e.run("reset"); await e.run("start");
    const {vault,accounts}=m.chain();
    await vault.as(accounts.admin).setGuardian("0x0000000000000000000000000000000000000000");
    await e.upload("mismatch","invoice.pdf"); await e.propose(); await e.decide();
    const v=await e.view();
    expect(v.documents!["PAY-001"]!.execution).toMatchObject({freeze:"failed",hspCalled:false,hspSubmitted:"no"});
    expect(v.agents[0]!.chainStatus).toBe("ACTIVE");
  });
  it("rechecks the mandate if it changes during payment preparation",async () => {
    const e=m.engine; await e.run("reset"); await e.run("start");
    await e.upload("normal","invoice.pdf"); await e.propose(); await e.decide();
    const {vault,hsp,accounts}=m.chain(), prepare=hsp.preparePayment.bind(hsp);
    vi.spyOn(hsp,"preparePayment").mockImplementationOnce(async (flow,payer) => {
      const prepared=await prepare(flow,payer);
      await vault.as(accounts.guardian).freeze("administrative hold");
      return prepared;
    });
    const submit=vi.spyOn(hsp,"finalizeAndSubmit");
    await e.run("settle");
    expect((await e.view()).payments[0]!.reasonCodes).toContain("PERMISSION_REVOKED");
    expect(submit).not.toHaveBeenCalled();
  });
  it("blocks an altered HSP typed chain on the direct normal-invoice path",async () => {
    const e=m.engine; await e.run("reset"); await e.run("start");
    const doc=(await e.view()).documents!["PAY-001"]!;
    await e.upload(samplePdf(doc.contract.payee,doc.contract.amountUnits),"normal.pdf");
    await e.propose(); await e.decide();
    m.chain().hsp.tamper = p => {p.typed_data.domain.chainId=1;};
    await e.run("settle");
    expect((await e.view()).payments[0]).toMatchObject({state:"blocked",reasonCodes:["CHAIN_MISMATCH"],moved:null});
  });
  it("shows metadata registration without an active connection or vault mandate", async () => {
    const e = m.engine;
    const identifier = "existing-buying-agent";
    await e.connect({
      identifier, name: "구매 Agent", method: "API", counterparty: "원두종결", limit: 150, token: "USDC",
      expires: new Date(Date.now() + 86400000).toISOString(),
    });
    const agent = (await e.view()).agents.find(row => row.identifier === identifier);
    expect(agent).toMatchObject({ integrationStatus: "registered", connected: false, active: false, status: { text: "권한 미부여" } });
    expect(agent?.mandateId).toBeUndefined();
  });
});

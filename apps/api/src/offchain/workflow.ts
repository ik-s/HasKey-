import { randomUUID } from "node:crypto";
import type { Hex } from "viem";
import { fromRaw, toRaw } from "@offchase/core";
import type { ViemVault } from "@offchase/hashkey-vault";
import { sign, termsHash, verifySigned, type Signed } from "./crypto.js";
import { Bundle, Policy, Request, type Contract, type Execution, type Snapshot, type Trust } from "./records.js";
import { EvidenceStore } from "./store.js";
import { analyze, proposeFields, DocumentError } from "./documents.js";
import { evaluate, type RegistryAdapter } from "./verifier.js";

export class PaymentCase {
  readonly documents: Awaited<ReturnType<typeof analyze>>[] = [];
  request?: Signed<Request>;
  latest?: Bundle;
  readonly evidenceIds: string[] = [];
  constructor(readonly contract: Signed<Contract>, readonly supplier: Signed<Contract>, readonly policy: Signed<Policy>,
    readonly paymentId: string, private readonly store: EvidenceStore, private readonly writer: Hex, private readonly registry?: RegistryAdapter) {}
  async upload(pdf: Buffer, name: string, excluded: string[]) {
    if (this.latest) throw new DocumentError("이미 판단한 요청입니다.");
    const analysis = await analyze(pdf,name,this.contract.body.tradeId);
    if (excluded.includes(analysis.document.sha256)) throw new DocumentError("격리된 문서입니다.");
    await this.store.document(analysis.document.id,pdf,analysis);
    this.documents.push(analysis);
    this.request = undefined;
  }
  async propose(key: Hex) {
    const doc = this.documents.at(-1);
    if (this.latest || !doc || doc.quarantined) throw new DocumentError("새로운 청구서가 필요합니다.");
    const c = this.contract.body;
    const request = Request.parse({id:randomUUID(),paymentId:this.paymentId,documentId:doc.document.id,
      documentHash:doc.document.sha256,tradeId:c.tradeId,contractId:c.contractId,contractHash:termsHash(c),policyHash:termsHash(this.policy.body),
      agentId:this.policy.body.agentId,supplier:c.supplier,asset:c.asset,token:c.token,chainId:c.chainId,...proposeFields(doc.text),
      createdAt:new Date().toISOString(),contextId:doc.contextId,source:"simulation"});
    this.request = await sign(key,request);
  }
  async assessment(vault: ViemVault, trust: Trust) {
    const r = this.request;
    if (!r) throw new DocumentError("결제 제안이 필요합니다.");
    const p = this.policy.body;
    const signatureChecks = await Promise.all([verifySigned(this.contract,trust.buyer),verifySigned(this.supplier,trust.supplier),
      verifySigned(this.policy,trust.authority),verifySigned(r,trust.agents[r.body.agentId] ?? "")]);
    const valid = signatureChecks.every(Boolean) && termsHash(this.contract.body) === termsHash(this.supplier.body);
    let snapshot: Snapshot = {available:false,observedAt:0,block:0,active:false,duplicate:false,allowedPayee:false,withinLimits:false};
    try {
      const [m,head,reasons] = await Promise.all([vault.mandate(),vault.head(),vault.check(r.body.payee,fromRaw(r.body.amountUnits,6),this.paymentId)]);
      snapshot = {available:!!m && reasons.every(code => !["LOW_BALANCE","FUNDING_OPEN"].includes(code)),observedAt:head.unix,block:head.block,
        active:m?.status === "ACTIVE" && m.id === p.mandate && m.agent.toLowerCase() === p.agent.toLowerCase() && m.expires_at > head.unix,
        duplicate:reasons.includes("DUPLICATE_REF"),allowedPayee:!reasons.includes("PAYEE_NOT_ALLOWED"),withinLimits:!reasons.some(code => code.startsWith("OVER_"))};
    } catch { /* No readable mandate means the payment remains blocked. */ }
    return { snapshot,...evaluate(this.contract.body,p,r.body,snapshot,valid) };
  }
  async decide(vault: ViemVault, trust: Trust, mode: Execution["mode"]) {
    if (this.latest) throw new DocumentError("이미 판단한 요청입니다.");
    const assessment = await this.assessment(vault,trust);
    const r = this.request!, doc = this.documents.at(-1)!;
    const decision = await sign(this.writer,{requestHash:termsHash(r.body),documentRecordHash:termsHash(doc.document),
      policyHash:termsHash(this.policy.body),at:new Date().toISOString(),rules:"haskey/1" as const,...assessment});
    const execution: Execution = {paymentId:this.paymentId,mode,hspCalled:false,reasons:[],hspSigned:"no",hspSubmitted:"no",settlement:"unsubmitted",
      actualUnits:null,hspId:null,settlementTx:null,mandateStatus:assessment.snapshot.active ? "ACTIVE" : "unconfirmed",freeze:"not-requested",freezeTx:null};
    this.latest = await this.store.append({format:"HasKey/1",id:randomUUID(),previousHash:null,document:doc.document,
      contract:this.contract,supplierApproval:this.supplier,policy:this.policy,request:r,decision,execution},this.writer,this.registry);
    this.evidenceIds.push(this.latest.payload.id);
    return assessment;
  }
  async follow(update: Partial<Execution>) {
    if (!this.latest) throw new Error("Missing decision");
    const previous = this.latest.payload;
    this.latest = await this.store.append({...previous,id:randomUUID(),previousHash:termsHash(previous),
      execution:{...previous.execution,...update}},this.writer,this.registry);
    this.evidenceIds.push(this.latest.payload.id);
  }
  quarantine() {
    const doc = this.documents.find(d => d.document.id === this.request?.body.documentId);
    if (doc) doc.quarantined = true;
  }
  view() {
    return { paymentId:this.paymentId,contract:this.contract.body,policy:this.policy.body,
      documents:this.documents.map(d => ({...d.document,excerpt:d.text.slice(0,1500),quarantined:d.quarantined})),
      request:this.request?.body,decision:this.latest?.payload.decision.body,execution:this.latest?.payload.execution,
      evidenceIds:[...this.evidenceIds] };
  }
}
export function baseUnits(amount: string) { return toRaw(amount,6); }

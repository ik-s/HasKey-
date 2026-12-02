import { createHash } from "node:crypto";
import { Bundle, type Contract, type Policy, type Request, type Snapshot, type Trust } from "./records.js";
import { canonical, termsHash, verifySigned } from "./crypto.js";

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
export const digestPdf = (bytes: Uint8Array) => "0x" + createHash("sha256").update(bytes).digest("hex");
export function evaluate(c: Contract, p: Policy, r: Request, s: Snapshot, validSignatures: boolean) {
  const reasons: string[] = [];
  if (!validSignatures) reasons.push("INVALID_SIGNATURE");
  if (!s.available) reasons.push("POLICY_UNAVAILABLE");
  if (r.contractId !== c.contractId || r.tradeId !== c.tradeId || r.contractHash !== termsHash(c) ||
      p.contractHash !== r.contractHash || r.policyHash !== termsHash(p)) reasons.push("CONTRACT_MISMATCH");
  if (r.agentId !== p.agentId || !s.active || s.observedAt >= p.expiresAt) reasons.push("PERMISSION_REVOKED");
  if (r.supplier !== c.supplier || r.supplier !== p.allowedSupplier) reasons.push("COUNTERPARTY_MISMATCH");
  if (!same(r.payee,c.payee) || !same(r.payee,p.payee) || !s.allowedPayee) reasons.push("PAYEE_MISMATCH");
  if (r.amountUnits !== c.amountUnits || BigInt(c.unitUnits)*BigInt(c.quantity) !== BigInt(c.amountUnits) || r.amountUnits === "0") reasons.push("AMOUNT_MISMATCH");
  if (r.asset !== c.asset || !same(r.token,c.token)) reasons.push("ASSET_MISMATCH");
  if (r.chainId !== c.chainId) reasons.push("CHAIN_MISMATCH");
  if (BigInt(r.amountUnits) > BigInt(p.maxUnits) || !s.withinLimits) reasons.push("LIMIT_EXCEEDED");
  if (s.duplicate) reasons.push("DUPLICATE_PAYMENT");
  return { result: reasons.length ? "REJECT" as const : "APPROVE" as const, reasons };
}

// A live implementation must derive its address, ABI, chain and event decoder from operator configuration.
export interface RegistryReader {
  address: string; chainId: number;
  explorerTx?: string;
  lookup(evidenceId: string, paymentId: string): Promise<{ hash: string; paymentId: string; tx: string; block: number } | null>;
  confirmedEvent(record: NonNullable<Awaited<ReturnType<RegistryReader["lookup"]>>>, evidenceId: string): Promise<boolean>;
}
export interface RegistryAdapter extends RegistryReader {
  register(evidenceId: string, paymentId: string, hash: string): Promise<Bundle["anchor"]>;
}
export interface EvidenceReaders {
  registry?: RegistryReader;
  freeze?: (bundle: Bundle) => Promise<boolean>;
  transfer?: (bundle: Bundle) => Promise<boolean>;
}
type Check = "passed" | "failed" | "not-run" | "not-applicable";
export async function verifyBundle(input: unknown, trust: Trust, readers: EvidenceReaders = {}, pdf?: Uint8Array) {
  const checks: Record<string,Check> = {};
  const check = (name: string, ok: boolean) => { checks[name] = ok ? "passed" : "failed"; };
  const parsed = Bundle.safeParse(input);
  check("schema", parsed.success);
  if (!parsed.success) return { status: "INVALID", checks };
  const { payload: b, seal, anchor } = parsed.data;
  const policy = b.policy.body, request = b.request.body, decision = b.decision.body, exec = b.execution;
  const payloadHash = termsHash(b);
  const agent = trust.agents[request.agentId];
  const signatures = await Promise.all([
    verifySigned(b.contract, trust.buyer), verifySigned(b.supplierApproval, trust.supplier),
    verifySigned(b.policy, trust.authority), verifySigned(b.request, agent ?? ""), verifySigned(b.decision, trust.verifier),
    verifySigned(seal, trust.verifier)
  ]);
  ["buyer","supplier","policy","request","decision","seal"].forEach((k,i) => check(k + "Signature", !!signatures[i]));
  check("contractHash",termsHash(b.contract.body) === request.contractHash && canonical(b.contract.body) === canonical(b.supplierApproval.body));
  check("policyHash",termsHash(policy) === request.policyHash && decision.policyHash === request.policyHash);
  check("references",!!agent && same(policy.agent,agent) && same(policy.vault,trust.vault) && policy.vaultChain === trust.vaultChain &&
    decision.documentRecordHash === termsHash(b.document) && request.documentId === b.document.id && request.documentHash === b.document.sha256 &&
    b.document.tradeId === request.tradeId && decision.requestHash === termsHash(request) && exec.paymentId === request.paymentId &&
    anchor.evidenceId === b.id && anchor.paymentId === request.paymentId);
  const replay = evaluate(b.contract.body,policy,request,decision.snapshot,signatures.slice(0,4).every(Boolean));
  check("decisionReplay",replay.result === decision.result && canonical(replay.reasons) === canonical(decision.reasons));
  check("payloadSeal",seal.body.payloadHash === payloadHash);
  check("declaredHash",anchor.hash === payloadHash);
  checks.originalPdf = pdf ? (digestPdf(pdf) === b.document.sha256 ? "passed" : "failed") : "not-run";
  checks.registryHash = checks.registryEvent = "not-run";
  let status = anchor.mode === "unconfirmed" ? "UNVERIFIABLE" : "UNANCHORED";
  let registration: { chainId:number; registry:string; tx:string; block:number; url?:string } | undefined;
  if (readers.registry) {
    const registry = readers.registry;
    try {
      const record = await registry.lookup(b.id,request.paymentId);
      if (record) {
        check("registryHash",record.hash === payloadHash);
        check("registryEvent",anchor.mode === "onchain" && same(anchor.registry ?? "", registry.address) &&
          anchor.chainId === registry.chainId && anchor.tx === record.tx && anchor.block === record.block &&
          record.paymentId === request.paymentId && await registry.confirmedEvent(record,b.id));
        status = record.hash !== payloadHash ? "TAMPERED" : "VERIFIED";
        if (status === "VERIFIED" && checks.registryEvent === ("passed" as Check)) {
          registration = {chainId:registry.chainId,registry:registry.address,tx:record.tx,block:record.block,
            url:registry.explorerTx?.startsWith("https://") ? registry.explorerTx + record.tx : undefined};
        }
      } else if (anchor.mode === "onchain") check("registryEvent",false);
    } catch { status = "UNVERIFIABLE"; }
  } else if (anchor.mode === "onchain") status = "UNVERIFIABLE";
  for (const [name, needed, reader] of [
    ["vaultFreeze",exec.freeze === "confirmed",readers.freeze], ["settlementTransfer",exec.settlement === "confirmed",readers.transfer]
  ] as const) {
    checks[name] = needed ? "not-run" : "not-applicable";
    if (needed && reader) { try { check(name,await reader(parsed.data)); } catch { if(status !== "TAMPERED") status = "UNVERIFIABLE"; } }
    if (needed && !reader && status === "VERIFIED") status = "UNVERIFIABLE";
  }
  if (Object.values(checks).includes("failed") && status !== "TAMPERED") status = "INVALID";
  return { status, checks, payloadHash, declaredHash: anchor.hash, decision: decision.result, registration };
}

import { z } from "zod";
import type { Hex } from "viem";

const id = z.string().min(1).max(200);
export const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/);
export const hash = z.string().regex(/^0x[0-9a-fA-F]{64}$/);
const signature = z.custom<Hex>(x => typeof x === "string" && /^0x[0-9a-fA-F]{130}$/.test(x));
export const units = z.string().regex(/^(0|[1-9][0-9]{0,77})$/);
const integer = z.number().int().nonnegative().safe();
const signed = <T extends z.ZodTypeAny>(body: T) => z.object({ body, signer: address, signature }).strict();
const time = z.string().datetime();
const terms = {
  contractId: id, tradeId: id, version: z.literal(1), buyer: id, supplier: id, item: id,
  quantity: integer.positive(), unitUnits: units, payee: address, amountUnits: units, asset: z.literal("USDC"),
  token: address, chainId: integer.positive()
};
export const Contract = z.object(terms).strict();
export const Document = z.object({ id, tradeId: id, filename: id, sha256: hash, registeredAt: time }).strict();
export const Policy = z.object({
  contractHash: hash, agentId: id, agent: address, allowedSupplier: id, payee: address, maxUnits: units,
  mandate: integer.positive(), expiresAt: integer, version: z.literal(1), block: integer, vault: address, vaultChain: integer.positive()
}).strict();
export const Request = z.object({
  id, paymentId: id, documentId: id, documentHash: hash, tradeId: id, contractId: id, contractHash: hash,
  policyHash: hash, agentId: id, supplier: id, payee: address, amountUnits: units, asset: id, token: address,
  chainId: integer.positive(), createdAt: time, contextId: id, source: z.literal("simulation")
}).strict();
const Snapshot = z.object({ observedAt: integer, block: integer, active: z.boolean(), duplicate: z.boolean(),
  available: z.boolean(), allowedPayee: z.boolean(), withinLimits: z.boolean() }).strict();
const Decision = z.object({
  requestHash: hash, policyHash: hash, documentRecordHash: hash, at: time, rules: z.literal("haskey/1"),
  result: z.enum(["APPROVE","REJECT"]), reasons: z.array(id), snapshot: Snapshot
}).strict();
export const Execution = z.object({
  paymentId: id, mode: z.enum(["mock","live"]), hspCalled:z.boolean(), reasons:z.array(id), hspSigned: z.enum(["no","yes","unknown"]),
  hspSubmitted: z.enum(["no","yes","unknown"]), settlement: z.enum(["unsubmitted","unconfirmed","mock","confirmed"]),
  actualUnits: units.nullable(), hspId: id.nullable(), settlementTx: hash.nullable(), mandateStatus: id,
  freeze: z.enum(["not-requested","confirmed","failed","unconfirmed"]), freezeTx: hash.nullable()
}).strict();
export const Payload = z.object({ format: z.literal("HasKey/1"), id, previousHash: hash.nullable(),
  document: Document, contract: signed(Contract), supplierApproval: signed(Contract), policy: signed(Policy),
  request: signed(Request), decision: signed(Decision), execution: Execution
}).strict();
export const Anchor = z.object({ mode: z.enum(["unconfigured","mock","onchain","unconfirmed"]), evidenceId: id, paymentId: id,
  hash, chainId: integer.positive().nullable(), registry: address.nullable(), tx: hash.nullable(), block: integer.nullable() }).strict();
export const Bundle = z.object({ payload: Payload, seal: signed(z.object({ payloadHash: hash }).strict()), anchor: Anchor }).strict();
export type Bundle = z.infer<typeof Bundle>;
export type Payload = z.infer<typeof Payload>;
export type Contract = z.infer<typeof Contract>;
export type Policy = z.infer<typeof Policy>;
export type Request = z.infer<typeof Request>;
export type Document = z.infer<typeof Document>;
export type Snapshot = z.infer<typeof Snapshot>;
export type Execution = z.infer<typeof Execution>;
export type Trust = { buyer: string; supplier: string; authority: string; verifier: string; agents: Record<string,string>; vault: string; vaultChain: number };

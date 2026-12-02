// 두 회사의 Agent. 서로 다른 회사, 서로 다른 키.
//   공급 Agent(공급사): 견적·청구서를 자기 키로 서명해 보내고, HSP 가맹점으로 주문을 만들고, 정산을 확인한다.
//   구매 Agent(구매사): 청구서 서명·수취인을 확인하고, 회사 금고(AgentVault)에서 한 건 금액만 받아 HSP로 지급한다.
// A2A 메시지는 EIP-191 서명으로 보낸 쪽을 증명한다 (가짜 청구서로 수취인을 바꾸는 공격 방지).

import { type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { typedDataFacts, toRaw, sameAddress, type HspGateway } from "@offchase/core";
import type { ViemVault, VaultEvent, VaultReason, VaultTx } from "@offchase/hashkey-vault";
import { keySigner } from "../signer.js";

import type { Request } from "../offchain/records.js";
import { sign, verifySigned, type Signed } from "../offchain/crypto.js";
export { canonical, termsHash, verifySigned, type Signed } from "../offchain/crypto.js";

export interface Quote {
  trade_id: string;
  item: string;
  qty: number;
  unit_price: string;
  amount: string;
  asset: "USDC";
  pay_to: string;
  supplier: string;
}

export interface Invoice {
  payment_id: string;
  trade_id: string;
  contract_id: string;
  contract_hash: Hex;
  amount: string;
  pay_to: string;
  flow_id: string;
  payment_request_id: string;
}

// ---------------- 공급 Agent ----------------

export class SupplierAgent {
  readonly address: string;
  constructor(
    private readonly key: Hex,
    readonly payee: string,
    private readonly hsp: HspGateway,
    readonly company: string,
  ) {
    this.address = privateKeyToAccount(key).address;
  }

  quote(q: Omit<Quote, "pay_to" | "supplier" | "asset">): Promise<Signed<Quote>> {
    return sign(this.key, { ...q, asset: "USDC", pay_to: this.payee, supplier: this.company });
  }

  /** 계약에 서명 (양쪽 서명으로 계약 성립) */
  signContract<T>(c: T): Promise<Signed<T>> {
    return sign(this.key, c);
  }

  /** HSP 가맹점으로 주문을 만들고 청구서에 서명한다 */
  async invoice(i: { payment_id: string; trade_id: string; contract_id: string; contract_hash: Hex; amount: string; memo: string }): Promise<Signed<Invoice>> {
    const order = await this.hsp.createOrder({
      cart_id: i.payment_id,
      pay_to: this.payee,
      amount: i.amount,
      description: `${i.trade_id}:${i.contract_id}:${i.payment_id}:${i.memo}`,
    });
    return sign(this.key, {
      payment_id: i.payment_id,
      trade_id: i.trade_id,
      contract_id: i.contract_id,
      contract_hash: i.contract_hash,
      amount: i.amount,
      pay_to: this.payee,
      flow_id: order.flow_id,
      payment_request_id: order.payment_request_id,
    });
  }

  /** HSP에서 받은 돈을 확인 (A2A 정산 마감) */
  async confirm(inv: Invoice) {
    const q = await this.hsp.queryPayment(inv.flow_id, inv.payment_request_id);
    const paidToUs = !q.pay_to || sameAddress(q.pay_to, this.payee);
    return { ...q, ok: q.status === "FINALIZED" && paidToUs };
  }
}

// ---------------- 구매 Agent ----------------

export type PayOutcome =
  | { kind: "blocked"; stage: "pre-check" | "vault" | "pre-sign"; reasons: string[]; tx?: VaultTx }
  | { kind: "submitted"; fund_tx: VaultTx; hsp_status: string; payment_request_id: string }
  | { kind: "failed"; stage: string; error: string; fund_tx?: VaultTx };

export class BuyerAgent {
  readonly address: string;
  constructor(
    private readonly key: Hex,
    private readonly vault: ViemVault,
    private readonly hsp: HspGateway,
    /** 거래 상대 공급 Agent 주소 (청구서 서명 확인용) */
    readonly supplierAgent: string,
    /**
     * fund: 금고가 HSP 결제 금액을 Agent 키로 보낸다 (금고와 HSP가 같은 체인·토큰)
     * external: HSP는 다른 체인(Sepolia)에서 정산. 금고는 같은 규칙으로 승인·기록만 하고 토큰은 옮기지 않는다
     */
    private readonly settle: { mode: "fund" } | { mode: "external"; chainId: number } = { mode: "fund" },
  ) {
    this.address = privateKeyToAccount(key).address;
  }

  rfq(r: { trade_id: string; item: string; qty: number; target_price: string }) {
    return sign(this.key, { kind: "rfq", ...r });
  }

  signContract<T>(c: T): Promise<Signed<T>> {
    return sign(this.key, c);
  }

  async acceptQuote(q: Signed<Quote>): Promise<{ ok: boolean; reasons: string[] }> {
    const reasons: string[] = [];
    if (!(await verifySigned(q, this.supplierAgent))) reasons.push("QUOTE_NOT_FROM_SUPPLIER");
    if (!(await this.vault.isAllowedPayee(q.body.pay_to))) reasons.push("PAYEE_NOT_ALLOWED");
    return { ok: reasons.length === 0, reasons };
  }

  /**
   * 청구서 한 건 지급.
   *   1. 청구서 서명이 공급 Agent인지, 수취인이 금고 허용 거래처인지
   *   2. 금고 check (체인 상태 기준, tx 없음). 걸리면 아무것도 보내지 않는다
   *   3. fundAgent: 금고가 이 한 건 금액만 Agent 키로 보낸다 (금고가 한도를 다시 강제)
   *   4. HSP prepare → 서명할 typed data의 받는 사람·금액이 청구서와 같은지 → 서명 → 제출
   */
  async pay(inv: Signed<Invoice>, approved: Request, mandateId: number): Promise<PayOutcome> {
    const i = inv.body;
    const pre: string[] = [];
    if (!(await verifySigned(inv, this.supplierAgent))) pre.push("INVOICE_NOT_FROM_SUPPLIER");
    if (i.payment_id !== approved.paymentId || i.trade_id !== approved.tradeId || i.contract_id !== approved.contractId || i.contract_hash !== approved.contractHash ||
        !sameAddress(i.pay_to,approved.payee) || toRaw(i.amount,6) !== approved.amountUnits) pre.push("INVOICE_MISMATCH");
    pre.push(...(await this.vault.check(i.pay_to, i.amount, i.payment_id)));
    if (pre.length) return { kind: "blocked", stage: "pre-check", reasons: pre };

    const me = this.vault.as(this.address);
    const fund =
      this.settle.mode === "external"
        ? await me.authorizeExternal(i.pay_to, i.amount, i.payment_id, this.settle.chainId)
        : await me.fundAgent(i.pay_to, i.amount, i.payment_id);
    const blocked = fund.events.find((e): e is Extract<VaultEvent, { name: "Blocked" }> => e.name === "Blocked");
    if (blocked) return { kind: "blocked", stage: "vault", reasons: blocked.reasons, tx: fund };

    try {
      const prepared = await this.hsp.preparePayment(i.flow_id, this.address);
      const td = prepared.typed_data;
      const facts = typedDataFacts(td);
      const mismatch: string[] = [];
      const schema = td.types.TransferWithAuthorization?.map(f => f.name + ":" + f.type).join(",");
      if (td.primaryType !== "TransferWithAuthorization" || schema !== "from:address,to:address,value:uint256,validAfter:uint256,validBefore:uint256,nonce:bytes32") mismatch.push("HSP_UNBOUND_AUTHORIZATION");
      if (!facts.to || !sameAddress(facts.to,approved.payee)) mismatch.push("HSP_PAYEE_MISMATCH");
      if (!facts.from || !sameAddress(facts.from,this.address)) mismatch.push("HSP_PAYER_MISMATCH");
      if (facts.value !== approved.amountUnits) mismatch.push("HSP_AMOUNT_MISMATCH");
      if (!sameAddress(facts.token,approved.token)) mismatch.push("ASSET_MISMATCH");
      if (facts.chainId !== approved.chainId) mismatch.push("CHAIN_MISMATCH");
      if (prepared.flow_id !== i.flow_id) mismatch.push("HSP_ORDER_MISMATCH");
      if (prepared.payment_request_id !== undefined) {
        if (prepared.payment_request_id !== i.payment_request_id) mismatch.push("HSP_ORDER_MISMATCH");
      } else if (!mismatch.length) {
        // HSP can omit the request ID in prepare_payment. Check the order by its flow before signing.
        const order = await this.hsp.getOrder(i.flow_id);
        if (order.flow_id !== i.flow_id || order.payment_request_id !== i.payment_request_id ||
            !sameAddress(order.pay_to,approved.payee) || !sameAddress(order.token,approved.token) ||
            toRaw(order.amount,6) !== approved.amountUnits || order.chain_id !== approved.chainId) mismatch.push("HSP_ORDER_MISMATCH");
      }
      const [mandate, head] = await Promise.all([this.vault.mandate(),this.vault.head()]);
      if (mandate?.id !== mandateId || mandate.status !== "ACTIVE" || mandate.expires_at <= head.unix ||
          !sameAddress(mandate.agent,this.address)) mismatch.push("PERMISSION_REVOKED");
      if (mismatch.length) return { kind: "blocked", stage: "pre-sign", reasons: mismatch, tx: fund };
      const signature = await keySigner(this.key).signTypedData(prepared.typed_data);
      const sub = await this.hsp.finalizeAndSubmit(prepared, signature);
      return { kind: "submitted", fund_tx: fund, hsp_status: sub.hsp_status, payment_request_id: sub.payment_request_id || i.payment_request_id };
    } catch (e) {
      return { kind: "failed", stage: "hsp", error: e instanceof Error ? e.message : String(e), fund_tx: fund };
    }
  }

  /** HSP 확정 뒤 금고의 열린 지급을 닫는다 (HSP 결제 ID를 체인 증거로) */
  confirm(paymentId: string, hspPaymentId: string, payTx?: string) {
    return this.vault.as(this.address).confirmHsp(paymentId, hspPaymentId, payTx);
  }
}

/** 탈취된 키를 쥔 공격자. 우리 Agent 프로그램을 거치지 않고 금고를 직접 부른다 */
export class Attacker {
  constructor(
    private readonly vault: ViemVault,
    readonly stolenKeyAddress: string,
    readonly wallet: string,
  ) {}

  drain(amount: string, ref: string) {
    return this.vault.as(this.stolenKeyAddress).pay(this.wallet, amount, ref);
  }

  /** 기존 결제를 탈취 키로 재실행. settleChainId가 있으면 외부 체인(HSP) 승인 경로로 */
  replay(payee: string, amount: string, ref: string, settleChainId?: number) {
    const me = this.vault.as(this.stolenKeyAddress);
    return settleChainId ? me.authorizeExternal(payee, amount, ref, settleChainId) : me.fundAgent(payee, amount, ref);
  }
}

export function blockedOf(tx: VaultTx) {
  return tx.events.find((e): e is Extract<VaultEvent, { name: "Blocked" }> => e.name === "Blocked");
}

export type { VaultReason };

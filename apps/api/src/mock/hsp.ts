// HSP 공식 Agentic Payment MCP를 메모리로 흉내 낸다 (가이드 2026-10-30 흐름).
// 서명은 실제 EIP-712 서명을 받아 검증한다. 상태는 query 한 번에 payment-finalized (hold 중이면 payment-processing).

import { verifyTypedData, type Hex } from "viem";
import type { CreateOrderInput, HspGateway, HspOrder, HspPayment, HspPrepared } from "@offchase/core";
import { toRaw } from "@offchase/core";

/** Ethereum Sepolia Circle 테스트 USDC (해커톤 운영진 11/26 안내 체인) */
export const MOCK_USDC = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238";
export const MOCK_CHAIN_ID = 11155111;

interface Flow {
  order: HspOrder;
  cart_id: string;
  prepared?: HspPrepared;
  payment?: HspPayment;
}

export class MemoryHsp implements HspGateway {
  private flows = new Map<string, Flow>();
  private n = 0;
  /** true면 결제가 확정되지 않고 processing에 머문다 (테스트용) */
  hold = false;
  /** 다음 prepare_payment의 typed data를 바꾼다 (공격 시나리오 테스트용) */
  tamper?: (p: HspPrepared) => void;
  /** 확정 시 실제 이동을 흉내 내는 훅 (목 체인에서 토큰을 옮기고 tx 해시를 돌려준다) */
  onFinalize?: (p: { payer: string; pay_to: string; raw: string }) => Promise<string | undefined>;

  constructor(o: { token?: string; chainId?: number; symbol?: string } = {}) {
    this.token = o.token ?? MOCK_USDC;
    this.chainId = o.chainId ?? MOCK_CHAIN_ID;
    this.symbol = o.symbol ?? "USDC";
  }
  private readonly token: string;
  private readonly chainId: number;
  private readonly symbol: string;

  async createOrder(i: CreateOrderInput): Promise<HspOrder> {
    this.n += 1;
    const id = String(this.n).padStart(4, "0");
    const order: HspOrder = {
      flow_id: `flow_mock_${id}`,
      payment_request_id: `prq_mock_${id}`,
      payment_url: `https://mock.hsp.local/pay/flow_mock_${id}`,
      pay_to: i.pay_to,
      amount: i.amount,
      token: this.token,
      chain_id: this.chainId,
      expires_at: Math.floor(Date.now() / 1000) + (i.ttl_seconds ?? 3600),
      description: i.description,
      gas_fee_advanced: true,
    };
    this.flows.set(order.flow_id, { order, cart_id: i.cart_id });
    return structuredClone(order);
  }

  async getOrder(flowId: string): Promise<HspOrder> {
    return structuredClone(this.flow(flowId).order);
  }

  async preparePayment(flowId: string, payer: string): Promise<HspPrepared> {
    const f = this.flow(flowId);
    const raw = toRaw(f.order.amount, 6);
    const p: HspPrepared = {
      flow_id: flowId,
      payment_request_id: f.order.payment_request_id,
      pay_to: f.order.pay_to,
      payer,
      token_total_raw: raw,
      quote_expires_at: new Date(Date.now() + 5 * 60_000).toISOString(),
      typed_data: {
        domain: { name: "USDC", version: "2", chainId: this.chainId, verifyingContract: this.token },
        types: {
          TransferWithAuthorization: [
            { name: "from", type: "address" },
            { name: "to", type: "address" },
            { name: "value", type: "uint256" },
            { name: "validAfter", type: "uint256" },
            { name: "validBefore", type: "uint256" },
            { name: "nonce", type: "bytes32" },
          ],
        },
        primaryType: "TransferWithAuthorization",
        message: {
          from: payer,
          to: f.order.pay_to,
          value: raw,
          validAfter: "0",
          validBefore: String(Math.floor(Date.now() / 1000) + 300),
          nonce: "0x" + flowId.split("").map((c) => c.charCodeAt(0).toString(16)).join("").padEnd(64, "0").slice(0, 64),
        },
      },
      finalize: { payment_payload: { payload: { signature: "" } }, payment_mandate_contents: { flow_id: flowId }, cart_hash: "mock" },
    };
    this.tamper?.(p);
    f.prepared = p;
    return structuredClone(p);
  }

  async finalizeAndSubmit(prepared: HspPrepared, signature: string) {
    const f = this.flow(prepared.flow_id);
    if (!f.prepared) throw new Error("prepare_payment 먼저");
    const td = f.prepared.typed_data;
    const ok = await verifyTypedData({
      address: f.prepared.payer as Hex,
      domain: { ...td.domain, chainId: Number(td.domain.chainId), verifyingContract: td.domain.verifyingContract as Hex },
      types: td.types,
      primaryType: td.primaryType,
      message: td.message,
      signature: signature as Hex,
    } as Parameters<typeof verifyTypedData>[0]);
    if (!ok) throw new Error("서명 검증 실패");
    f.payment = {
      flow_id: f.order.flow_id,
      payment_request_id: f.order.payment_request_id,
      hsp_status: "payment-submitted",
      status: "PENDING",
      payer: f.prepared.payer,
      pay_to: f.order.pay_to,
      attribution_verified: true,
    };
    return { payment_request_id: f.order.payment_request_id, hsp_status: "payment-submitted" };
  }

  async queryPayment(flowId: string): Promise<HspPayment> {
    const f = this.flow(flowId);
    if (!f.payment) throw new Error("결제 없음");
    if (!this.hold && f.payment.status === "PENDING") {
      const moved = await this.onFinalize?.({ payer: f.payment.payer!, pay_to: f.order.pay_to, raw: f.prepared!.token_total_raw });
      f.payment.hsp_status = "payment-finalized";
      f.payment.status = "FINALIZED";
      f.payment.tx_hash = moved ?? "0x" + Buffer.from(flowId).toString("hex").padEnd(64, "0").slice(0, 64);
    } else if (this.hold) {
      f.payment.hsp_status = "payment-processing";
    }
    return structuredClone(f.payment);
  }

  async tokenInfo(address: string) {
    return address.toLowerCase() === this.token.toLowerCase() ? { symbol: this.symbol, decimals: 6 } : undefined;
  }

  reset(): void {
    this.flows.clear();
    this.n = 0;
    this.hold = false;
    delete this.tamper;
  }

  private flow(id: string): Flow {
    const f = this.flows.get(id);
    if (!f) throw new Error(`unknown flow ${id}`);
    return f;
  }
}

// HSP 공식 Agentic Payment MCP 클라이언트 (HspGateway 구현).
// 근거: 운영진 가이드 「HSP Agentic Payment — Setup and Execution Guide」(QA, 2026-10-30).
// ⚠️ 아직 실서버로 한 번도 호출하지 못했다 (IP 허용 필요). 가이드에 모양이 없는 응답 필드는 후보 이름 몇 개를
//    받아 보고(pick), 못 찾으면 추측하지 않고 오류를 낸다. 첫 실호출 뒤 이 파일만 고친다.

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {
  fromRaw,
  toRaw,
  type CreateOrderInput,
  type Eip712TypedData,
  type HspGateway,
  type HspOrder,
  type HspPayment,
  type HspPaymentStatus,
  type HspPrepared,
} from "@offchase/core";

export const X402_METHOD = "https://www.x402.org/";
const TOOLS = ["get_chain_config", "create_order", "get_order", "prepare_payment", "finalize_payment", "submit_payment", "query_payment"];

export class HspError extends Error {
  constructor(
    readonly tool: string,
    readonly code: string | number | undefined,
    message: string,
  ) {
    super(`${tool}: ${message}`);
    this.name = "HspError";
  }
}

export interface McpHspOptions {
  /** 예: https://mcp-qa.hashkeymerchant.com/ (IP 허용 필요) */
  url: string;
  /** 팀 집계용 이름. 생성과 조회에 똑같이 (가이드 6·8절) */
  merchantName: string;
  /** 결제 체인 (get_chain_config 값 중 하나) */
  chainId: number;
  /** 토큰 기호 (기본 USDC). eip3009 토큰만 쓴다 */
  coin?: string;
}

interface TokenCfg {
  symbol: string;
  address: string;
  decimals: number;
  protocol: string;
  network: string;
  chainId: number;
}

const pick = (o: unknown, ...keys: string[]): unknown => {
  if (!o || typeof o !== "object") return undefined;
  for (const k of keys) {
    const v = (o as Record<string, unknown>)[k];
    if (v !== undefined && v !== null) return v;
  }
  return undefined;
};

const STATUS: Record<string, HspPaymentStatus> = {
  "payment-submitted": "PENDING",
  "payment-verified": "PENDING",
  "payment-processing": "PENDING",
  "payment-included": "PENDING",
  "payment-timeout": "PENDING", // 가이드: 복구 가능, 새 주문 만들지 말 것
  "payment-safe": "SAFE", // 확정 아님
  "payment-finalized": "FINALIZED",
  "payment-failed": "FAILED",
};

export class McpHspGateway implements HspGateway {
  private client: Client | undefined;
  private tokens: TokenCfg[] | undefined;

  constructor(private readonly o: McpHspOptions) {
    if (!o.url.startsWith("https://")) throw new Error("HSP 주소는 https만");
  }

  async connect(): Promise<void> {
    const client = new Client({ name: "offchase2", version: "0.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(this.o.url)));
    const { tools } = await client.listTools();
    const names = new Set(tools.map((t) => t.name));
    const missing = TOOLS.filter((t) => !names.has(t));
    if (missing.length) throw new Error(`HSP MCP에 필요한 도구 없음: ${missing.join(", ")}`);
    this.client = client;
  }

  async close(): Promise<void> {
    await this.client?.close();
  }

  /** get_chain_config → 이 체인의 eip3009 토큰들 (주소·소수 자리·프로토콜은 여기 값만 쓴다, 가이드 5절) */
  async chainTokens(): Promise<TokenCfg[]> {
    if (this.tokens) return this.tokens;
    const raw = await this.call("get_chain_config", {});
    // 실제 응답 (2026-12-03 확인): { networks: [{ chain_id, name, ... }], tokens: [{ chain_id, address, symbol, decimals, payment_protocol, ... }] }
    // 예전 추측 모양(networks[].tokens)도 그대로 받는다
    const nets = (Array.isArray(raw) ? raw : pick(raw, "networks", "chains", "data")) as unknown[];
    const netName = new Map<number, string>();
    const rows: Array<{ t: unknown; chainId: number }> = [];
    for (const c of Array.isArray(nets) ? nets : []) {
      const id = Number(pick(c, "chain_id", "chainId"));
      netName.set(id, String(pick(c, "name", "network") ?? ""));
      for (const t of (pick(c, "tokens") as unknown[]) ?? []) rows.push({ t, chainId: id });
    }
    for (const t of (pick(raw, "tokens") as unknown[]) ?? []) rows.push({ t, chainId: Number(pick(t, "chain_id", "chainId")) });
    const out: TokenCfg[] = [];
    for (const { t, chainId } of rows) {
      if (chainId !== this.o.chainId) continue;
      const symbol = pick(t, "symbol", "coin", "name");
      const address = pick(t, "address", "contract_address");
      const decimals = Number(pick(t, "decimals"));
      const protocol = String(pick(t, "payment_protocol") ?? "");
      if (typeof symbol === "string" && typeof address === "string" && Number.isInteger(decimals)) {
        out.push({ symbol, address, decimals, protocol, network: netName.get(chainId) ?? String(pick(t, "network") ?? ""), chainId });
      }
    }
    if (!out.length) throw new HspError("get_chain_config", "BAD_RESPONSE", `체인 ${this.o.chainId}의 토큰을 못 찾음`);
    this.tokens = out;
    return out;
  }

  private async token(): Promise<TokenCfg> {
    const coin = this.o.coin ?? "USDC";
    const t = (await this.chainTokens()).find((x) => x.symbol === coin && x.protocol === "eip3009");
    if (!t) throw new HspError("get_chain_config", "UNSUPPORTED", `${coin}(eip3009) 없음`);
    return t;
  }

  async tokenInfo(address: string) {
    const t = (await this.chainTokens()).find((x) => x.address.toLowerCase() === address.toLowerCase());
    return t ? { symbol: t.symbol, decimals: t.decimals } : undefined;
  }

  async createOrder(i: CreateOrderInput): Promise<HspOrder> {
    const tk = await this.token();
    const expires = new Date(Date.now() + (i.ttl_seconds ?? 3600) * 1000);
    const amount = { currency: "USD", value: i.amount };
    const cart_mandate = {
      contents: {
        id: i.cart_id,
        cart_expiry: expires.toISOString(),
        payment_request: {
          method_data: [
            {
              supported_methods: X402_METHOD,
              data: {
                x402Version: 2,
                network: tk.network,
                chain_id: tk.chainId,
                contract_address: tk.address,
                coin: tk.symbol,
                pay_to: i.pay_to,
                amount_raw: toRaw(i.amount, tk.decimals),
              },
            },
          ],
          details: { id: i.cart_id, display_items: [{ label: i.description, amount }], total: { label: "Total", amount } },
        },
      },
    };
    const r = await this.call("create_order", { merchant_name: this.o.merchantName, pay_to: i.pay_to, cart_mandate });
    const flow_id = pick(r, "flow_id");
    const payment_request_id = pick(r, "payment_request_id");
    if (typeof flow_id !== "string" || typeof payment_request_id !== "string") {
      throw new HspError("create_order", "BAD_RESPONSE", "flow_id·payment_request_id 없음");
    }
    const out: HspOrder = {
      flow_id,
      payment_request_id,
      pay_to: i.pay_to,
      amount: i.amount,
      token: tk.address,
      chain_id: tk.chainId,
      expires_at: Math.floor(expires.getTime() / 1000),
      description: i.description,
    };
    const url = pick(r, "payment_url");
    if (typeof url === "string") out.payment_url = url;
    return out;
  }

  async getOrder(flowId: string): Promise<HspOrder> {
    const r = await this.call("get_order", { flow_id: flowId });
    const o = (pick(r, "order", "data") ?? r) as Record<string, unknown>;
    const tokenAddr = pick(o, "token", "contract_address", "token_address");
    const payTo = pick(o, "pay_to", "to_pay_address");
    const rawAmt = pick(o, "amount_raw", "token_total_raw");
    const usd = pick(o, "amount");
    const tk = typeof tokenAddr === "string" ? await this.tokenInfo(tokenAddr) : undefined;
    const amount =
      typeof rawAmt === "string" && tk ? fromRaw(rawAmt, tk.decimals) : typeof usd === "string" ? usd : (pick(usd, "value") as string | undefined);
    if (typeof payTo !== "string" || typeof tokenAddr !== "string" || typeof amount !== "string") {
      throw new HspError("get_order", "BAD_RESPONSE", "pay_to·token·amount 중 없음");
    }
    const exp = pick(o, "expires_at", "cart_expiry", "expired_at");
    const out: HspOrder = {
      flow_id: flowId,
      payment_request_id: String(pick(o, "payment_request_id") ?? ""),
      pay_to: payTo,
      amount,
      token: tokenAddr,
      chain_id: Number(pick(o, "chain_id", "chainId") ?? this.o.chainId),
      expires_at: typeof exp === "string" ? Math.floor(Date.parse(exp) / 1000) : Number(exp ?? 0),
    };
    const gfa = pick(o, "gas_fee_advanced");
    if (typeof gfa === "boolean") out.gas_fee_advanced = gfa;
    return out;
  }

  async preparePayment(flowId: string, payer: string): Promise<HspPrepared> {
    const r = (await this.call("prepare_payment", { flow_id: flowId, payer, protocol: "eip3009" })) as Record<string, unknown>;
    const td = r.eip712 as Eip712TypedData | undefined;
    if (!td?.domain || !td.types || !td.primaryType || !td.message || typeof r.cart_hash !== "string" || r.token_total_raw === undefined) {
      throw new HspError("prepare_payment", "BAD_RESPONSE", "eip712·cart_hash·token_total_raw 중 없음");
    }
    const out: HspPrepared = {
      flow_id: flowId,
      pay_to: String(r.pay_to ?? ""),
      payer: String(r.payer ?? payer),
      token_total_raw: String(r.token_total_raw),
      typed_data: td,
      finalize: { payment_payload: r.payment_payload, payment_mandate_contents: r.payment_mandate_contents, cart_hash: r.cart_hash },
    };
    if (typeof r.payment_request_id === "string") out.payment_request_id = r.payment_request_id;
    if (typeof r.quote_expires_at === "string") out.quote_expires_at = r.quote_expires_at;
    return out;
  }

  async finalizeAndSubmit(p: HspPrepared, signature: string) {
    // 가이드 7절: 세 값은 받은 그대로, 서명을 payload에 직접 넣지 않는다
    const f = (await this.call("finalize_payment", { signature, ...p.finalize })) as Record<string, unknown>;
    if (f.payment_mandate_json === undefined) throw new HspError("finalize_payment", "BAD_RESPONSE", "payment_mandate_json 없음");
    // payment_mandate_json이 submit_payment의 유일한 입력 (손대지 않음)
    const pmj = typeof f.payment_mandate_json === "string" ? f.payment_mandate_json : JSON.stringify(f.payment_mandate_json);
    const s = await this.call("submit_payment", { payment_mandate_json: pmj });
    return {
      payment_request_id: String(pick(s, "payment_request_id") ?? p.payment_request_id ?? ""),
      hsp_status: String(pick(s, "status") ?? "payment-submitted"),
    };
  }

  async queryPayment(flowId: string, paymentRequestId: string): Promise<HspPayment> {
    const r = await this.call("query_payment", {
      flow_id: flowId,
      payment_request_id: paymentRequestId,
      expected_merchant_name: this.o.merchantName,
    });
    const payment = pick(r, "payment") as Record<string, unknown> | undefined;
    const st = String(pick(r, "status") ?? pick(payment, "status") ?? "");
    const status = STATUS[st];
    // 모르는 상태는 지어내지 않는다 (가이드 8절)
    if (!status) throw new HspError("query_payment", "UNKNOWN_STATUS", `알 수 없는 상태: ${st || "(없음)"}`);
    const out: HspPayment = { flow_id: flowId, payment_request_id: paymentRequestId, hsp_status: st, status };
    const tx = pick(payment, "tx_signature") ?? pick(r, "tx_signature");
    if (typeof tx === "string" && tx) out.tx_hash = tx;
    const av = pick(r, "attribution_verified");
    if (typeof av === "boolean") out.attribution_verified = av;
    const payer = pick(payment, "payer_address");
    if (typeof payer === "string") out.payer = payer;
    const payTo = pick(payment, "to_pay_address");
    if (typeof payTo === "string") out.pay_to = payTo;
    const reason = pick(payment, "status_reason");
    if (typeof reason === "string") out.status_reason = reason;
    return out;
  }

  private async call(tool: string, args: Record<string, unknown>): Promise<unknown> {
    if (!this.client) throw new Error("connect() 먼저");
    const res = await this.client.callTool({ name: tool, arguments: args });
    const text = Array.isArray(res.content)
      ? (res.content as Array<{ type?: string; text?: string }>).filter((c) => c.type === "text").map((c) => c.text ?? "").join("\n")
      : "";
    if (res.isError) throw new HspError(tool, /\b(\d{5})\b/.exec(text)?.[1], text.slice(0, 300));
    if (res.structuredContent) return res.structuredContent;
    try {
      return JSON.parse(text);
    } catch {
      throw new HspError(tool, "BAD_RESPONSE", "JSON이 아닌 응답");
    }
  }
}

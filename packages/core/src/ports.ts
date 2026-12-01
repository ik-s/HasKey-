// HSP 포트 (목 MemoryHsp와 실제 MCP 클라이언트가 같은 모양). 체인 SDK를 import하지 않는다.

// ---- HSP (공식 Agentic Payment MCP, 가이드 2026-10-30 QA 기준) ----
// 흐름: Supplier create_order → Buyer get_order·prepare_payment → (서명 직전 판정) → EIP-712 서명
//       → finalize_payment → submit_payment → Supplier query_payment(payment-finalized) → markSettled.
// HSP에는 멱등 키·metadata 필드가 없다. 그래서 (1) 중복 방지는 로컬 payments 표(멱등 키 → flow_id)로,
// (2) 거래·버전 연결은 cart id·설명 문자열(`trade_id:vN:hash`)로 한다.

export interface HspOrder {
  flow_id: string;
  payment_request_id: string;
  payment_url?: string;
  pay_to: string;
  /** 사람 단위 10진 문자열 (USD = 스테이블코인 1:1 가정) */
  amount: string;
  /** 토큰 컨트랙트 주소 */
  token: string;
  chain_id: number;
  /** unix 초 */
  expires_at: number;
  description?: string;
  /** false면 가스가 서명 금액에 더해짐 → 금액이 합의와 달라져 판정에서 걸린다 */
  gas_fee_advanced?: boolean;
}

export interface Eip712TypedData {
  domain: { name?: string; version?: string; chainId: number | string; verifyingContract: string; salt?: string };
  types: Record<string, Array<{ name: string; type: string }>>;
  primaryType: string;
  message: Record<string, unknown>;
}

/** prepare_payment 결과. finalize 값 세 개는 손대지 않고 돌려준다. */
export interface HspPrepared {
  flow_id: string;
  payment_request_id?: string;
  pay_to: string;
  payer: string;
  /** 서명할 원시 토큰 금액 (최소 단위 정수 문자열). 그대로 쓴다 */
  token_total_raw: string;
  quote_expires_at?: string;
  typed_data: Eip712TypedData;
  finalize: { payment_payload: unknown; payment_mandate_contents: unknown; cart_hash: string };
}

/** HSP 원래 상태 → 우리 상태. safe는 확정 아님 */
export type HspPaymentStatus = "PENDING" | "SAFE" | "FINALIZED" | "FAILED";

export interface HspPayment {
  flow_id: string;
  payment_request_id: string;
  /** HSP 원래 문자열 (payment-included 등) */
  hsp_status: string;
  status: HspPaymentStatus;
  tx_hash?: string;
  attribution_verified?: boolean;
  payer?: string;
  pay_to?: string;
  status_reason?: string;
}

export interface CreateOrderInput {
  /** cart_mandate.contents.id 로 들어감 (= 멱등 키) */
  cart_id: string;
  pay_to: string;
  amount: string;
  description: string;
  ttl_seconds?: number;
}

/** HSP 게이트웨이. 목(MemoryHsp)과 실제 MCP 클라이언트가 같은 모양을 따른다. */
export interface HspGateway {
  createOrder(input: CreateOrderInput): Promise<HspOrder>;
  getOrder(flowId: string): Promise<HspOrder>;
  preparePayment(flowId: string, payer: string): Promise<HspPrepared>;
  /** finalize_payment + submit_payment */
  finalizeAndSubmit(prepared: HspPrepared, signature: string): Promise<{ payment_request_id: string; hsp_status: string }>;
  queryPayment(flowId: string, paymentRequestId: string): Promise<HspPayment>;
  /** 토큰 주소 → { 기호, 소수 자리 } (get_chain_config) */
  tokenInfo(address: string): Promise<{ symbol: string; decimals: number } | undefined>;
}

/** Buyer 서명 키. 서버 환경변수의 개인키로 만든다 (프론트에 지갑 없음). */
export interface TypedDataSigner {
  readonly address: string;
  signTypedData(td: Eip712TypedData): Promise<string>;
}


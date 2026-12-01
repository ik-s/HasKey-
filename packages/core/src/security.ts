// 키 탈취 방어 데모의 화면(API) 모양. 프론트(apps/web)의 securityApi.ts와 같은 필드에
// 체인 증거(tx 링크, 금고 상태)를 더했다. 금액은 USDC 숫자(표시용), 시각은 ISO 문자열.

export type Tone = "neutral" | "blue" | "green" | "red" | "amber";
export type Label = { text: string; tone: Tone };
export type SecurityActivity = { id: string; title: string; description: string; tone: Tone; time: string; tx?: TxLink };
export type A2AMessage = { id: string; role: "buyer" | "supplier" | "system"; text: string; signer?: string; signature?: string };

export type Company = "buyer" | "supplier";
export type SecurityScenario = "reset" | "start" | "detect" | "attempt" | "replace" | "settle";
export const SECURITY_SCENARIOS: SecurityScenario[] = ["reset", "start", "detect", "attempt", "replace", "settle"];
export type SecurityPaymentState = "pending" | "submitted" | "settled" | "blocked" | "failed" | "review";

export interface TxLink {
  hash: string;
  url?: string;
  block?: number;
}

export interface SecurityAgent {
  id: string;
  company: Company;
  name: string;
  duty: string;
  identifier: string;
  version: string;
  status: Label;
  active: boolean;
  limit: number;
  token: string;
  counterparty: string;
  expires: string;
  lastActivity: string;
  history: SecurityActivity[];
  // ---- 체인 ----
  /** 에이전트 서명 키 주소 */
  address: string;
  /** 금고 권한 번호 (구매 Agent만) */
  mandateId?: number;
  /** ACTIVE | FROZEN | REVOKED (구매 Agent만) */
  chainStatus?: "ACTIVE" | "FROZEN" | "REVOKED";
  dailyCap?: number;
  totalCap?: number;
  spent?: number;
  blockedAttempts?: number;
  grantTx?: TxLink;
}

export interface SecurityPayment {
  id: string;
  tradeId: string;
  contractId: string;
  agentId: string;
  agentName: string;
  amount: number;
  moved: number;
  scenarioAmount?: number;
  requestedVersion: string;
  currentVersion: string;
  checkedPermission: string;
  state: SecurityPaymentState;
  reason?: string;
  signed: string;
  submitted: string;
  hsp: string;
  reference?: string;
  evidence: string;
  // ---- 체인 ----
  payee: string;
  payeeLabel: string;
  /** 공격 시도인지 (탈취 키가 직접 보낸 요청) */
  attack?: boolean;
  reasonCodes: string[];
  /** 금고·HSP 관련 tx (차단 기록, 자금 지급, HSP 정산 확인) */
  txs: Array<TxLink & { label: string }>;
  hspTx?: TxLink;
}

export interface SecurityIncident {
  id: string;
  agentId: string;
  type: string;
  status: Label;
  detectedAt: string;
  revokedAt?: string;
  reviewedAt?: string;
  payments: string[];
  timeline: (SecurityActivity & { record: "agent" | "contract" | "payment"; recordId: string })[];
  /** 자동 탐지 근거 (금고가 같은 tx에서 동결) */
  trigger?: { tx: TxLink; reasons: string[]; by: "tripwire" | "guardian" | "admin" };
}

export interface SecurityTrade {
  id: string;
  item: string;
  qty: number;
  price: number;
  amount: number;
  contract?: { id: string; version: string; status: Label; registration: string; registeredAt: string; hash?: string };
  agents: string[];
  activity: SecurityActivity[];
  messages: A2AMessage[];
}

export interface VaultSummary {
  address: string;
  owner: string;
  company: string;
  token: string;
  balance: number;
  chainId: number;
  explorerAddress?: string;
  /** 관리자 키가 서버에 있음 (목). false면 관리자 작업은 MetaMask로 */
  adminOnServer: boolean;
}

export interface SecurityView {
  trade: SecurityTrade;
  agents: SecurityAgent[];
  payments: SecurityPayment[];
  incident?: SecurityIncident;
  demo: { step: number; title: string; next: string; available: SecurityScenario[] };
  mode: "mock" | "live";
  network: string;
  hspMode: "mock" | "mcp";
  vault: VaultSummary;
}

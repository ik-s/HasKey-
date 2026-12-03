// 화면(API) 모양. 프론트 apps/web/src/securityApi.ts(test aba2740)와 같은 필드에
// 체인 증거(tx 링크, 금고 상태)를 선택 필드로 더했다. 금액은 USDC 숫자(표시용), 시각은 ISO 문자열.

export type Tone = "neutral" | "blue" | "green" | "red" | "amber";
export type Label = { text: string; tone: Tone };
export interface TxLink {
  hash: string;
  url?: string;
  block?: number;
}
export type SecurityActivity = { id: string; title: string; description: string; tone: Tone; time: string; actor?: string; tx?: TxLink };

export type Company = "buyer" | "supplier";
export const COMPANIES: Record<Company, string> = { buyer: "커피의 신", supplier: "원두종결" };
export type SecurityScenario = "reset" | "start" | "detect" | "attempt" | "replace" | "settle" | "retry";
export const SECURITY_SCENARIOS: SecurityScenario[] = ["reset", "start", "detect", "attempt", "replace", "settle", "retry"];
export type SecurityPaymentState = "pending" | "checking" | "submitted" | "settled" | "blocked" | "failed" | "review";
export type IntegrationMethod = "API" | "SDK";
export type AgentConnection = { name: string; identifier: string; method: IntegrationMethod; counterparty: string; limit: number; token: string; expires: string };
export type ViewScope = "workspace" | "operator";

export interface SecurityAgent {
  id: string;
  company: Company;
  name: string;
  duty: string;
  identifier: string;
  method: IntegrationMethod;
  connected: boolean;
  integrationStatus?: "registered" | "simulated" | "verified" | "disconnected";
  version: string;
  status: Label;
  active: boolean;
  limit: number;
  token: string;
  counterparty: string;
  expires: string;
  lastActivity: string;
  history: SecurityActivity[];
  revokeState?: "pending" | "failed";
  // ---- 체인 (선택) ----
  /** Agent 서명 키 주소 */
  address?: string;
  /** 금고 권한 번호 */
  mandateId?: number;
  chainStatus?: "ACTIVE" | "FROZEN" | "REVOKED";
  dailyCap?: number;
  totalCap?: number;
  spent?: number;
  blockedAttempts?: number;
}

export interface SecurityPayment {
  id: string;
  tradeId: string;
  contractId: string;
  agentId: string;
  agentName: string;
  amount: number;
  /** 확인 전이면 null. 확인된 0과 구분 */
  moved: number | null;
  scenarioAmount?: number;
  hspOrderCreated?: boolean;
  requestedVersion: string;
  currentVersion: string;
  checkedPermission: string;
  checkedAt?: string;
  counterparty: string;
  contractCheck?: string;
  state: SecurityPaymentState;
  reason?: string;
  signed: string;
  submitted: string;
  hsp: string;
  reference?: string;
  evidence: string;
  incidentId?: string;
  history: SecurityActivity[];
  // ---- 체인 (선택) ----
  /** 탈취 키가 직접 보낸 요청 */
  attack?: boolean;
  payee?: string;
  reasonCodes?: string[];
  txs?: Array<TxLink & { label: string }>;
  hspTx?: TxLink;
}

export interface SecurityIncident {
  id: string;
  agentId: string;
  type: string;
  reporter: string;
  status: Label;
  detectedAt: string;
  revokedAt?: string;
  reviewedAt?: string;
  recoveryPaymentId?: string;
  payments: string[];
  timeline: (SecurityActivity & { record: "agent" | "contract" | "payment"; recordId: string })[];
  /** 자동 탐지 근거: 금고가 같은 tx에서 동결 */
  trigger?: { tx: TxLink; reasons: string[]; by: "tripwire" | "report" };
  /** 대응 제안 (차단 사유에 따라 규칙으로 만든다). action이 있으면 화면에서 바로 실행 */
  recommendations?: IncidentRecommendation[];
}

export interface IncidentRecommendation {
  id: string;
  title: string;
  description: string;
  /** rotate: POST /api/agents/:id/rotate · revoke: POST /api/agents/:id/revoke · replace: run("replace") · review: review(incidentId) */
  action?: "rotate" | "revoke" | "replace" | "review";
  /** 이미 처리됨 */
  done: boolean;
  /** 이 제안을 만든 차단 사유 코드 */
  basedOn?: string[];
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
}

export interface VaultSummary {
  address: string;
  owner: string;
  company: string;
  token: string;
  balance: number;
  chainId: number;
  explorerAddress?: string;
  /** 관리자 키가 서버에 있음 (mock). false면 관리자 작업은 MetaMask로 */
  adminOnServer: boolean;
}

export interface BuyerSession {
  address: string;
}

export interface OnboardingPolicy {
  maxPerPayment: string;
  dailyCap: string;
  totalCap: string;
  expiresAt: number;
}

export interface BuyerOnboarding {
  vault: { address: string; token: string; balance: string; owner: string; chainId: number };
  agent: { name: string; address: string; connected: boolean };
  payee: { name: string; address: string };
  policy?: OnboardingPolicy;
  defaults: OnboardingPolicy;
  complete: boolean;
}

export type VaultFreezeStatus = "checking" | "confirmed" | "unconfirmed" | "failed";

export interface DocumentCaseView {
  paymentId: string;
  contract: { contractId: string; payee: string; amountUnits: string; asset: string; token: string; chainId: number; quantity?: number; unitUnits?: string };
  policy: { agentId: string; maxUnits: string; mandate: number; block: number };
  documents: { id: string; filename: string; sha256: string; registeredAt: string; excerpt: string; quarantined: boolean }[];
  request?: { id: string; payee: string; amountUnits: string; asset: string; token: string; chainId: number; documentId: string; source: "simulation" };
  decision?: { result: "APPROVE" | "REJECT"; reasons: string[] };
  freezeStatus?: VaultFreezeStatus;
  execution?: { hspCalled: boolean; reasons: string[]; freeze: string; freezeTx: string | null; hspSigned: string; hspSubmitted: string; settlement: string; actualUnits: string | null; mode: string };
  evidenceIds: string[];
}

export interface SecurityView {
  documents?: Record<string,DocumentCaseView>;
  company: Company;
  trade: SecurityTrade;
  agents: SecurityAgent[];
  payments: SecurityPayment[];
  incident?: SecurityIncident;
  demo: { step: number; title: string; next: string; available: SecurityScenario[]; failRevocation: boolean; duplicateRejected: boolean };
  // ---- 체인 (선택) ----
  mode?: "mock" | "live";
  network?: string;
  hspMode?: "mock" | "mcp";
  vault?: VaultSummary;
}

// 키 탈취 방어 데모 엔진. 화면 흐름은 프론트 목(apps/web/src/securityMock.ts)과 같은 단계(0~9)를 따르고,
// 각 단계가 실제 금고(AgentVault) 트랜잭션·HSP 결제로 일어난다.
//
//   start    관리자가 금고에 공급사를 허용 거래처로 넣고 외부 구매 Agent 키에 권한 G1 → 외부 계약 v1(양쪽 Agent 서명)
//            → 공급 Agent가 HSP 주문과 서명된 청구서 PAY-001
//   detect   공격자가 훔친 G1 키로 금고를 직접 호출해 자기 지갑으로 보내려 함 → 0원 이동, 같은 tx에서 자동 동결, 사고 생성
//   report   (대신) 보안 담당자가 탈취 정황을 수동 신고
//   revoke   관리자가 G1 폐기 (mock: 서버 관리자 키, live: MetaMask). 폐기 반영 실패도 재현 가능
//   attempt  탈취 키로 PAY-001 재실행 → 금고가 거부, HSP 미호출, 실제 지급 0
//   review   지급 여부 확인 완료
//   replace  새 구매 Agent 키에 G2 → 같은 계약으로 PAY-002
//   settle   G2 Agent: 금고 확인·승인 → HSP 서명·제출 → 공급 Agent가 확정 확인 → 금고에 HSP 결제 ID 기록
//   retry    같은 PAY-002 재요청 → 금고 check에서 이미 처리된 결제(DUPLICATE_REF) → 추가 지급 없음
//
// 권한·잔액·증거는 저장하지 않고 화면을 만들 때마다 금고에서 읽는다.

import { EventEmitter } from "node:events";
import type { Hex } from "viem";
import {
  COMPANIES,
  type AgentConnection,
  type Company,
  type IncidentRecommendation,
  type HspGateway,
  type Label,
  type SecurityActivity,
  type SecurityAgent,
  type SecurityIncident,
  type SecurityPayment,
  type SecurityScenario,
  type SecurityView,
  type Tone,
  type TxLink,
  type ViewScope,
} from "@offchase/core";
import { VAULT_REASON_LABELS, type MandateView, type ViemVault, type VaultReason, type VaultTx } from "@offchase/hashkey-vault";
import { Attacker, BuyerAgent, blockedOf, SupplierAgent, termsHash, type Invoice, type Signed } from "./agents.js";

export class FlowError extends Error {
  readonly status = 409;
  constructor(
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export interface TradeConfig {
  item: string;
  qty: number;
  unitPrice: string;
  /** 권한 한도 (USDC) */
  maxPerPayment: string;
  dailyCap: string;
  totalCap: string;
  ttlSeconds: number;
  /** 공격자가 빼내려는 금액 */
  attackAmount: string;
}

export const DEFAULT_TRADE: TradeConfig = {
  item: "콜롬비아 수프리모",
  qty: 100,
  unitPrice: "10",
  maxPerPayment: "1000",
  dailyCap: "2000",
  totalCap: "5000",
  ttlSeconds: 30 * 86400,
  attackAmount: "5000",
};

export interface TradeEngineDeps {
  vault: ViemVault;
  hsp: HspGateway;
  /** 구매 Agent 키 G1 (탈취되는 키), G2 (교체용) */
  buyerKeys: [Hex, Hex];
  supplierKey: Hex;
  /** 공급사 수취 주소 */
  supplierPayee: string;
  /** 공격자 지갑 */
  attackerWallet: string;
  info: { mode: "mock" | "live"; network: string; hspMode: "mock" | "mcp"; chainId: number; explorerAddress?: string };
  trade?: Partial<TradeConfig>;
  /** HSP 정산 방식. external이면 금고(HashKey Chain)는 승인·기록만, 돈은 HSP 체인(Sepolia)에서 */
  settle?: { mode: "fund" } | { mode: "external"; chainId: number; label: string; explorerTx?: string };
  /** mock: 체인을 처음부터 다시 (금고 새로 배포) */
  resetChain?: () => Promise<{ vault: ViemVault; hsp: HspGateway }>;
  stepDelayMs?: number;
  now?: () => Date;
  /** 체인 결제 참조 앞부분. 체인 기록은 지울 수 없어 live에서는 실행마다 다르게 */
  idPrefix?: string;
}

const TRADE_ID = "TRD-2026-001";
const CONTRACT_ID = "CTR-001-V1";
const AGENT_IDS = ["AGT-BEANLAB-01", "AGT-BEANLAB-02"] as const;
const AGENT_NAMES = ["커피의 신 구매 Agent", "커피의 신 신규 구매 Agent"] as const;
const INCIDENT_ID = "INC-2026-001";
const GUARD = "HasKey? Payment Guard";
const ADMIN = "커피의 신 관리자";
const REPORTER = "커피의 신 보안 담당자";
const VAULT = "HashKey Chain 금고";

interface PaymentRec {
  id: string;
  agentIndex: 0 | 1;
  attack: boolean;
  amount: string;
  payee: string;
  invoice?: Signed<Invoice>;
  state: SecurityPayment["state"];
  reasonCodes: string[];
  checkedPermission: string;
  checkedAt?: string;
  contractCheck?: string;
  signed: string;
  submitted: string;
  hsp: string;
  hspPaymentId?: string;
  reference?: string;
  hspTx?: string;
  /** 확인된 실제 지급액. 확인 전 undefined */
  moved?: string;
  evidence: string;
  txs: Array<TxLink & { label: string }>;
  history: SecurityActivity[];
  createdAt: string;
}

interface AgentRec {
  index: 0 | 1;
  address: string;
  mandateId?: number;
  connectedAt: string;
  grantTx?: TxLink;
  revokedAt?: string;
  revokeTx?: TxLink;
}

interface State {
  phase: number;
  company: Company;
  times: Record<number, string>;
  contract?: { hash: Hex; at: string };
  agents: AgentRec[];
  custom: Array<AgentConnection & { at: string; revokedAt?: string }>;
  payments: PaymentRec[];
  /** 사고 타임라인·활동 (화면 시간순 정렬) */
  log: Array<SecurityActivity & { record: "agent" | "contract" | "payment"; recordId: string; incident: boolean }>;
  incident?: { detectedAt: string; reporter: string; reviewedAt?: string; trigger?: { tx: TxLink; reasons: string[]; by: "tripwire" | "report" }; payments: string[] };
  failRevocation: boolean;
  revocation?: { id: string; status: "pending" | "failed"; at: string };
  rejectedAt?: string;
  busy?: boolean;
}

const STEPS: Array<[string, string, SecurityScenario[]]> = [
  ["시작 대기", "외부 Agent 연동 및 정상 거래 시작을 누르세요.", ["start"]],
  ["외부 Agent 연동", "외부 계약과 PAY-001이 이어서 표시됩니다.", []],
  ["외부 계약 · 결제 요청 수신", "키 탈취 정황 발생을 누르면 탈취된 G1 키로 금고를 직접 호출합니다.", ["detect"]],
  ["키 탈취 탐지 · 자동 동결", "보안 사고 상세의 대응 제안에서 G1 폐기 또는 키 교체(G1 폐기 + G2 발급)를 실행하세요 (MetaMask).", []],
  ["긴급 권한 폐기 반영", "기존 결제 요청 실행 시도를 누르세요.", ["attempt"]],
  ["서명 전 결제 차단", "사고 상세에서 PAY-001의 지급 여부 확인을 완료하세요.", []],
  ["사고 경위 및 지급 여부 확인", "신규 Agent 연결을 누르세요.", ["replace"]],
  ["신규 외부 Agent 연결", "PAY-002의 정상 결제를 진행하세요.", ["settle"]],
  ["정상 결제 지급 중", "HSP 정산 결과를 확인하는 중입니다.", []],
  ["HSP 정상 결제 및 정산 확인", "공급기업 화면에서 정산 증빙을 확인할 수 있습니다.", ["retry"]],
];

const fresh = (): State => ({ phase: 0, company: "buyer", times: {}, agents: [], custom: [], payments: [], log: [], failRevocation: false });

export class TradeEngine {
  readonly events = new EventEmitter();
  private s: State = fresh();
  private vault: ViemVault;
  private hsp: HspGateway;
  private readonly t: TradeConfig;
  private readonly now: () => Date;
  private queue: Promise<unknown> = Promise.resolve();
  private run_ = 0;

  constructor(private readonly d: TradeEngineDeps) {
    this.vault = d.vault;
    this.hsp = d.hsp;
    this.t = { ...DEFAULT_TRADE, ...d.trade };
    this.now = d.now ?? (() => new Date());
    this.events.setMaxListeners(100);
  }

  // ---------------- 공개 API (프론트 SecurityApi와 1:1) ----------------

  run(s: SecurityScenario): Promise<void> {
    if (s === "reset") return this.serial(() => this.reset());
    return this.serial(async () => {
      const allowed = STEPS[this.s.phase]![2];
      if (this.s.busy || !allowed.includes(s)) throw new FlowError("DEMO_ORDER", "현재 단계에서는 실행할 수 없습니다.");
      if (s === "start") await this.start();
      if (s === "detect") await this.detect();
      if (s === "attempt") await this.attempt();
      if (s === "replace") await this.replace();
      if (s === "settle") await this.settle();
      if (s === "retry") await this.retry();
    });
  }

  setWorkspace(company: Company): Promise<void> {
    return this.serial(async () => {
      this.s.company = company;
      this.changed();
    });
  }

  setRevocationFailure(enabled: boolean): Promise<void> {
    return this.serial(async () => {
      this.s.failRevocation = enabled;
      this.changed();
    });
  }

  /** 외부 Agent 연동 정보 등록 (권한 부여는 관리자가 따로) */
  connect(input: AgentConnection): Promise<void> {
    return this.serial(async () => {
      if (this.s.company !== "buyer") throw new FlowError("FORBIDDEN", "기업 관리자 권한이 필요합니다.");
      const ids = [...AGENT_IDS, ...this.s.custom.map((x) => x.identifier)];
      if (ids.includes(input.identifier as never)) throw new FlowError("DUPLICATE", "이미 사용 중인 Agent 식별자입니다.");
      const expiry = Date.parse(input.expires);
      const ok =
        typeof input.name === "string" && input.name.trim() &&
        typeof input.identifier === "string" && input.identifier.trim() &&
        typeof input.counterparty === "string" && input.counterparty.trim() &&
        Number.isFinite(input.limit) && input.limit > 0 &&
        Number.isFinite(expiry) && expiry > this.now().getTime() &&
        (input.method === "API" || input.method === "SDK") && input.token === "USDC";
      if (!ok) throw new FlowError("BAD_INPUT", "Agent 식별자, 권한 조건과 앞으로의 유효기간을 확인하세요.");
      this.s.custom.push({ name: input.name, identifier: input.identifier, method: input.method, counterparty: input.counterparty, limit: input.limit, token: "USDC", expires: input.expires, at: this.iso() });
      this.changed();
    });
  }

  /** 보안 담당자의 수동 신고 (자동 탐지 대신) */
  report(agentId: string): Promise<void> {
    return this.serial(async () => {
      if (this.s.company !== "buyer" || agentId !== AGENT_IDS[0] || this.s.phase !== 2 || this.s.busy) {
        throw new FlowError("NO_INCIDENT", "현재 신고할 수 있는 데모 사고가 없습니다.");
      }
      const at = this.iso();
      this.s.incident = { detectedAt: at, reporter: REPORTER, trigger: undefined, payments: ["PAY-001"] };
      this.payment("PAY-001")!.history.push(this.act("hold", "관련 사고로 보류", "G1 키 탈취 정황 신고 · 사고 INC-2026-001", GUARD, "amber"));
      this.log("report", "Agent 인증 키 탈취 정황 신고", "보안 담당자 신고 · G1 결제 권한 확인 필요", REPORTER, "agent", AGENT_IDS[0], "amber", true);
      this.advance(this.agentRec(0)?.revokedAt ? 4 : 3);
    });
  }

  /**
   * 관리자 권한 폐기. 서버에 관리자 키가 있으면(mock) 여기서 보내고,
   * 없으면(MetaMask) 브라우저가 보낸 뒤 txHash와 함께 이걸 불러 체인 상태를 확인한다.
   */
  revoke(agentId: string, txHash?: string): Promise<void> {
    return this.serial(async () => {
      if (this.s.company !== "buyer") throw new FlowError("FORBIDDEN", "자사 Agent의 유효한 결제 권한만 폐기할 수 있습니다.");
      const custom = this.s.custom.find((x) => x.identifier === agentId && !x.revokedAt);
      const idx = AGENT_IDS.indexOf(agentId as (typeof AGENT_IDS)[number]);
      const a = idx >= 0 ? this.s.agents[idx] : undefined;
      if (!custom && (!a || a.revokedAt)) throw new FlowError("NOT_ACTIVE", "자사 Agent의 유효한 결제 권한만 폐기할 수 있습니다.");
      if (this.s.busy) throw new FlowError("BUSY", "다른 처리 완료 후 다시 시도하세요.");
      const at = this.iso();
      const ver = custom ? "M" : `G${idx + 1}`;

      // 폐기 반영 실패 재현: 체인에 아무것도 보내지 않고 실패로 남긴다 (한 번만)
      if (this.s.failRevocation) {
        this.s.failRevocation = false;
        this.s.revocation = { id: agentId, status: "failed", at };
        this.log("revoke-request", "긴급 권한 폐기 요청", `${ver} 결제 권한`, ADMIN, "agent", agentId, "amber", idx === 0);
        this.log("revoke-failed", "권한 폐기 상태 반영 실패", `${ver}에 변경 사항이 반영되지 않았습니다. 다시 시도하세요.`, VAULT, "agent", agentId, "red", idx === 0);
        this.changed();
        return;
      }
      delete this.s.revocation;

      if (custom) {
        // 연동 정보만 있는 Agent는 금고 권한이 없으므로 서버 기록만
        custom.revokedAt = at;
        this.changed();
        return;
      }
      const rec = a!;
      let tx: TxLink | undefined = txHash ? this.link(txHash) : undefined;
      const m = rec.mandateId ? await this.vault.mandate(rec.mandateId) : undefined;
      if (m?.status !== "REVOKED") {
        const info = await this.vault.info();
        if (rec.mandateId !== info.current_mandate) throw new FlowError("NOT_CURRENT", "현재 금고 권한이 아닙니다.");
        if (!this.vault.hasKey(info.owner)) {
          throw new FlowError("WALLET_REQUIRED", "관리자 지갑(MetaMask)으로 금고의 revoke()를 보내세요.", { vault: this.vault.address, owner: info.owner, function: "revoke", args: [] });
        }
        tx = this.txl(await this.vault.as(info.owner).revoke());
      }
      rec.revokedAt = this.iso();
      if (tx) rec.revokeTx = tx;
      this.log("revoke-request", "긴급 권한 폐기 요청", `${ver} 결제 권한`, ADMIN, "agent", agentId, "amber", idx === 0, undefined, at);
      this.log("revoke", "온체인 폐기 상태 반영", `${ver} 폐기 · 금고가 이 키의 모든 요청을 거부 · 외부 계약 v1 유효`, VAULT, "agent", agentId, "red", idx === 0, tx);
      if (idx === 0 && this.s.phase === 3) this.advance(4);
      else this.changed();
    });
  }

  /**
   * 키 교체: 관리자 승인 한 번으로 G1 폐기 + G2 발급. 금고 grant()가 새 키에 권한을 주면서 이전 권한을 같은 tx에서 폐기한다.
   * mock은 서버 관리자 키로 보내고, live는 MetaMask로 grant를 보낸 뒤 txHash와 함께 다시 부른다.
   */
  rotate(agentId: string, txHash?: string): Promise<void> {
    return this.serial(async () => {
      if (this.s.company !== "buyer" || agentId !== AGENT_IDS[0]) throw new FlowError("FORBIDDEN", "자사 구매 Agent G1만 교체할 수 있습니다.");
      const g1 = this.s.agents[0];
      if (!g1 || g1.revokedAt || this.s.agents[1]) throw new FlowError("NOT_ACTIVE", "교체할 수 있는 G1 권한이 없습니다.");
      if (this.s.busy) throw new FlowError("BUSY", "다른 처리 완료 후 다시 시도하세요.");
      const at = this.iso();
      const g2 = await this.ensureGrant(1); // 관리자 키가 없으면 WALLET_REQUIRED (grant 인자 포함)
      const tx = g2.grantTx ?? (txHash ? this.link(txHash) : undefined);
      const m1 = g1.mandateId ? await this.vault.mandate(g1.mandateId) : undefined;
      if (m1?.status !== "REVOKED") throw new FlowError("UNEXPECTED", "G2 발급 후에도 G1이 폐기되지 않았습니다. 금고 상태를 확인하세요.");
      g1.revokedAt = this.iso();
      if (tx) {
        g1.revokeTx = tx;
        g2.grantTx = tx;
      }
      delete this.s.revocation;
      this.log("rotate-request", "키 교체 요청 (G1 폐기 + G2 발급)", "관리자 승인 한 번", ADMIN, "agent", agentId, "amber", true, undefined, at);
      this.log("revoke", "온체인 폐기 상태 반영", "G1 폐기 · 금고가 이 키의 모든 요청을 거부 · 외부 계약 v1 유효", VAULT, "agent", agentId, "red", true, tx);
      this.log("connection-2", "신규 외부 Agent 연결", `새 키 ${short(g2.address)}`, "커피의 신 개발자", "agent", AGENT_IDS[1], "blue", false);
      this.log("grant-2", "결제 권한 G2 등록", `G1 폐기와 같은 트랜잭션 · 허용 상대방 ${COMPANIES.supplier}`, ADMIN, "agent", AGENT_IDS[1], "blue", false, tx);
      if (this.s.phase === 3) this.advance(4);
      else this.changed();
    });
  }

  review(incidentId: string): Promise<void> {
    return this.serial(async () => {
      if (this.s.company !== "buyer" || incidentId !== INCIDENT_ID || this.s.phase !== 5 || this.s.busy) {
        throw new FlowError("NO_INCIDENT", "현재 확인할 수 있는 사고가 없습니다.");
      }
      const inc = this.s.incident!;
      const moved = inc.payments.map((id) => Number(this.payment(id)?.moved ?? 0)).reduce((a, b) => a + b, 0);
      inc.reviewedAt = this.iso();
      this.log("movement", "조사 대상 지급 여부 확인", `탈취 키 관련 요청 ${inc.payments.length}건 · 확인된 실제 지급 ${moved} USDC (금고 이벤트 기준)`, REPORTER, "payment", "PAY-001", "green", true);
      this.advance(6);
    });
  }

  /** 진행 중 HSP 결제 확인 (live에서 주기적으로) */
  poll(): Promise<void> {
    return this.serial(async () => {
      for (const p of this.s.payments.filter((x) => x.state === "submitted")) await this.confirm(p);
    });
  }

  idle() {
    return this.queue;
  }

  evidence() {
    return this.vault.events();
  }

  // ---------------- 시나리오 ----------------

  private async reset() {
    if (this.d.resetChain) {
      const r = await this.d.resetChain();
      this.vault = r.vault;
      this.hsp = r.hsp;
    }
    this.run_ += 1;
    this.s = fresh();
    this.changed();
  }

  private async start() {
    const t = this.t;
    const amount = mul(t.unitPrice, t.qty);
    await this.ensurePayee();
    const a0 = await this.ensureGrant(0);
    this.log("connection", "외부 Agent 연동 완료", "API로 외부 Agent와 금고 결제 경로 연결", "커피의 신 개발자", "agent", AGENT_IDS[0], "blue", true);
    this.log("grant", "결제 권한 G1 등록", `허용 상대방 ${COMPANIES.supplier} · 건당 ${t.maxPerPayment} / 일 ${t.dailyCap} / 총 ${t.totalCap} USDC`, ADMIN, "agent", AGENT_IDS[0], "blue", true, a0.grantTx);
    this.advance(1);
    this.s.busy = true;
    try {
      await this.pause();
      // 외부에서 체결된 계약 v1 (양쪽 Agent 서명으로 해시 고정)
      const supplier = this.supplier();
      const buyer = this.buyer(0);
      const terms = { contract_id: CONTRACT_ID, trade_id: TRADE_ID, buyer: COMPANIES.buyer, supplier: COMPANIES.supplier, item: t.item, qty: t.qty, unit_price: t.unitPrice, amount, asset: "USDC", pay_to: this.d.supplierPayee };
      const [bs, ss] = await Promise.all([buyer.signContract(terms), supplier.signContract(terms)]);
      void bs;
      void ss;
      this.s.contract = { hash: termsHash(terms), at: this.iso() };
      await this.newInvoice("PAY-001", 0, amount);
      this.log("request", "결제 요청 수신", `PAY-001 · 외부에서 체결된 계약 v1 · ${amount} USDC · 공급 Agent 서명 청구서`, GUARD, "payment", "PAY-001", "blue", true);
      this.advance(2);
    } finally {
      this.s.busy = false;
    }
  }

  /** 탈취된 G1 키로 금고 직접 호출 → 금고가 0원 처리하고 같은 tx에서 동결 → 사고 */
  private async detect() {
    const t = this.t;
    const a = this.agentRec(0)!;
    const rec = this.addPayment({ id: "ATK-001", agentIndex: 0, attack: true, amount: t.attackAmount, payee: this.d.attackerWallet });
    rec.history.push(this.act("attack", "탈취된 키로 금고 직접 호출", `공격자가 G1 키로 ${t.attackAmount} USDC를 자기 지갑 ${short(this.d.attackerWallet)}으로 보내려 함 · Agent 프로그램 우회`, "공격자", "amber"));
    this.s.busy = true;
    this.changed();
    try {
      const tx = await new Attacker(this.vault, a.address, this.d.attackerWallet).drain(t.attackAmount, this.ref("ATK-001"));
      const b = blockedOf(tx);
      const link = this.txl(tx);
      rec.txs.push({ ...link, label: "금고 차단 기록" });
      rec.signed = "공격자가 탈취 키로 직접 서명";
      rec.submitted = "금고에 직접 제출 → 거부";
      rec.hsp = "미호출";
      rec.checkedAt = this.iso();
      if (!b) {
        rec.state = "failed";
        rec.evidence = "예상과 다름: 금고가 막지 못했습니다. 금고 이벤트를 확인하세요.";
        this.changed();
        return;
      }
      rec.state = "blocked";
      rec.moved = "0";
      rec.reasonCodes = b.reasons;
      rec.checkedPermission = `G1 · ${b.frozen ? "이 요청으로 자동 동결" : "이미 비활성"}`;
      rec.evidence = `금고 Blocked 이벤트 · ${labels(b.reasons)} · 실제 지급 0 USDC`;
      rec.history.push(this.act("blocked", "금고가 0원 처리 · 권한 자동 동결", labels(b.reasons), VAULT, "red", link));
      this.s.incident = { detectedAt: this.iso(), reporter: `${VAULT} (자동 탐지)`, trigger: { tx: link, reasons: b.reasons, by: "tripwire" }, payments: ["ATK-001", "PAY-001"] };
      this.payment("PAY-001")!.history.push(this.act("hold", "관련 사고로 보류", "G1 키 탈취 탐지 · 사고 INC-2026-001", GUARD, "amber"));
      this.log("detect", "Agent 키 탈취 자동 탐지 · 권한 동결", `탈취 키가 허용되지 않은 지갑으로 ${t.attackAmount} USDC 요청 · 금고가 같은 tx에서 0원 처리하고 G1 동결`, VAULT, "payment", "ATK-001", "red", true, link);
      this.advance(this.agentRec(0)?.revokedAt ? 4 : 3);
    } finally {
      this.s.busy = false;
    }
  }

  /** 탈취 키로 기존 PAY-001 재실행 → 금고 거부 */
  private async attempt() {
    const a = this.agentRec(0)!;
    const p = this.payment("PAY-001")!;
    p.state = "checking";
    this.s.busy = true;
    this.log("check", "기존 결제 요청 최신 권한 검사", "PAY-001을 G1 키로 다시 실행하는 요청 · 금고에서 G1 조회", GUARD, "payment", "PAY-001", "blue", true);
    try {
      await this.pause();
      const ext = this.ext();
      let tx: VaultTx | undefined;
      let reasons: string[];
      try {
        tx = await new Attacker(this.vault, a.address, this.d.attackerWallet).replay(p.payee, p.amount, this.ref("PAY-001"), ext?.chainId);
        const b = blockedOf(tx);
        if (!b) {
          p.txs.push({ ...this.txl(tx), label: "금고 기록" });
          p.state = "failed";
          p.evidence = "예상과 다름: 금고가 막지 못했습니다.";
          this.changed();
          return;
        }
        reasons = b.reasons;
      } catch (e) {
        // 키를 교체해 G1이 더는 현재 권한의 키가 아니면 금고가 호출 자체를 거부한다 (상태 변화·이벤트 없음)
        if ((e as { errorName?: string }).errorName !== "NotAgent") throw e;
        reasons = ["NOT_CURRENT_AGENT"];
      }
      const link = tx ? this.txl(tx) : undefined;
      if (link) p.txs.push({ ...link, label: "금고 차단 기록" });
      p.checkedAt = this.iso();
      p.checkedPermission = "G1 · 폐기됨";
      p.contractCheck = "계약 v1 유효 · 권한 검사에서 중단";
      p.state = "blocked";
      p.moved = "0";
      p.reasonCodes = reasons;
      p.signed = "HSP 서명 없음";
      p.submitted = "HSP 미제출";
      p.hsp = "미호출";
      p.evidence = link
        ? `금고 Blocked 이벤트 · ${labels(reasons)} · HSP 서명·제출 없음 · 실제 지급 0 USDC`
        : `금고가 G1 키의 호출 자체를 거부 (revert NotAgent, 체인 상태 변화 없음) · HSP 서명·제출 없음 · 실제 지급 0 USDC`;
      p.history.push(this.act("blocked", "권한 검사 · 결제 차단", `G1 폐기 확인 · ${labels(reasons)} · HSP 미제출`, VAULT, "red", link));
      this.log("blocked", "신규 결제 서명 차단", "G1 폐기 · 금고 거부 · HSP 미제출 · 실제 지급 0 USDC", VAULT, "payment", "PAY-001", "red", true, link);
      this.advance(5);
    } finally {
      this.s.busy = false;
    }
  }

  private async replace() {
    if (!this.s.agents[1]) {
      // 키 교체(rotate)로 G2를 이미 받았으면 건너뛴다
      const a1 = await this.ensureGrant(1);
      this.log("connection-2", "신규 외부 Agent 연결", `별도 외부 Agent 키 ${short(a1.address)} 연동`, "커피의 신 개발자", "agent", AGENT_IDS[1], "blue", false);
      this.log("grant-2", "결제 권한 G2 등록", `이전 G1 키는 금고에서 영구 거부 · 허용 상대방 ${COMPANIES.supplier}`, ADMIN, "agent", AGENT_IDS[1], "blue", false, a1.grantTx);
    }
    const amount = this.payment("PAY-001")!.amount;
    await this.newInvoice("PAY-002", 1, amount);
    this.advance(7);
  }

  private async settle() {
    const p = this.payment("PAY-002")!;
    p.state = "checking";
    this.s.busy = true;
    this.changed();
    try {
      await this.pause();
      const out = await this.buyer(1).pay(p.invoice!);
      p.checkedAt = this.iso();
      if (out.kind === "blocked") {
        p.state = "blocked";
        p.moved = "0";
        p.reasonCodes = out.reasons;
        if (out.tx) p.txs.push({ ...this.txl(out.tx), label: "금고 기록" });
        p.history.push(this.act("blocked", "결제 차단", labels(out.reasons), GUARD, "red"));
        this.changed();
        return;
      }
      if (out.kind === "failed") {
        p.state = "failed";
        p.reasonCodes = [out.error];
        if (out.fund_tx) p.txs.push({ ...this.txl(out.fund_tx), label: "금고 승인" });
        p.history.push(this.act("failed", "HSP 결제 실패", out.error, "HSP", "amber"));
        this.changed();
        return;
      }
      const ext = this.ext();
      const fund = this.txl(out.fund_tx);
      p.txs.push({ ...fund, label: ext ? `금고 결제 승인 (${ext.label}에서 HSP 정산)` : "금고 → Agent 한 건 지급" });
      p.state = "submitted";
      p.checkedPermission = "G2 · 유효";
      p.contractCheck = "계약 v1 · 상대방, 토큰 및 금액 일치 · 청구서 서명 확인";
      p.signed = "HSP 결제 서명 (G2 Agent 키)";
      p.submitted = "HSP 제출";
      p.hsp = out.hsp_status;
      p.hspPaymentId = out.payment_request_id;
      p.history.push(
        this.act("pass", "최신 권한과 계약 조건 검사 통과", "G2 유효 · 계약 v1 · 금고 check 통과", GUARD, "blue"),
        this.act("approve", "금고 결제 승인·기록", ext ? `${p.amount} USDC 한 건 승인 · ${ext.label}에서 정산` : `${p.amount} USDC를 Agent 키로 한 건만 지급`, VAULT, "blue", fund),
        this.act("submit", "HSP 결제 서명·제출", `PAY-002 · ${p.amount} USDC → ${COMPANIES.supplier}`, `HSP${this.d.info.hspMode === "mock" ? " (Mock)" : ""}`, "blue"),
      );
      this.advance(8);
      await this.confirm(p);
    } finally {
      this.s.busy = false;
    }
  }

  /** 공급 Agent가 HSP 확정을 확인 → 구매 Agent가 금고에 HSP 결제 ID 기록 */
  private async confirm(p: PaymentRec) {
    await this.pause();
    const q = await this.supplier().confirm(p.invoice!.body);
    p.hsp = q.hsp_status;
    if (q.status === "FAILED") {
      p.state = "failed";
      p.reasonCodes = [q.status_reason ?? q.hsp_status];
      this.changed();
      return;
    }
    if (!q.ok) {
      this.changed();
      return;
    }
    if (q.tx_hash) p.hspTx = q.tx_hash;
    const c = this.txl(await this.buyer(p.agentIndex).confirm(p.invoice!.body.payment_id, p.hspPaymentId ?? p.invoice!.body.payment_request_id, q.tx_hash));
    p.txs.push({ ...c, label: "HSP 정산 기록" });
    p.state = "settled";
    p.reference = p.hspPaymentId ?? p.invoice!.body.payment_request_id;
    const mockHsp = this.d.info.hspMode === "mock";
    // HSP 목이면 실제로 옮겨진 돈은 없다. 확인된 실제 지급 0, 시나리오 정산액은 따로
    p.moved = mockHsp ? "0" : p.amount;
    p.evidence = mockHsp
      ? `금고 승인·HSP 결제 ID 기록(체인) · HSP 정산은 Mock · 실제 지급 0 USDC`
      : `금고 승인 · HSP ${q.hsp_status} · ${p.amount} USDC 수취 확인 · 금고에 HSP 결제 ID 기록`;
    p.history.push(this.act("settle", "공급 Agent 정산 확인", `HSP ${q.hsp_status} · ${p.amount} USDC 수취 확인 · 금고에 HSP 결제 ID 기록`, COMPANIES.supplier, "green", c));
    this.advance(9);
  }

  /** 같은 PAY-002 재요청 → 정상 Agent는 금고 check에서 멈춤 (이미 처리된 결제) */
  private async retry() {
    const p = this.payment("PAY-002")!;
    const out = await this.buyer(1).pay(p.invoice!);
    if (out.kind !== "blocked") throw new FlowError("UNEXPECTED", "중복 결제가 거절되지 않았습니다.");
    this.s.rejectedAt = this.iso();
    p.history.push(this.act("duplicate", "중복 결제 요청 거절", `${labels(out.reasons)} · 기존 정산 결과 반환 · 추가 지급 없음`, GUARD, "amber"));
    this.changed();
  }

  // ---------------- 보조 ----------------

  private buyer(i: 0 | 1) {
    const ext = this.ext();
    return new BuyerAgent(this.d.buyerKeys[i], this.vault, this.hsp, this.supplier().address, ext ? { mode: "external", chainId: ext.chainId } : { mode: "fund" });
  }

  private supplier() {
    return new SupplierAgent(this.d.supplierKey, this.d.supplierPayee, this.hsp, COMPANIES.supplier);
  }

  private ext() {
    return this.d.settle?.mode === "external" ? this.d.settle : undefined;
  }

  private async ensurePayee() {
    if (await this.vault.isAllowedPayee(this.d.supplierPayee)) return;
    const info = await this.vault.info();
    if (!this.vault.hasKey(info.owner)) {
      throw new FlowError("WALLET_REQUIRED", "관리자 지갑(MetaMask)으로 공급사를 허용 거래처로 등록하세요.", {
        vault: this.vault.address, owner: info.owner, function: "setPayee", args: [this.d.supplierPayee, true, COMPANIES.supplier],
      });
    }
    await this.vault.as(info.owner).setPayee(this.d.supplierPayee, true, COMPANIES.supplier);
  }

  /** 구매 Agent i에 권한을 준다. 관리자 키가 없으면 MetaMask로 이미 줬는지 확인한다 */
  private async ensureGrant(i: 0 | 1): Promise<AgentRec> {
    const address = this.buyer(i).address;
    const info = await this.vault.info();
    const cur = await this.vault.mandate();
    const { unix } = await this.vault.head();
    const rec: AgentRec = { index: i, address, connectedAt: this.iso() };
    if (cur && cur.status === "ACTIVE" && sameAddr(cur.agent, address) && cur.expires_at > unix) {
      rec.mandateId = cur.id; // MetaMask로 이미 부여됨
    } else {
      if (!this.vault.hasKey(info.owner)) {
        throw new FlowError("WALLET_REQUIRED", `관리자 지갑(MetaMask)으로 구매 Agent ${short(address)}에 권한을 부여하세요.`, {
          vault: this.vault.address, owner: info.owner, function: "grant",
          args: [address, this.raw(this.t.maxPerPayment), this.raw(this.t.dailyCap), this.raw(this.t.totalCap), String(unix + this.t.ttlSeconds)],
        });
      }
      const r = await this.vault.as(info.owner).grant({ agent: address, max_per_payment: this.t.maxPerPayment, daily_cap: this.t.dailyCap, total_cap: this.t.totalCap, expires_at: unix + this.t.ttlSeconds });
      const g = r.events.find((e) => e.name === "MandateGranted");
      rec.mandateId = g && "mandate_id" in g ? g.mandate_id : (await this.vault.info()).current_mandate;
      rec.grantTx = this.txl(r);
    }
    this.s.agents[i] = rec;
    return rec;
  }

  private async newInvoice(id: string, agentIndex: 0 | 1, amount: string) {
    const inv = await this.supplier().invoice({ payment_id: this.ref(id), trade_id: TRADE_ID, contract_id: CONTRACT_ID, contract_hash: this.s.contract!.hash, amount, memo: this.t.item });
    const rec = this.addPayment({ id, agentIndex, attack: false, amount, payee: inv.body.pay_to });
    rec.invoice = inv;
    rec.history.push(this.act(`${id}-receive`, "결제 요청 수신", `외부 Agent · G${agentIndex + 1} · 계약 v1 참조 · 공급 Agent 서명 청구서 · HSP 주문 ${inv.body.flow_id}`, GUARD, "blue"));
    return rec;
  }

  private addPayment(p: Pick<PaymentRec, "id" | "agentIndex" | "attack" | "amount" | "payee">): PaymentRec {
    const rec: PaymentRec = {
      ...p, state: "pending", reasonCodes: [], checkedPermission: "검사 전", signed: "미발급", submitted: "미제출", hsp: "미호출",
      evidence: "지급 결과 확인 전", txs: [], history: [], createdAt: this.iso(),
    };
    this.s.payments.push(rec);
    return rec;
  }

  private payment(id: string) {
    return this.s.payments.find((x) => x.id === id);
  }

  private agentRec(i: 0 | 1) {
    return this.s.agents[i];
  }

  private act(id: string, title: string, description: string, actor: string, tone: Tone, tx?: TxLink): SecurityActivity {
    return { id, title, description, tone, time: this.iso(), actor, ...(tx ? { tx } : {}) };
  }

  private log(id: string, title: string, description: string, actor: string, record: "agent" | "contract" | "payment", recordId: string, tone: Tone, incident: boolean, tx?: TxLink, time?: string) {
    this.s.log.push({ id, title, description, tone, time: time ?? this.iso(), actor, record, recordId, incident, ...(tx ? { tx } : {}) });
  }

  private advance(phase: number) {
    this.s.phase = phase;
    this.s.times[phase] = this.iso();
    this.changed();
  }

  // ---------------- 화면 ----------------

  async view(scope: ViewScope = "workspace"): Promise<SecurityView> {
    const s = this.s;
    const t = this.t;
    const [info, head] = await Promise.all([this.vault.info(), this.vault.head()]);
    const mandates = new Map<number, MandateView>();
    for (const a of s.agents) if (a?.mandateId) mandates.set(a.mandateId, (await this.vault.mandate(a.mandateId))!);
    const buyerView = s.company === "buyer";

    const [title, next, available] = STEPS[s.phase]!;
    const demo =
      scope === "operator"
        ? { step: Math.min(8, s.phase), title, next, available: s.busy ? [] : available, failRevocation: s.failRevocation, duplicateRejected: !!s.rejectedAt }
        : { step: 0, title: "", next: "", available: [], failRevocation: false, duplicateRejected: false };

    // Agent
    const agents: SecurityAgent[] = [];
    if (buyerView) {
      for (const a of s.agents) {
        if (!a) continue;
        const id = AGENT_IDS[a.index];
        const ver = `G${a.index + 1}`;
        const m = a.mandateId ? mandates.get(a.mandateId) : undefined;
        const st = m?.status;
        const expired = m ? m.expires_at <= head.unix : false;
        const history = s.log.filter((x) => x.recordId === id && x.record === "agent").map(strip);
        if (a.index === 0 && s.incident?.trigger) history.push({ id: "freeze", title: "탈취 키 자동 동결", description: labels(s.incident.trigger.reasons), tone: "amber", time: s.incident.detectedAt, actor: VAULT, tx: s.incident.trigger.tx });
        history.sort((x, y) => x.time.localeCompare(y.time));
        const status: Label =
          st === "REVOKED" || a.revokedAt ? { text: "폐기됨", tone: "red" } : st === "FROZEN" ? { text: "동결 · 탈취 의심", tone: "amber" } : expired ? { text: "만료", tone: "neutral" } : { text: "유효", tone: "green" };
        const ag: SecurityAgent = {
          id, company: "buyer", name: AGENT_NAMES[a.index], duty: "외부 결제 요청", identifier: id, method: "API", connected: true, version: ver,
          status, active: !a.revokedAt && st !== "REVOKED", limit: Number(t.maxPerPayment), token: "USDC", counterparty: COMPANIES.supplier,
          expires: m ? new Date(m.expires_at * 1000).toISOString() : "", lastActivity: history.at(-1)?.time ?? a.connectedAt, history, address: a.address,
        };
        if (s.revocation?.id === id) ag.revokeState = s.revocation.status;
        if (m) Object.assign(ag, { mandateId: m.id, chainStatus: m.status, dailyCap: Number(m.daily_cap), totalCap: Number(m.total_cap), spent: Number(m.spent), blockedAttempts: m.blocked });
        agents.push(ag);
      }
      s.custom.forEach((c, i) => {
        const history: SecurityActivity[] = [
          { id: `${c.identifier}-connection`, title: "외부 Agent 연동 완료", description: `${c.method} · 금고 권한 미부여 (관리자 부여 필요)`, tone: "blue", time: c.at, actor: "커피의 신 개발자" },
        ];
        if (c.revokedAt) history.push({ id: `${c.identifier}-revoke`, title: `권한 M${i + 1} 폐기`, description: "연동 해제", tone: "red", time: c.revokedAt, actor: ADMIN });
        const ag: SecurityAgent = {
          ...c, id: c.identifier, company: "buyer", duty: "외부 결제 요청", version: `M${i + 1}`, connected: true, active: !c.revokedAt,
          status: c.revokedAt ? { text: "폐기됨", tone: "red" } : { text: "유효", tone: "green" }, lastActivity: history.at(-1)!.time, history,
        };
        if (s.revocation?.id === c.identifier) ag.revokeState = s.revocation.status;
        agents.push(ag);
      });
    }

    // 결제
    const ext = this.ext();
    const payments: SecurityPayment[] = s.payments
      .filter((p) => buyerView || !p.attack)
      .map((p) => {
        const ver = `G${p.agentIndex + 1}`;
        const a = s.agents[p.agentIndex];
        const m = a?.mandateId ? mandates.get(a.mandateId) : undefined;
        const revoked = a?.revokedAt || m?.status === "REVOKED";
        const row: SecurityPayment = {
          id: p.id, tradeId: TRADE_ID, contractId: CONTRACT_ID, agentId: AGENT_IDS[p.agentIndex],
          agentName: p.attack ? "탈취된 G1 키 (공격자)" : AGENT_NAMES[p.agentIndex],
          amount: Number(p.amount), moved: p.moved === undefined ? null : Number(p.moved),
          requestedVersion: ver, currentVersion: `${ver} · ${revoked ? "폐기됨" : m?.status === "FROZEN" ? "동결" : "유효"}`,
          checkedPermission: p.checkedPermission,
          counterparty: p.attack ? "공격자 지갑" : buyerView ? COMPANIES.supplier : COMPANIES.buyer,
          state: p.state, signed: p.signed, submitted: p.submitted, hsp: p.hsp, evidence: p.evidence,
          history: buyerView ? p.history : [],
          payee: p.payee, txs: p.txs,
        };
        if (buyerView && p.checkedAt) row.checkedAt = p.checkedAt;
        if (buyerView && p.contractCheck) row.contractCheck = p.contractCheck;
        if (p.reasonCodes.length) {
          row.reasonCodes = p.reasonCodes;
          row.reason = labels(p.reasonCodes);
        }
        if (p.attack) row.attack = true;
        if (p.reference) row.reference = p.reference;
        if (p.state === "settled") row.scenarioAmount = Number(p.amount);
        if (p.hspTx) row.hspTx = ext?.explorerTx ? { hash: p.hspTx, url: ext.explorerTx + p.hspTx } : { hash: p.hspTx };
        if (buyerView && s.incident?.payments.includes(p.id)) row.incidentId = INCIDENT_ID;
        if (!buyerView && p.state === "blocked") row.evidence = "관련 결제의 HSP 제출 및 대금 수취 없음";
        if (s.rejectedAt && p.id === "PAY-002" && !buyerView) row.history = [];
        return row;
      });

    // 사고
    let incident: SecurityIncident | undefined;
    if (buyerView && s.incident && s.phase >= 3) {
      const inc = s.incident;
      const a0 = s.agents[0];
      const known = new Set(payments.map((p) => p.id));
      incident = {
        id: INCIDENT_ID, agentId: AGENT_IDS[0],
        type: inc.trigger ? "Agent 키 탈취 · 금고 자동 탐지" : "Agent 인증 키 탈취 의심",
        reporter: inc.reporter,
        status: inc.reviewedAt ? { text: "검토 완료", tone: "green" } : s.phase >= 5 ? { text: "지급 여부 확인 필요", tone: "amber" } : s.phase >= 4 ? { text: "권한 폐기 반영 완료", tone: "amber" } : { text: "대응 필요", tone: "red" },
        detectedAt: inc.detectedAt,
        payments: inc.payments.filter((id) => known.has(id)),
        timeline: s.log.filter((x) => x.incident).map(({ incident: _i, ...x }) => x).sort((x, y) => x.time.localeCompare(y.time)),
      };
      if (inc.trigger) incident.trigger = inc.trigger;
      incident.recommendations = this.recommend();
      if (a0?.revokedAt) incident.revokedAt = a0.revokedAt;
      if (inc.reviewedAt) incident.reviewedAt = inc.reviewedAt;
    }

    // 활동 (최신순)
    const activity: SecurityActivity[] = buyerView
      ? [
          ...s.log.map(strip),
          ...s.payments.flatMap((p) => p.history.filter((e) => e.id === "settle" || e.id === "duplicate")),
        ].sort((x, y) => y.time.localeCompare(x.time))
      : [];

    const view: SecurityView = {
      company: s.company,
      agents,
      payments,
      demo,
      trade: {
        id: TRADE_ID, item: t.item, qty: t.qty, price: Number(t.unitPrice), amount: Number(mul(t.unitPrice, t.qty)),
        agents: agents.map((a) => a.id), activity,
      },
      mode: this.d.info.mode,
      network: this.d.info.network,
      hspMode: this.d.info.hspMode,
      vault: {
        address: this.vault.address, owner: info.owner, company: info.company, token: info.token, balance: Number(info.balance),
        chainId: this.d.info.chainId, adminOnServer: this.vault.hasKey(info.owner),
        ...(this.d.info.explorerAddress ? { explorerAddress: this.d.info.explorerAddress + this.vault.address } : {}),
      },
    };
    if (s.contract && s.phase >= 2) {
      view.trade.contract = { id: CONTRACT_ID, version: "v1", status: { text: "유효", tone: "green" }, registration: `외부 계약 · 양쪽 Agent 서명 · ${short(s.contract.hash)}`, registeredAt: s.contract.at, hash: s.contract.hash };
    }
    if (incident) view.incident = incident;
    return view;
  }

  /** 사고 대응 제안. 차단 사유(금고 Blocked 이벤트)에 따라 규칙으로 만든다 */
  private recommend(): IncidentRecommendation[] {
    const s = this.s;
    const inc = s.incident!;
    const reasons = inc.trigger?.reasons ?? [];
    const g1Revoked = !!s.agents[0]?.revokedAt;
    const g2 = !!s.agents[1];
    const atk = this.payment("ATK-001");
    const out: IncidentRecommendation[] = [
      {
        id: "rotate", action: "rotate", done: g1Revoked && g2,
        title: "G1 폐기 + 새 키 G2 발급",
        description: "관리자 승인 한 번으로 끝난다. 금고의 grant가 새 키에 권한을 주면서 G1을 같은 트랜잭션에서 폐기한다.",
      },
      {
        id: "revoke", action: "revoke", done: g1Revoked,
        title: "G1만 먼저 폐기",
        description: "새 키 준비 전에 탈취 키부터 영구히 막는다. 동결은 관리자가 풀 수 있지만 폐기는 되돌릴 수 없다.",
      },
      {
        id: "hold", action: "replace", done: !!this.payment("PAY-002"),
        title: "PAY-001 보류 유지, 새 키로 재발행",
        description: "G1 서명으로는 지급되지 않는다. 계약 v1은 그대로 두고 공급 Agent가 새 키 앞으로 PAY-002를 다시 발행한다.",
      },
      {
        id: "review", action: "review", done: !!inc.reviewedAt,
        title: "실제 지급 여부 확인",
        description: "금고 이벤트 기준으로 탈취 키 요청의 실제 이동액이 0인지 확인하고 사고를 닫는다.",
      },
    ];
    if (reasons.includes("PAYEE_NOT_ALLOWED")) {
      out.push({
        id: "payees", done: false, basedOn: ["PAYEE_NOT_ALLOWED"],
        title: "허용 거래처 목록 점검",
        description: `공격 대상 지갑 ${short(atk?.payee ?? "")}은 허용 목록에 없었다. 목록이 바뀌지 않았는지 금고의 PayeeSet 기록과 대조한다.`,
      });
    }
    const over = reasons.filter((r) => r.startsWith("OVER_"));
    if (over.length) {
      out.push({
        id: "limits", done: false, basedOn: over,
        title: "한도 재검토",
        description: `요청 ${atk?.amount ?? "?"} USDC가 권한 한도(건당 ${this.t.maxPerPayment} / 일 ${this.t.dailyCap} / 총 ${this.t.totalCap})를 넘었다. 새 키의 한도를 더 낮게 잡을지 정한다.`,
      });
    }
    if (!inc.trigger) {
      out.push({ id: "freeze", done: false, title: "자동 탐지 근거 없음", description: "수동 신고 사고다. 금고에 탈취 키의 차단 기록이 있는지 확인한다." });
    }
    return out;
  }

  // ---------------- 내부 ----------------

  private serial<T>(f: () => Promise<T>): Promise<T> {
    const next = this.queue.then(f, f);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private changed() {
    this.events.emit("change");
  }

  private txl(r: VaultTx): TxLink {
    const l: TxLink = { hash: r.tx_hash, block: r.block };
    if (r.explorer_url) l.url = r.explorer_url;
    return l;
  }

  private link(hash: string): TxLink {
    const base = this.vault.o.explorerTx;
    return base ? { hash, url: base + hash } : { hash };
  }

  private raw(a: string) {
    return String(BigInt(Math.round(Number(a) * 10 ** this.vault.dec)));
  }

  /** 체인 결제 참조. 지울 수 없으므로 실행마다 다르게 */
  private ref(id: string) {
    return `${this.d.idPrefix ?? ""}R${this.run_}-${id}`;
  }

  private iso() {
    return this.now().toISOString();
  }

  private pause() {
    const ms = this.d.stepDelayMs ?? 0;
    return ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve();
  }
}

function strip<T extends { record?: unknown; recordId?: unknown; incident?: unknown }>(x: T): SecurityActivity {
  const { record: _r, recordId: _id, incident: _i, ...rest } = x;
  return rest as unknown as SecurityActivity;
}

const EXTRA_LABELS: Record<string, string> = { NOT_CURRENT_AGENT: "교체된 키 (현재 권한의 키가 아님)" };

function labels(codes: string[]) {
  return codes.map((c) => VAULT_REASON_LABELS[c as VaultReason] ?? EXTRA_LABELS[c] ?? c).join(", ");
}

function mul(price: string, qty: number) {
  const [i = "0", f = ""] = price.split(".");
  const v = BigInt(i + f) * BigInt(qty);
  if (!f.length) return v.toString();
  const s = v.toString().padStart(f.length + 1, "0");
  return `${s.slice(0, -f.length)}.${s.slice(-f.length)}`.replace(/\.?0+$/, "");
}

function short(h: string) {
  return h.length > 14 ? `${h.slice(0, 6)}…${h.slice(-4)}` : h;
}

function sameAddr(a: string, b: string) {
  return a.toLowerCase() === b.toLowerCase();
}

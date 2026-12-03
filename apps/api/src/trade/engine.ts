import { EventEmitter } from "node:events";
import { privateKeyToAccount } from "viem/accounts";
import type { Hex } from "viem";
import { fromRaw, toRaw } from "@offchase/core";
import { EvidenceStore } from "../offchain/store.js";
import { PaymentCase, baseUnits } from "../offchain/workflow.js";
import { Contract, Policy, type Bundle, type Trust } from "../offchain/records.js";
import { sign } from "../offchain/crypto.js";
import { analyze, DocumentError, samplePdf } from "../offchain/documents.js";
import { chainReaders } from "../offchain/readers.js";
import { verifyBundle, type RegistryAdapter } from "../offchain/verifier.js";
import {
  COMPANIES,
  type AgentConnection,
  type BuyerOnboarding,
  type Company,
  type IncidentRecommendation,
  type HspGateway,
  type Label,
  type OnboardingPolicy,
  type SecurityActivity,
  type SecurityAgent,
  type SecurityIncident,
  type SecurityPayment,
  type SecurityScenario,
  type SecurityView,
  type Tone,
  type TxLink,
  type VaultFreezeStatus,
  type ViewScope,
} from "@offchase/core";
import { VAULT_REASON_LABELS, type MandateView, type ViemVault, type VaultReason, type VaultTx } from "@offchase/hashkey-vault";
import { BuyerAgent, SupplierAgent, termsHash, type Invoice, type Signed } from "./agents.js";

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

function usdcUnits(value: string) {
  if (/^\d{1,33}(\.\d{1,6})?$/.test(value)) {
    const amount = BigInt(baseUnits(value));
    if (amount > 0n && amount < 2n ** 128n) return amount;
  }
  throw new FlowError("BAD_AMOUNT", "0보다 큰 USDC 금액을 소수점 6자리까지 입력하세요.");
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
  item: "콜롬비아 수프리모 생두",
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
  policyKey: Hex;
  writerKey: Hex;
  settlementToken: string;
  evidenceDir?: string;
  settlementRpc?: string;
  vaultRpc?: string;
  registry?: RegistryAdapter;
  /** 공급사 수취 주소 */
  supplierPayee: string;
  /** 공격자 지갑 */
  attackerWallet: string;
  info: { mode: "mock" | "live"; network: string; hspMode: "mock" | "mcp"; chainId: number; explorerAddress?: string };
  trade?: Partial<TradeConfig>;
  /** HSP 정산 방식. external이면 금고(HashKey Chain)는 승인·기록만, 돈은 HSP 체인(Sepolia)에서 */
  settle?: { mode: "fund" } | { mode: "external"; chainId: number; label: string; explorerTx?: string };
  /** mock: 체인을 처음부터 다시 (금고 새로 배포) */
  resetChain?: () => Promise<{ vault: ViemVault; hsp: HspGateway; registry?: RegistryAdapter }>;
  mockDeposit?: (amount: bigint) => Promise<void>;
  presetMockWorkspace?: boolean;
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
  guard?: PaymentCase;
  freezeStatus?: VaultFreezeStatus;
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
  contract?: { hash: Hex; at: string; buyer: Signed<Contract>; supplier: Signed<Contract> };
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
  onboardingAgent?: boolean;
  onboardingPolicy?: OnboardingPolicy;
}

const STEPS: Array<[string,string,SecurityScenario[]]> = [
  ["시작 대기","Agent 등록 및 계약을 체결하세요.",["start"]],
  ["계약 체결 중","양측 Agent의 서명을 확인하는 중입니다.",[]],
  ["청구서 분석","문서를 등록하고 Agent 결제 제안을 검증하세요.",["detect"]],
  ["결제 정책 위반","판단 증거를 검토하고 문서와 실행 컨텍스트를 격리하세요.",[]],
  ["권한 변경","사고 기록을 검토하세요.",[]],
  ["사고 검토","문서 격리 및 관리자 확인이 필요합니다.",[]],
  ["거래 재개 준비","정상 PDF를 준비한 뒤 새 Agent에 권한을 부여하세요.",["replace"]],
  ["정상 거래 검증","검증을 통과한 제안을 기존 HSP 경로로 지급하세요.",["settle"]],
  ["HSP 처리 중","정산 증빙을 확인하고 있습니다.",[]],
  ["지급 결과 확인","실제 자산 이동은 별도의 정산 증빙을 확인하세요.",["retry"]],
];

const fresh = (): State => ({ phase: 0, company: "buyer", times: {}, agents: [], custom: [], payments: [], log: [], failRevocation: false });

export class TradeEngine {
  readonly events = new EventEmitter();
  private s: State = fresh();
  private vault: ViemVault;
  private registry?: RegistryAdapter;
  private hsp: HspGateway;
  private readonly t: TradeConfig;
  private readonly now: () => Date;
  private queue: Promise<unknown> = Promise.resolve();
  private run_ = 0;

  readonly store: EvidenceStore;
  private recovery?: { bytes: Buffer; name: string };
  constructor(private readonly d: TradeEngineDeps) {
    this.store = new EvidenceStore(d.evidenceDir);
    this.vault = d.vault;
    this.registry = d.registry;
    this.hsp = d.hsp;
    this.t = { ...DEFAULT_TRADE, ...d.trade };
    this.now = d.now ?? (() => new Date());
    this.events.setMaxListeners(100);
  }

  // ---------------- 공개 API (프론트 SecurityApi와 1:1) ----------------

  async vaultOwner() {
    return (await this.vault.info()).owner;
  }

  get mode() {
    return this.d.info.mode;
  }

  async restoreBuyerAgent() {
    const mandate = await this.vault.mandate();
    if (!mandate) return;
    const matches = (index: 0 | 1) => sameAddr(this.buyer(index).address, mandate.agent);
    const index = matches(0) ? 0 : matches(1) ? 1 : undefined;
    if (index !== undefined) {
      this.s.agents[index] = { index, address: mandate.agent, mandateId: mandate.id, connectedAt: "" };
    }
  }

  async prepareMockWorkspace() {
    if (this.mode !== "mock" || !this.d.presetMockWorkspace) return;
    await this.ensurePayee();
    await this.ensureGrant(0);
    this.s.onboardingAgent = true;
  }

  async onboarding(): Promise<BuyerOnboarding> {
    const vault = this.vault;
    const { onboardingAgent, onboardingPolicy } = this.s;
    const [info, mandate, head] = await Promise.all([vault.info(), vault.mandate(), vault.head()]);
    const existing = (this.mode === "live" || this.d.presetMockWorkspace) && mandate &&
      this.d.buyerKeys.some(key => sameAddr(privateKeyToAccount(key).address, mandate.agent));
    const policy = onboardingPolicy ?? (existing ? {
      maxPerPayment: mandate.max_per_payment, dailyCap: mandate.daily_cap, totalCap: mandate.total_cap, expiresAt: mandate.expires_at,
    } : undefined);
    return {
      vault: { address: vault.address, token: info.token, balance: info.balance, owner: info.owner, chainId: this.d.info.chainId },
      agent: { name: AGENT_NAMES[0], address: this.buyer(0).address, connected: !!(onboardingAgent || policy) },
      payee: { name: COMPANIES.supplier, address: this.d.supplierPayee },
      ...(policy ? { policy } : {}),
      defaults: { maxPerPayment: this.t.maxPerPayment, dailyCap: this.t.dailyCap, totalCap: this.t.totalCap, expiresAt: head.unix + this.t.ttlSeconds },
      complete: !!policy,
    };
  }

  depositMock(amount: string) {
    return this.serial(async () => {
      if (!this.d.mockDeposit) throw new FlowError("MOCK_ONLY", "MetaMask에서 Vault로 USDC를 입금하세요.");
      await this.d.mockDeposit(usdcUnits(amount));
      this.changed();
    });
  }

  connectOnboardingAgent() {
    return this.serial(async () => {
      if (this.s.onboardingAgent) return;
      if (Number((await this.vault.info()).balance) <= 0) throw new FlowError("DEPOSIT_REQUIRED", "Vault에 USDC를 먼저 입금하세요.");
      this.s.agents[0] ??= { index: 0, address: this.buyer(0).address, connectedAt: this.iso() };
      this.s.onboardingAgent = true;
      this.changed();
    });
  }

  configureOnboarding(policy: OnboardingPolicy) {
    return this.serial(async () => {
      if (!this.s.onboardingAgent) throw new FlowError("AGENT_REQUIRED", "시뮬레이션 Agent를 먼저 연결하세요.");
      if (this.s.onboardingPolicy) return;
      if (this.s.phase !== 0) throw new FlowError("DEMO_STARTED", "결제 시나리오가 진행 중입니다. /operator에서 데모를 초기화한 뒤 다시 설정하세요.");
      if (Number((await this.vault.info()).balance) <= 0) throw new FlowError("DEPOSIT_REQUIRED", "Vault에 USDC를 먼저 입금하세요.");
      const per = usdcUnits(policy.maxPerPayment);
      const daily = usdcUnits(policy.dailyCap);
      const total = usdcUnits(policy.totalCap);
      if (per > daily || daily > total) throw new FlowError("BAD_POLICY", "건당 한도 ≤ 일일 한도 ≤ 총 한도로 입력하세요.");
      if (!Number.isSafeInteger(policy.expiresAt) || policy.expiresAt <= (await this.vault.head()).unix) {
        throw new FlowError("BAD_POLICY", "유효 기간은 현재 시각 이후로 설정하세요.");
      }
      await this.ensurePayee(this.mode === "live");
      await this.ensureGrant(0, policy);
      this.s.onboardingPolicy = policy;
      this.changed();
    });
  }

  run(s: SecurityScenario): Promise<void> {
    if (s === "reset") return this.serial(() => this.reset());
    return this.serial(async () => {
      const allowed = STEPS[this.s.phase]![2];
      if (this.s.company !== "buyer" || this.s.busy || !allowed.includes(s)) throw new FlowError("DEMO_ORDER", "현재 단계에서는 실행할 수 없습니다.");
      if (s === "start") await this.start();
      if (s === "detect") await this.detect();

      if (s === "replace") await this.replace();
      if (s === "settle") await this.settle();
      if (s === "retry") await this.retry();
    });
  }

  get trust(): Trust {
    const addr = (k: Hex) => privateKeyToAccount(k).address;
    return {buyer:addr(this.d.buyerKeys[0]),supplier:addr(this.d.supplierKey),authority:addr(this.d.policyKey),
      verifier:addr(this.d.writerKey),agents:{[AGENT_IDS[0]]:addr(this.d.buyerKeys[0]),[AGENT_IDS[1]]:addr(this.d.buyerKeys[1])},
      vault:this.vault.address,vaultChain:this.d.info.chainId};
  }

  private current() {
    const p = this.s.payments.at(-1);
    if (!p?.guard || !p.invoice || this.s.company !== "buyer") throw new DocumentError("구매기업 계약과 청구서가 필요합니다.");
    return {p,guard:p.guard,invoice:p.invoice};
  }
  upload(bytes: Buffer | "normal" | "mismatch", name: string) {
    return this.serial(async () => {
      if (![2,6,7].includes(this.s.phase)) throw new DocumentError("현재 문서 등록 단계가 아닙니다.");
      const {guard} = this.current();
      const c = guard.contract.body;
      const pdf = typeof bytes === "string" ? samplePdf(bytes === "normal" ? c.payee : this.d.attackerWallet,c.amountUnits) : bytes;
      const excluded = this.s.payments.flatMap(p => p.guard?.documents.filter(d => d.quarantined).map(d => d.document.sha256) ?? []);
      if (this.s.phase === 6) {
        const doc = await analyze(pdf,name,TRADE_ID);
        if (excluded.includes(doc.document.sha256)) throw new DocumentError("격리된 원본은 재사용할 수 없습니다.");
        this.recovery = {bytes:pdf,name};
        this.log("recovery-pdf","복구용 청구서 준비",name,ADMIN,"contract",CONTRACT_ID,"blue",true);
      } else await guard.upload(pdf,name,excluded);
      this.changed();
    });
  }
  propose() {
    return this.serial(async () => {
      if (![2,7].includes(this.s.phase)) throw new DocumentError("현재 제안 생성 단계가 아닙니다.");
      const {p,guard} = this.current();
      await guard.propose(this.d.buyerKeys[p.agentIndex]);
      this.changed();
    });
  }
  decide() { return this.serial(() => this.detect()); }
  async verify(input: unknown,pdf?: Buffer) {
    const readers = chainReaders(this.d.vaultRpc,this.d.settlementRpc);
    return verifyBundle(input,this.trust,{...readers,registry:this.registry,freeze:async b => {
      if (readers.freeze) return readers.freeze(b);
      const events = await this.vault.events();
      return events.some(e => e.name === "MandateFrozen" && e.tx_hash === b.payload.execution.freezeTx &&
        e.mandate_id === b.payload.policy.body.mandate && e.reason === b.payload.decision.body.reasons.join(","));
    }},pdf);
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
  connect(input: AgentConnection, company = this.s.company): Promise<void> {
    return this.serial(async () => {
      if (company !== "buyer") throw new FlowError("FORBIDDEN", "기업 관리자 권한이 필요합니다.");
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
  report(agentId: string, company = this.s.company): Promise<void> {
    return this.serial(async () => {
      if (company !== "buyer" || agentId !== AGENT_IDS[0] || this.s.phase !== 2 || this.s.busy) {
        throw new FlowError("NO_INCIDENT", "현재 신고할 수 있는 데모 사고가 없습니다.");
      }
      const at = this.iso();
      this.s.incident = { detectedAt: at, reporter: REPORTER, trigger: undefined, payments: ["PAY-001"] };
      this.payment("PAY-001")!.history.push(this.act("hold", "관련 사고로 보류", "G1 문서 기반 요청 의심 신고 · 사고 INC-2026-001", GUARD, "amber"));
      this.log("report", "의심스러운 결제 요청 신고", "보안 담당자 신고 · G1 결제 권한 확인 필요", REPORTER, "agent", AGENT_IDS[0], "amber", true);
      this.advance(this.agentRec(0)?.revokedAt ? 4 : 3);
    });
  }

  /**
   * 관리자 권한 폐기. 서버에 관리자 키가 있으면(mock) 여기서 보내고,
   * 없으면(MetaMask) 브라우저가 보낸 뒤 txHash와 함께 이걸 불러 체인 상태를 확인한다.
   */
  revoke(agentId: string, txHash?: string, company = this.s.company): Promise<void> {
    return this.serial(async () => {
      if (company !== "buyer") throw new FlowError("FORBIDDEN", "자사 Agent의 유효한 결제 권한만 폐기할 수 있습니다.");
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
      this.log("revoke-request", "긴급 권한 폐기 요청", `${ver} 결제 권한`, ADMIN, "agent", agentId, "amber", idx === 0, undefined, at);
      this.recordRevocation(rec, tx);
      if (idx === 0 && this.s.phase === 3) this.advance(4);
      else this.changed();
    });
  }

  /**
   * 키 교체: 관리자 승인 한 번으로 G1 폐기 + G2 발급. 금고 grant()가 새 키에 권한을 주면서 이전 권한을 같은 tx에서 폐기한다.
   * mock은 서버 관리자 키로 보내고, live는 MetaMask로 grant를 보낸 뒤 txHash와 함께 다시 부른다.
   */
  rotate(agentId: string, txHash?: string, company = this.s.company): Promise<void> {
    return this.serial(async () => {
      if (company !== "buyer" || agentId !== AGENT_IDS[0]) throw new FlowError("FORBIDDEN", "자사 구매 Agent G1만 교체할 수 있습니다.");
      const g1 = this.s.agents[0];
      if (!g1 || g1.revokedAt || this.s.agents[1]) throw new FlowError("NOT_ACTIVE", "교체할 수 있는 G1 권한이 없습니다.");
      if (this.s.busy) throw new FlowError("BUSY", "다른 처리 완료 후 다시 시도하세요.");
      const at = this.iso();
      const g2 = await this.ensureGrant(1); // 관리자 키가 없으면 WALLET_REQUIRED (grant 인자 포함)
      const tx = g2.grantTx ?? (txHash ? this.link(txHash) : undefined);
      const m1 = g1.mandateId ? await this.vault.mandate(g1.mandateId) : undefined;
      if (m1?.status !== "REVOKED") throw new FlowError("UNEXPECTED", "G2 발급 후에도 G1이 폐기되지 않았습니다. 금고 상태를 확인하세요.");
      if (tx) g2.grantTx = tx;
      delete this.s.revocation;
      this.log("rotate-request", "키 교체 요청 (G1 폐기 + G2 발급)", "관리자 승인 한 번", ADMIN, "agent", agentId, "amber", true, undefined, at);
      this.recordRevocation(g1, tx);
      this.log("connection-2", "신규 외부 Agent 연결", `새 키 ${short(g2.address)}`, "커피의 신 개발자", "agent", AGENT_IDS[1], "blue", false);
      this.log("grant-2", "결제 권한 G2 등록", `G1 폐기와 같은 트랜잭션 · 허용 상대방 ${COMPANIES.supplier}`, ADMIN, "agent", AGENT_IDS[1], "blue", false, tx);
      if (this.s.phase === 3) this.advance(4);
      else this.changed();
    });
  }

  review(incidentId: string, company = this.s.company): Promise<void> {
    return this.serial(async () => {
      if (company !== "buyer" || incidentId !== INCIDENT_ID || ![3,4,5].includes(this.s.phase) || this.s.busy) {
        throw new FlowError("NO_INCIDENT", "현재 확인할 수 있는 사고가 없습니다.");
      }
      const inc = this.s.incident!;
      for (const id of inc.payments) this.payment(id)?.guard?.quarantine();
      inc.reviewedAt = this.iso();
      this.log("review","사고 검토 및 격리","관리자가 원본 문서와 실행 컨텍스트를 격리했습니다.",ADMIN,"payment",inc.payments[0]!,"amber",true);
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
      this.registry = r.registry;
      this.hsp = r.hsp;
    }
    this.recovery = undefined;
    this.run_ += 1;
    this.s = fresh();
    if (this.mode === "live") await this.restoreBuyerAgent();
    else await this.prepareMockWorkspace();
    this.changed();
  }

  private async start() {
    const t = this.t;
    const amount = mul(t.unitPrice, t.qty);
    if (this.d.mockDeposit && !this.s.onboardingAgent && Number((await this.vault.info()).balance) === 0) {
      await this.d.mockDeposit(BigInt(baseUnits(amount)));
    }
    await this.ensurePayee();
    const a0 = await this.ensureGrant(0);
    this.log("connection", "외부 Agent 연동 완료", "API로 외부 Agent와 금고 결제 경로 연결", "커피의 신 개발자", "agent", AGENT_IDS[0], "blue", true);
    const policy = this.s.onboardingPolicy;
    this.log("grant", "결제 권한 G1 등록", `허용 상대방 ${COMPANIES.supplier} · 건당 ${policy?.maxPerPayment ?? t.maxPerPayment} / 일 ${policy?.dailyCap ?? t.dailyCap} / 총 ${policy?.totalCap ?? t.totalCap} USDC`, ADMIN, "agent", AGENT_IDS[0], "blue", true, a0.grantTx);
    this.advance(1);
    this.s.busy = true;
    try {
      await this.pause();
      // 외부에서 체결된 계약 v1 (양쪽 Agent 서명으로 해시 고정)
      const supplier = this.supplier();
      const buyer = this.buyer(0);
      const terms = Contract.parse({contractId:CONTRACT_ID,tradeId:TRADE_ID,version:1,buyer:COMPANIES.buyer,supplier:COMPANIES.supplier,
        item:t.item,quantity:t.qty,unitUnits:baseUnits(t.unitPrice),amountUnits:baseUnits(amount),payee:this.d.supplierPayee,
        asset:"USDC",token:this.d.settlementToken,chainId:this.ext()?.chainId ?? this.d.info.chainId});
      const [bs,ss] = await Promise.all([buyer.signContract(terms),supplier.signContract(terms)]);
      this.s.contract = { hash:termsHash(terms),at:this.iso(),buyer:bs,supplier:ss };
      await this.newInvoice("PAY-001", 0, amount);
      this.log("request", "결제 요청 수신", `PAY-001 · 외부에서 체결된 계약 v1 · ${amount} USDC · 공급 Agent 서명 청구서`, GUARD, "payment", "PAY-001", "blue", true);
      this.advance(2);
    } catch (error) {
      this.advance(0);
      throw error;
    } finally {
      this.s.busy = false;
      this.changed();
    }
  }

  private async detect() {
    if (![2,7].includes(this.s.phase)) throw new DocumentError("현재 검증 단계가 아닙니다.");
    const {p,guard} = this.current();
    const decision = await guard.decide(this.vault,this.trust,this.d.info.hspMode === "mock" ? "mock" : "live");
    p.checkedAt = this.iso();
    p.contractCheck = decision.result;
    p.reasonCodes = decision.reasons;
    p.payee = guard.request!.body.payee;
    p.amount = fromRaw(guard.request!.body.amountUnits,6);
    p.history.push(this.act("decision","독립 계약 조건 검증",decision.reasons.join(", ") || "승인",GUARD, decision.result === "APPROVE" ? "green" : "red"));
    if (decision.result === "APPROVE") { this.advance(7); return; }
    p.state = "blocked";
    p.signed = "HSP 서명 없음"; p.submitted = "HSP 미제출"; p.evidence = "오프체인 거부 · 지급 증빙 없음";
    this.s.incident = {detectedAt:this.iso(),reporter:GUARD,payments:[p.id]};
    this.log("reject","결제 정책 위반",decision.reasons.join(", "),GUARD,"payment",p.id,"red",true);
    const shouldFreeze = decision.snapshot.available && decision.snapshot.active &&
      decision.reasons.some(code => ["PAYEE_MISMATCH","AMOUNT_MISMATCH","ASSET_MISMATCH","CHAIN_MISMATCH","LIMIT_EXCEEDED"].includes(code));
    if (shouldFreeze) p.freezeStatus = "checking";
    this.advance(3);
    if (!shouldFreeze) return;
    let update: Partial<Bundle["payload"]["execution"]> & { freeze: Exclude<VaultFreezeStatus, "checking"> };
    let attempted = false;
    try {
      const [info,m] = await Promise.all([this.vault.info(),this.vault.mandate()]);
      if (!m || m.id !== guard.policy.body.mandate || !this.vault.hasKey(info.guardian)) throw new Error("Guardian 또는 대상 권한을 확인할 수 없습니다.");
      attempted = true;
      const tx = await this.vault.as(info.guardian).freeze(decision.reasons.join(","));
      const confirmed = tx.events.some(e => e.name === "MandateFrozen" && e.mandate_id === m.id) && (await this.vault.mandate(m.id))?.status === "FROZEN";
      update = {freeze:confirmed ? "confirmed" : "unconfirmed",freezeTx:tx.tx_hash,mandateStatus:confirmed ? "FROZEN" : "unconfirmed"};
      p.txs.push({...this.txl(tx),label:"Guardian 동결 요청"});
    } catch { update = {freeze:attempted ? "unconfirmed" : "failed",mandateStatus:"unconfirmed"}; }
    p.freezeStatus = update.freeze;
    try {
      await guard.follow(update);
      delete p.freezeStatus;
    } finally {
      const titles = { confirmed: "권한 동결 확인", unconfirmed: "권한 동결 미확인", failed: "권한 동결 실패" };
      this.log("freeze", `G${p.agentIndex + 1} ${titles[update.freeze]}`, decision.reasons.join(", "), VAULT,
        "agent", AGENT_IDS[p.agentIndex], update.freeze === "failed" ? "red" : "amber", true, p.txs.at(-1));
      this.changed();
    }
  }

  private async replace() {
    if (!this.recovery || !this.s.incident?.reviewedAt || this.payment("PAY-002")) throw new DocumentError("관리자 검토와 새 복구용 PDF가 필요합니다.");
    if (!this.s.agents[1]) {
      // 키 교체(rotate)로 G2를 이미 받았으면 건너뛴다
      const a1 = await this.ensureGrant(1);
      this.log("connection-2", "신규 외부 Agent 연결", `별도 외부 Agent 키 ${short(a1.address)} 연동`, "커피의 신 개발자", "agent", AGENT_IDS[1], "blue", false);
      this.log("grant-2", "결제 권한 G2 등록", `이전 G1 키는 금고에서 영구 거부 · 허용 상대방 ${COMPANIES.supplier}`, ADMIN, "agent", AGENT_IDS[1], "blue", false, a1.grantTx);
    }
    const g1 = this.s.agents[0];
    if (g1?.mandateId && !g1.revokedAt) {
      if ((await this.vault.mandate(g1.mandateId))?.status !== "REVOKED") {
        throw new FlowError("UNEXPECTED", "G1 권한 폐기가 확인되지 않았습니다.");
      }
      this.recordRevocation(g1, this.s.agents[1]?.grantTx);
      this.changed();
    }
    const amount = this.payment("PAY-001")!.invoice!.body.amount;
    const p = await this.newInvoice("PAY-002", 1, amount);
    await p.guard!.upload(this.recovery.bytes,this.recovery.name,[]);
    this.recovery = undefined;
    this.advance(7);
  }

  private async settle() {
    const {p,guard,invoice} = this.current();
    if (p.state !== "pending" || guard.latest?.payload.decision.body.result !== "APPROVE") throw new DocumentError("승인된 미지급 제안이 필요합니다.");
    const fresh = await guard.assessment(this.vault,this.trust);
    if (fresh.result !== "APPROVE") throw new DocumentError(fresh.reasons.join(", "));
    p.state = "checking";
    this.s.busy = true;
    this.changed();
    try {
      await this.pause();
      const out = await this.buyer(p.agentIndex).pay(invoice,guard.request!.body,guard.policy.body.mandate);
      p.checkedAt = this.iso();
      if (out.kind === "blocked") {
        p.state = "blocked";
        await guard.follow({hspCalled:out.stage === "pre-sign",reasons:out.reasons,settlement:"unsubmitted"});
        p.reasonCodes = out.reasons;
        if (out.tx) p.txs.push({ ...this.txl(out.tx), label: "금고 기록" });
        p.history.push(this.act("blocked", "결제 차단", labels(out.reasons), GUARD, "red"));
        this.changed();
        return;
      }
      if (out.kind === "failed") {
        p.state = "failed";
        p.reasonCodes = [out.error];
        p.signed = "HSP 서명 확인 불가"; p.submitted = "HSP 제출 확인 불가";
        await guard.follow({hspCalled:true,reasons:["HSP_ERROR"],hspSigned:"unknown",hspSubmitted:"unknown",settlement:"unconfirmed"});
        if (out.fund_tx) p.txs.push({ ...this.txl(out.fund_tx), label: "금고 승인" });
        p.history.push(this.act("failed", "HSP 결제 실패", out.error, "HSP", "amber"));
        this.changed();
        return;
      }
      const ext = this.ext();
      const fund = this.txl(out.fund_tx);
      p.txs.push({ ...fund, label: ext ? `금고 결제 승인 (${ext.label}에서 HSP 정산)` : "금고 → Agent 한 건 지급" });
      p.state = "submitted";
      p.checkedPermission = "G" + (p.agentIndex+1) + " · 유효";
      p.contractCheck = "계약 v1 · 상대방, 토큰 및 금액 일치 · 청구서 서명 확인";
      p.signed = "HSP 결제 서명";
      p.submitted = "HSP 제출";
      p.hsp = out.hsp_status;
      p.hspPaymentId = out.payment_request_id;
      p.history.push(
        this.act("pass", "최신 권한과 계약 조건 검사 통과", "Agent 유효 · 계약 v1 · 금고 check 통과", GUARD, "blue"),
        this.act("approve", "금고 결제 승인·기록", ext ? `${p.amount} USDC 한 건 승인 · ${ext.label}에서 정산` : `${p.amount} USDC를 Agent 키로 한 건만 지급`, VAULT, "blue", fund),
        this.act("submit", "HSP 결제 서명·제출", `${p.id} · ${p.amount} USDC → ${COMPANIES.supplier}`, `HSP${this.d.info.hspMode === "mock" ? " (Mock)" : ""}`, "blue"),
      );
      await guard.follow({hspCalled:true,hspSigned:"yes",hspSubmitted:"yes",settlement:"unconfirmed",hspId:out.payment_request_id});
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
    if (q.flow_id !== p.invoice!.body.flow_id || q.payment_request_id !== p.invoice!.body.payment_request_id) throw new FlowError("HSP_ORDER_MISMATCH","정산 응답의 주문이 일치하지 않습니다.");
    if (q.status === "FAILED") {
      await p.guard!.follow({reasons:[q.status_reason ?? q.hsp_status],settlement:"unconfirmed"});
      p.state = "failed";
      p.reasonCodes = [q.status_reason ?? q.hsp_status];
      this.changed();
      return;
    }
    if (!q.ok) {
      this.changed();
      return;
    }
    const mockHsp = this.d.info.hspMode === "mock";
    if (!mockHsp && q.tx_hash) p.hspTx = q.tx_hash;
    if (!mockHsp) {
      const reader = chainReaders(undefined,this.d.settlementRpc).transfer;
      const proof = structuredClone(p.guard!.latest!);
      proof.payload.execution = {...proof.payload.execution,settlementTx:q.tx_hash ?? null,actualUnits:proof.payload.request.body.amountUnits};
      if (!reader || !await reader(proof).catch(() => false)) {
        p.evidence = "HSP 완료 보고 · 수취인, 금액 및 토큰의 정산 증빙 미확인";
        this.changed(); return;
      }
    }
    const c = this.txl(await this.buyer(p.agentIndex).confirm(p.invoice!.body.payment_id, p.hspPaymentId ?? p.invoice!.body.payment_request_id, q.tx_hash));
    p.txs.push({ ...c, label: "HSP 정산 기록" });
    p.state = "settled";
    p.reference = p.hspPaymentId ?? p.invoice!.body.payment_request_id;
    // HSP 목이면 실제로 옮겨진 돈은 없다. 확인된 실제 지급 0, 시나리오 정산액은 따로
    p.moved = mockHsp ? "0" : p.amount;
    p.evidence = mockHsp
      ? `금고 승인·HSP 결제 ID 기록(체인) · HSP 정산은 Mock · 실제 지급 0 USDC`
      : `금고 승인 · HSP ${q.hsp_status} · ${p.amount} USDC 수취 확인 · 금고에 HSP 결제 ID 기록`;
    p.history.push(this.act("settle", mockHsp ? "모의 정산 완료" : "공급 Agent 정산 확인", p.evidence, COMPANIES.supplier, "green", c));
    await p.guard!.follow({settlement:mockHsp ? "mock" : "confirmed",actualUnits:baseUnits(p.moved),settlementTx:p.hspTx ?? null});
    this.advance(9);
  }

  /** 같은 PAY-002 재요청 → 정상 Agent는 금고 check에서 멈춤 (이미 처리된 결제) */
  private async retry() {
    const {p,guard} = this.current();
    const out = await guard.assessment(this.vault,this.trust);
    if (!out.reasons.includes("DUPLICATE_PAYMENT")) throw new FlowError("UNEXPECTED", "중복 결제가 거절되지 않았습니다.");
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

  private async ensurePayee(requireWallet = false) {
    if (await this.vault.isAllowedPayee(this.d.supplierPayee)) return;
    const info = await this.vault.info();
    if (requireWallet || !this.vault.hasKey(info.owner)) {
      throw new FlowError("WALLET_REQUIRED", "관리자 지갑(MetaMask)으로 공급사를 허용 거래처로 등록하세요.", {
        vault: this.vault.address, owner: info.owner, function: "setPayee", args: [this.d.supplierPayee, true, COMPANIES.supplier],
      });
    }
    await this.vault.as(info.owner).setPayee(this.d.supplierPayee, true, COMPANIES.supplier);
  }

  /** 구매 Agent i에 권한을 준다. 관리자 키가 없으면 MetaMask로 이미 줬는지 확인한다 */
  private async ensureGrant(i: 0 | 1, requested?: OnboardingPolicy): Promise<AgentRec> {
    const address = this.buyer(i).address;
    const info = await this.vault.info();
    const cur = await this.vault.mandate();
    const { unix } = await this.vault.head();
    const policy = requested ?? {
      maxPerPayment: this.s.onboardingPolicy?.maxPerPayment ?? this.t.maxPerPayment,
      dailyCap: this.s.onboardingPolicy?.dailyCap ?? this.t.dailyCap,
      totalCap: this.s.onboardingPolicy?.totalCap ?? this.t.totalCap,
      expiresAt: this.s.onboardingPolicy?.expiresAt ?? unix + this.t.ttlSeconds,
    };
    const rec: AgentRec = { index: i, address, connectedAt: this.s.agents[i]?.connectedAt ?? this.iso() };
    const matching = !requested || (cur && cur.expires_at === policy.expiresAt &&
      baseUnits(cur.max_per_payment) === baseUnits(policy.maxPerPayment) &&
      baseUnits(cur.daily_cap) === baseUnits(policy.dailyCap) &&
      baseUnits(cur.total_cap) === baseUnits(policy.totalCap));
    if (matching && cur && cur.status === "ACTIVE" && sameAddr(cur.agent, address) && cur.expires_at > unix) {
      const previous = this.s.agents[i];
      if (previous?.mandateId === cur.id) return previous;
      rec.mandateId = cur.id; // MetaMask로 이미 부여됨
    } else {
      if ((requested && this.mode === "live") || !this.vault.hasKey(info.owner)) {
        throw new FlowError("WALLET_REQUIRED", `관리자 지갑(MetaMask)으로 구매 Agent ${short(address)}에 권한을 부여하세요.`, {
          vault: this.vault.address, owner: info.owner, function: "grant",
          args: [address, this.raw(policy.maxPerPayment), this.raw(policy.dailyCap), this.raw(policy.totalCap), String(policy.expiresAt)],
        });
      }
      const r = await this.vault.as(info.owner).grant({ agent: address, max_per_payment: policy.maxPerPayment, daily_cap: policy.dailyCap, total_cap: policy.totalCap, expires_at: policy.expiresAt });
      const g = r.events.find((e) => e.name === "MandateGranted");
      rec.mandateId = g && "mandate_id" in g ? g.mandate_id : (await this.vault.info()).current_mandate;
      rec.grantTx = this.txl(r);
    }
    this.s.agents[i] = rec;
    return rec;
  }

  private async newInvoice(id: string, agentIndex: 0 | 1, amount: string) {
    const inv = await this.supplier().invoice({ payment_id: this.ref(id), trade_id: TRADE_ID, contract_id: CONTRACT_ID, contract_hash: this.s.contract!.hash, amount, memo: this.t.item });
    const m = await this.vault.mandate();
    if (!m || m.agent.toLowerCase() !== this.buyer(agentIndex).address.toLowerCase()) throw new DocumentError("승인된 Agent 권한이 필요합니다.");
    const c = this.s.contract!;
    const policy = Policy.parse({contractHash:c.hash,agentId:AGENT_IDS[agentIndex],agent:m.agent,allowedSupplier:COMPANIES.supplier,
      payee:c.buyer.body.payee,maxUnits:baseUnits(m.max_per_payment),mandate:m.id,expiresAt:m.expires_at,version:1,
      block:(await this.vault.head()).block,vault:this.vault.address,vaultChain:this.d.info.chainId});
    const rec = this.addPayment({ id, agentIndex, attack: false, amount, payee: inv.body.pay_to });
    rec.guard = new PaymentCase(c.buyer,c.supplier,await sign(this.d.policyKey,policy),inv.body.payment_id,this.store,this.d.writerKey,this.registry);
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

  private recordRevocation(agent: AgentRec, tx?: TxLink) {
    agent.revokedAt = this.iso();
    if (tx) agent.revokeTx = tx;
    const incidentAgent = this.s.incident && this.payment(this.s.incident.payments[0]!)?.agentIndex;
    this.log("revoke", `G${agent.index + 1} 권한 폐기 확인`, "금고가 이 권한을 사용하는 새 결제 요청을 거부합니다.", VAULT,
      "agent", AGENT_IDS[agent.index], "red", agent.index === (incidentAgent ?? 0), tx, agent.revokedAt);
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

  async view(scope: ViewScope = "workspace", company = this.s.company): Promise<SecurityView> {
    const s = this.s;
    const t = this.t;
    const [info, head] = await Promise.all([this.vault.info(), this.vault.head()]);
    const mandates = new Map<number, MandateView>();
    for (const a of s.agents) {
      if (!a?.mandateId) continue;
      const mandate = await this.vault.mandate(a.mandateId);
      if (mandate) mandates.set(a.mandateId, mandate);
    }
    const permissionLabel = (record?: AgentRec): Label => {
      const mandate = record?.mandateId ? mandates.get(record.mandateId) : undefined;
      if (mandate?.status === "REVOKED" || record?.revokedAt) return { text: "폐기됨", tone: "red" };
      if (mandate?.status === "FROZEN") return { text: "동결", tone: "amber" };
      if (mandate && mandate.expires_at <= head.unix) return { text: "만료", tone: "neutral" };
      if (mandate?.status === "ACTIVE") return { text: "유효", tone: "green" };
      return { text: record?.mandateId ? "권한 확인 필요" : "권한 미부여", tone: "neutral" };
    };
    const buyerView = company === "buyer";

    const [title, next, available] = STEPS[s.phase]!;
    const demo =
      scope === "operator"
        ? { step: s.phase, title, next, available: s.busy ? [] : available, failRevocation: s.failRevocation, duplicateRejected: !!s.rejectedAt }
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
        const status = permissionLabel(a);
        const ag: SecurityAgent = {
          id, company: "buyer", name: AGENT_NAMES[a.index], duty: "외부 결제 요청", identifier: id, method: "API", connected: true, version: ver,
          integrationStatus: "simulated",
          status, active: !a.revokedAt && st === "ACTIVE" && !expired, limit: Number(m?.max_per_payment ?? t.maxPerPayment), token: "USDC", counterparty: COMPANIES.supplier,
          expires: m ? new Date(m.expires_at * 1000).toISOString() : "", lastActivity: history.at(-1)?.time ?? a.connectedAt, history, address: a.address,
        };
        if (s.revocation?.id === id) ag.revokeState = s.revocation.status;
        if (a.mandateId) ag.mandateId = a.mandateId;
        if (m) Object.assign(ag, { chainStatus: m.status, dailyCap: Number(m.daily_cap), totalCap: Number(m.total_cap), spent: Number(m.spent), blockedAttempts: m.blocked });
        agents.push(ag);
      }
      s.custom.forEach((c, i) => {
        const history: SecurityActivity[] = [
          { id: `${c.identifier}-connection`, title: "기존 Agent 정보 등록", description: `${c.method} · 연결 미확인 · 금고 권한 미부여`, tone: "blue", time: c.at, actor: "커피의 신 개발자" },
        ];
        if (c.revokedAt) history.push({ id: `${c.identifier}-revoke`, title: `권한 M${i + 1} 폐기`, description: "연동 해제", tone: "red", time: c.revokedAt, actor: ADMIN });
        const ag: SecurityAgent = {
          ...c, id: c.identifier, company: "buyer", duty: "외부 결제 요청", version: `M${i + 1}`, connected: false, active: false,
          integrationStatus: c.revokedAt ? "disconnected" : "registered", status: { text: "권한 미부여", tone: "neutral" },
          lastActivity: history.at(-1)!.time, history,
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
        const row: SecurityPayment = {
          id: p.id, tradeId: TRADE_ID, contractId: CONTRACT_ID, agentId: AGENT_IDS[p.agentIndex],
          agentName: p.attack ? "탈취된 G1 키 (공격자)" : AGENT_NAMES[p.agentIndex],
          amount: Number(p.amount), moved: p.moved === undefined ? null : Number(p.moved),
          requestedVersion: ver, currentVersion: `${ver} · ${permissionLabel(a).text}`,
          checkedPermission: p.checkedPermission,
          counterparty: p.attack ? "공격자 지갑" : buyerView ? COMPANIES.supplier : COMPANIES.buyer,
          state: p.state, signed: p.signed, submitted: p.submitted, hsp: p.hsp, evidence: p.evidence,
          history: buyerView ? p.history : [],
          payee: p.payee, txs: p.txs, hspOrderCreated: !!p.invoice?.body.flow_id,
        };
        if (buyerView && p.checkedAt) row.checkedAt = p.checkedAt;
        if (buyerView && p.contractCheck) row.contractCheck = p.contractCheck;
        if (p.reasonCodes.length) {
          row.reasonCodes = p.reasonCodes;
          row.reason = labels(p.reasonCodes);
        }
        if (p.attack) row.attack = true;
        if (p.reference) row.reference = p.reference;
        if (p.state === "settled" && this.d.info.hspMode === "mock") row.scenarioAmount = Number(p.amount);
        if (p.hspTx) row.hspTx = ext?.explorerTx ? { hash: p.hspTx, url: ext.explorerTx + p.hspTx } : { hash: p.hspTx };
        if (buyerView && s.incident?.payments.includes(p.id)) row.incidentId = INCIDENT_ID;
        if (!buyerView && p.state === "blocked") row.evidence = "HSP 제출 전 차단";
        if (s.rejectedAt && p.id === "PAY-002" && !buyerView) row.history = [];
        return row;
      });

    // 사고
    let incident: SecurityIncident | undefined;
    if (buyerView && s.incident && s.phase >= 3) {
      const inc = s.incident;
      const agentIndex = this.payment(inc.payments[0]!)?.agentIndex ?? 0;
      const agent = s.agents[agentIndex];
      const known = new Set(payments.map((p) => p.id));
      incident = {
        id: INCIDENT_ID, agentId: AGENT_IDS[agentIndex],
        type: "결제 정책 위반 · 프롬프트 인젝션 의심",
        reporter: inc.reporter,
        status: inc.reviewedAt ? { text: "검토 완료", tone: "green" } : s.phase >= 5 ? { text: "지급 여부 확인 필요", tone: "amber" } : s.phase >= 4 ? { text: "권한 폐기 반영 완료", tone: "amber" } : { text: "대응 필요", tone: "red" },
        detectedAt: inc.detectedAt,
        payments: inc.payments.filter((id) => known.has(id)),
        timeline: s.log.filter((x) => x.incident).map(({ incident: _i, ...x }) => x).sort((x, y) => x.time.localeCompare(y.time)),
      };
      if (inc.trigger) incident.trigger = inc.trigger;
      incident.recommendations = this.recommend();
      if (agent?.revokedAt) incident.revokedAt = agent.revokedAt;
      if (inc.reviewedAt) {
        incident.reviewedAt = inc.reviewedAt;
        if (known.has("PAY-002") && !inc.payments.includes("PAY-002")) incident.recoveryPaymentId = "PAY-002";
      }
    }

    // 활동 (최신순)
    const activity: SecurityActivity[] = buyerView
      ? [
          ...s.log.map(strip),
          ...s.payments.flatMap((p) => p.history.filter((e) => e.id === "settle" || e.id === "duplicate")),
        ].sort((x, y) => y.time.localeCompare(x.time))
      : [];

    const view: SecurityView = {
      company,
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
    if (buyerView) view.documents = Object.fromEntries(s.payments.filter(p => p.guard).map(p => [p.id, {
      ...p.guard!.view(),
      ...(p.freezeStatus && { freezeStatus: p.freezeStatus }),
    }]));
    if (incident) view.incident = incident;
    return view;
  }

  /** 사고 대응 제안. 차단 사유(금고 Blocked 이벤트)에 따라 규칙으로 만든다 */
  private recommend(): IncidentRecommendation[] {
    return [{id:"review",action:"review",title:"판단 증거 검토 및 문서 격리",description:"정상 계약과 Agent의 요청을 대조하고 원본 및 실행 컨텍스트를 격리합니다.",done:!!this.s.incident?.reviewedAt}];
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
    return toRaw(a, this.vault.dec).toString();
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

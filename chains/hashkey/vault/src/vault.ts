// AgentVault viem client. 금고 하나 = 회사 하나. 관리자(MetaMask)·결제 에이전트·가디언이 각자 서명한다.
// 결제 참조(ref)는 keccak256(utf8 결제 ID). 금액은 토큰 단위 10진 문자열 ↔ 최소 단위(기본 6자리).

import {
  decodeErrorResult,
  decodeEventLog,
  keccak256,
  stringToHex,
  type Account,
  type Address,
  type BaseError,
  type Chain,
  type ContractFunctionRevertedError,
  type Hex,
  type Log,
  type PublicClient,
  type Transport,
  type WalletClient,
} from "viem";
import { fromRaw, toRaw } from "@offchase/core";
import { agentVaultAbi, testUsdcAbi } from "./vault-artifact.js";

export { agentVaultAbi, agentVaultBytecode, testUsdcAbi, testUsdcBytecode } from "./vault-artifact.js";

export const VAULT_REASONS = [
  [1, "NOT_ACTIVE"],
  [2, "EXPIRED"],
  [4, "PAYEE_NOT_ALLOWED"],
  [8, "OVER_PER_PAYMENT"],
  [16, "OVER_DAILY_CAP"],
  [32, "OVER_TOTAL_CAP"],
  [64, "DUPLICATE_REF"],
  [128, "FUNDING_OPEN"],
  [256, "LOW_BALANCE"],
] as const;
export type VaultReason = (typeof VAULT_REASONS)[number][1];

export const VAULT_REASON_LABELS: Record<VaultReason, string> = {
  NOT_ACTIVE: "Agent 권한 비활성 (동결·폐기)",
  EXPIRED: "Agent 권한 만료",
  PAYEE_NOT_ALLOWED: "허용되지 않은 수취인",
  OVER_PER_PAYMENT: "건당 한도 초과",
  OVER_DAILY_CAP: "일 한도 초과",
  OVER_TOTAL_CAP: "총 한도 초과",
  DUPLICATE_REF: "이미 처리된 결제",
  FUNDING_OPEN: "이전 결제가 아직 닫히지 않음",
  LOW_BALANCE: "금고 잔액 부족",
};

export function decodeReasons(bits: number): VaultReason[] {
  return VAULT_REASONS.filter(([b]) => (bits & b) !== 0).map(([, n]) => n);
}

export function paymentRef(paymentId: string): Hex {
  return keccak256(stringToHex(paymentId));
}

export type MandateStatus = "NONE" | "ACTIVE" | "FROZEN" | "REVOKED";
const STATUS: MandateStatus[] = ["NONE", "ACTIVE", "FROZEN", "REVOKED"];

export interface MandateView {
  id: number;
  agent: string;
  max_per_payment: string;
  daily_cap: string;
  total_cap: string;
  spent: string;
  spent_today: string;
  day_start: number;
  expires_at: number;
  payments: number;
  blocked: number;
  status: MandateStatus;
}

export interface VaultTx {
  tx_hash: string;
  block: number;
  explorer_url?: string;
  events: VaultEvent[];
}

/** 금고 이벤트 (증거). 금액은 10진 문자열 */
export type VaultEvent =
  | { name: "PayeeSet"; payee: string; allowed: boolean; label: string }
  | { name: "GuardianSet"; guardian: string }
  | { name: "MandateGranted"; mandate_id: number; agent: string; max_per_payment: string; daily_cap: string; total_cap: string; expires_at: number }
  | { name: "MandateFrozen"; mandate_id: number; by: string; reason: string }
  | { name: "MandateUnfrozen"; mandate_id: number }
  | { name: "MandateRevoked"; mandate_id: number; by: string }
  | { name: "Paid"; mandate_id: number; agent: string; payee: string; amount: string; ref: string; spent_after: string }
  | { name: "AgentFunded"; mandate_id: number; agent: string; payee: string; amount: string; ref: string }
  | { name: "ExternalAuthorized"; mandate_id: number; agent: string; payee: string; amount: string; ref: string; settle_chain_id: number }
  | { name: "HspConfirmed"; mandate_id: number; ref: string; hsp_payment_id: string; pay_tx_hash: string }
  | { name: "Blocked"; mandate_id: number; agent: string; payee: string; amount: string; ref: string; reasons: VaultReason[]; frozen: boolean }
  | { name: "Withdrawn"; to: string; amount: string };

export type VaultEventWithTx = VaultEvent & { tx_hash: string; block: number; log_index: number; explorer_url?: string };

/** 컨트랙트 revert. errorName은 Solidity custom error 이름 */
export class VaultRevert extends Error {
  constructor(
    readonly errorName: string,
    readonly args: readonly unknown[] = [],
  ) {
    super(`revert: ${errorName}${args.length ? `(${args.map(String).join(", ")})` : ""}`);
    this.name = "VaultRevert";
  }
}

function asRevert(e: unknown): unknown {
  if (!(e instanceof Error)) return e;
  const walk = (e as Partial<BaseError>).walk?.bind(e);
  const r = walk?.((x) => (x as Error).name === "ContractFunctionRevertedError") as ContractFunctionRevertedError | undefined;
  if (r?.data?.errorName) return new VaultRevert(r.data.errorName, r.data.args ?? []);
  for (let c: unknown = e; c && typeof c === "object"; c = (c as { cause?: unknown }).cause) {
    const data = (c as { data?: unknown }).data;
    const hex = typeof data === "string" ? data : typeof (data as { data?: unknown })?.data === "string" ? (data as { data: string }).data : undefined;
    if (hex?.startsWith("0x")) {
      try {
        const d = decodeErrorResult({ abi: agentVaultAbi, data: hex as Hex });
        return new VaultRevert(d.errorName, (d.args ?? []) as readonly unknown[]);
      } catch {
        /* not ours */
      }
    }
  }
  return e;
}

type Wallet = WalletClient<Transport, Chain | undefined, Account>;

export interface ViemVaultOptions {
  address: Address;
  publicClient: PublicClient<Transport, Chain | undefined>;
  /** 서명 주소(대소문자 무관) → WalletClient. 관리자 키가 없으면(MetaMask) 관리자 함수는 브라우저에서 부른다 */
  wallets: Record<string, Wallet>;
  explorerTx?: string;
  decimals?: number;
  /** 이벤트를 읽기 시작할 블록 (배포 블록) */
  fromBlock?: bigint;
}

export class ViemVault {
  private readonly wallets = new Map<string, Wallet>();
  readonly dec: number;

  constructor(readonly o: ViemVaultOptions) {
    for (const [k, w] of Object.entries(o.wallets)) this.wallets.set(k.toLowerCase(), w);
    this.dec = o.decimals ?? 6;
  }

  get address() {
    return this.o.address;
  }

  hasKey(address: string) {
    return this.wallets.has(address.toLowerCase());
  }

  addWallet(w: Wallet) {
    this.wallets.set(w.account.address.toLowerCase(), w);
  }

  private amt = (raw: bigint) => fromRaw(raw.toString(), this.dec);
  private raw = (a: string) => BigInt(toRaw(a, this.dec));

  async head() {
    const b = await this.o.publicClient.getBlock({ blockTag: "latest" });
    return { block: Number(b.number), unix: Number(b.timestamp) };
  }

  private read<T>(functionName: string, args: readonly unknown[] = []): Promise<T> {
    return this.o.publicClient.readContract({ address: this.o.address, abi: agentVaultAbi, functionName: functionName as "owner", args: args as never }) as Promise<T>;
  }

  async info() {
    const [owner, token, guardian, company, current, balance, openFunding] = await Promise.all([
      this.read<Address>("owner"),
      this.read<Address>("token"),
      this.read<Address>("guardian"),
      this.read<string>("companyName"),
      this.read<bigint>("currentMandate"),
      this.read<bigint>("balance"),
      this.read<Hex>("openFunding"),
    ]);
    return { owner, token, guardian, company, current_mandate: Number(current), balance: this.amt(balance), open_funding: /^0x0+$/.test(openFunding) ? undefined : openFunding };
  }

  async mandate(id?: number): Promise<MandateView | undefined> {
    const mid = id ?? Number(await this.read<bigint>("currentMandate"));
    if (!mid) return undefined;
    const m = await this.read<{
      agent: Address; maxPerPayment: bigint; dailyCap: bigint; totalCap: bigint; spent: bigint; spentToday: bigint;
      dayStart: bigint; expiresAt: bigint; payments: number; blocked: number; status: number;
    }>("getMandate", [BigInt(mid)]);
    if (m.status === 0) return undefined;
    return {
      id: mid,
      agent: m.agent,
      max_per_payment: this.amt(m.maxPerPayment),
      daily_cap: this.amt(m.dailyCap),
      total_cap: this.amt(m.totalCap),
      spent: this.amt(m.spent),
      spent_today: this.amt(m.spentToday),
      day_start: Number(m.dayStart),
      expires_at: Number(m.expiresAt),
      payments: Number(m.payments),
      blocked: Number(m.blocked),
      status: STATUS[m.status] ?? "NONE",
    };
  }

  async isAllowedPayee(payee: string): Promise<boolean> {
    return this.read<boolean>("allowedPayee", [payee as Address]);
  }

  /** 서명 전 판정 (체인 상태 기준, 상태 바꾸지 않음) */
  async check(payee: string, amount: string, paymentId: string): Promise<VaultReason[]> {
    const bits = await this.read<number>("check", [payee as Address, this.raw(amount), paymentRef(paymentId)]);
    return decodeReasons(Number(bits));
  }

  async tokenBalance(address: string): Promise<string> {
    const token = await this.read<Address>("token");
    const b = (await this.o.publicClient.readContract({ address: token, abi: testUsdcAbi, functionName: "balanceOf", args: [address as Address] })) as bigint;
    return this.amt(b);
  }

  /** 증거: 금고 이벤트 전부 (오래된 순) */
  async events(): Promise<VaultEventWithTx[]> {
    const logs = await this.o.publicClient.getLogs({ address: this.o.address, fromBlock: this.o.fromBlock ?? 0n, toBlock: "latest" });
    const out: VaultEventWithTx[] = [];
    for (const l of logs) {
      const e = this.decode(l);
      if (!e) continue;
      const tx = l.transactionHash!;
      const row: VaultEventWithTx = { ...e, tx_hash: tx, block: Number(l.blockNumber), log_index: Number(l.logIndex) };
      if (this.o.explorerTx) row.explorer_url = this.o.explorerTx + tx;
      out.push(row);
    }
    return out;
  }

  decode(l: Pick<Log, "data" | "topics">): VaultEvent | undefined {
    let d;
    try {
      d = decodeEventLog({ abi: agentVaultAbi, data: l.data, topics: l.topics as [Hex, ...Hex[]] });
    } catch {
      return undefined;
    }
    const a = d.args as Record<string, unknown>;
    const n = (x: unknown) => Number(x as bigint);
    const m = (x: unknown) => this.amt(x as bigint);
    switch (d.eventName) {
      case "PayeeSet":
        return { name: "PayeeSet", payee: a.payee as string, allowed: a.allowed as boolean, label: a.label as string };
      case "GuardianSet":
        return { name: "GuardianSet", guardian: a.guardian as string };
      case "MandateGranted":
        return { name: "MandateGranted", mandate_id: n(a.mandateId), agent: a.agent as string, max_per_payment: m(a.maxPerPayment), daily_cap: m(a.dailyCap), total_cap: m(a.totalCap), expires_at: n(a.expiresAt) };
      case "MandateFrozen":
        return { name: "MandateFrozen", mandate_id: n(a.mandateId), by: a.by as string, reason: a.reason as string };
      case "MandateUnfrozen":
        return { name: "MandateUnfrozen", mandate_id: n(a.mandateId) };
      case "MandateRevoked":
        return { name: "MandateRevoked", mandate_id: n(a.mandateId), by: a.by as string };
      case "Paid":
        return { name: "Paid", mandate_id: n(a.mandateId), agent: a.agent as string, payee: a.payee as string, amount: m(a.amount), ref: a.ref as string, spent_after: m(a.spentAfter) };
      case "AgentFunded":
        return { name: "AgentFunded", mandate_id: n(a.mandateId), agent: a.agent as string, payee: a.payee as string, amount: m(a.amount), ref: a.ref as string };
      case "ExternalAuthorized":
        return { name: "ExternalAuthorized", mandate_id: n(a.mandateId), agent: a.agent as string, payee: a.payee as string, amount: m(a.amount), ref: a.ref as string, settle_chain_id: n(a.settleChainId) };
      case "HspConfirmed":
        return { name: "HspConfirmed", mandate_id: n(a.mandateId), ref: a.ref as string, hsp_payment_id: a.hspPaymentId as string, pay_tx_hash: a.payTxHash as string };
      case "Blocked":
        return { name: "Blocked", mandate_id: n(a.mandateId), agent: a.agent as string, payee: a.payee as string, amount: m(a.amount), ref: a.ref as string, reasons: decodeReasons(Number(a.reasons)), frozen: a.frozen as boolean };
      case "Withdrawn":
        return { name: "Withdrawn", to: a.to as string, amount: m(a.amount) };
    }
    return undefined;
  }

  /** 이 주소의 키로 서명하는 클라이언트 */
  as(address: string) {
    const w = this.wallets.get(address.toLowerCase());
    if (!w) throw new Error(`no signing key for ${address}`);
    const send = (fn: string, args: readonly unknown[]) => this.send(w, fn, args);
    const raw = this.raw;
    return {
      address: w.account.address,
      setPayee: (payee: string, allowed: boolean, label: string) => send("setPayee", [payee, allowed, label]),
      setGuardian: (g: string) => send("setGuardian", [g]),
      grant: (g: { agent: string; max_per_payment: string; daily_cap: string; total_cap: string; expires_at: number }) =>
        send("grant", [g.agent, raw(g.max_per_payment), raw(g.daily_cap), raw(g.total_cap), BigInt(g.expires_at)]),
      freeze: (reason: string) => send("freeze", [reason]),
      unfreeze: () => send("unfreeze", []),
      revoke: () => send("revoke", []),
      withdraw: (to: string, amount: string) => send("withdraw", [to, raw(amount)]),
      pay: (payee: string, amount: string, paymentId: string) => send("pay", [payee, raw(amount), paymentRef(paymentId)]),
      fundAgent: (payee: string, amount: string, paymentId: string) => send("fundAgent", [payee, raw(amount), paymentRef(paymentId)]),
      authorizeExternal: (payee: string, amount: string, paymentId: string, settleChainId: number) =>
        send("authorizeExternal", [payee, raw(amount), paymentRef(paymentId), BigInt(settleChainId)]),
      confirmHsp: (paymentId: string, hspPaymentId: string, payTxHash?: string) =>
        send("confirmHsp", [paymentRef(paymentId), hspPaymentId, payTxHash && /^0x[0-9a-fA-F]{64}$/.test(payTxHash) ? payTxHash : "0x" + "0".repeat(64)]),
    };
  }

  /** simulate로 revert 이유를 먼저 잡고, 보낸 뒤 영수증의 이벤트까지 돌려준다 */
  private async send(wallet: Wallet, functionName: string, args: readonly unknown[]): Promise<VaultTx> {
    try {
      const { request } = await this.o.publicClient.simulateContract({
        address: this.o.address,
        abi: agentVaultAbi,
        functionName: functionName as "grant",
        args: args as never,
        account: wallet.account,
      });
      const hash = await wallet.writeContract(request as never);
      const rc = await this.o.publicClient.waitForTransactionReceipt({ hash });
      if (rc.status !== "success") throw new VaultRevert("reverted");
      const events = rc.logs.filter((l) => l.address.toLowerCase() === this.o.address.toLowerCase()).map((l) => this.decode(l)).filter((x): x is VaultEvent => !!x);
      const r: VaultTx = { tx_hash: hash, block: Number(rc.blockNumber), events };
      if (this.o.explorerTx) r.explorer_url = this.o.explorerTx + hash;
      return r;
    } catch (e) {
      throw asRevert(e);
    }
  }
}

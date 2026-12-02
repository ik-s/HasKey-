// EvidenceRegistry viem client. 결제 판단 증거의 해시를 한 번만 기록하고, 나중에 원본과 대조한다.
// 증거 ID·결제 참조는 문자열을 keccak256(utf8)로 바꾼 bytes32 (금고의 paymentRef와 같은 방식).
// 해시는 32바이트면 무엇이든 된다 (keccak256·sha256). 원본 데이터와 해시 계산은 오프체인 몫.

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
import { evidenceRegistryAbi } from "./evidence-artifact.js";
import { paymentRef, VaultRevert } from "./vault.js";

export { evidenceRegistryAbi, evidenceRegistryBytecode } from "./evidence-artifact.js";

const BYTES32 = /^0x[0-9a-fA-F]{64}$/;

/** "EV-PAY-001-decision" 같은 문자열 ID → bytes32. 이미 bytes32면 그대로 */
export function evidenceId(id: string): Hex {
  return BYTES32.test(id) ? (id as Hex) : keccak256(stringToHex(id));
}

/** 오프체인 증거 원문(문자열·바이트)의 keccak256. 다른 해시를 써도 된다 */
export function hashEvidence(data: string | Uint8Array): Hex {
  return keccak256(typeof data === "string" ? stringToHex(data) : data);
}

const ref = (paymentId: string | undefined): Hex =>
  !paymentId ? (("0x" + "0".repeat(64)) as Hex) : BYTES32.test(paymentId) ? (paymentId as Hex) : paymentRef(paymentId);

export interface EvidenceRecord {
  evidence_id: string;
  hash: string;
  payment_ref?: string;
  registrar: string;
  registered_at: number;
  kind: string;
}

export interface EvidenceTx {
  tx_hash: string;
  block: number;
  explorer_url?: string;
  evidence_id: string;
}

export type EvidenceEvent =
  | { name: "RegistrarSet"; registrar: string; allowed: boolean }
  | { name: "EvidenceRegistered"; evidence_id: string; payment_ref?: string; registrar: string; hash: string; kind: string };

type Wallet = WalletClient<Transport, Chain | undefined, Account>;

export interface ViemEvidenceOptions {
  address: Address;
  publicClient: PublicClient<Transport, Chain | undefined>;
  /** 등록 키 (registrar). 없으면 읽기만 */
  wallet?: Wallet;
  explorerTx?: string;
  fromBlock?: bigint;
}

function asRevert(e: unknown): unknown {
  if (!(e instanceof Error)) return e;
  const r = (e as Partial<BaseError>).walk?.((x) => (x as Error).name === "ContractFunctionRevertedError") as ContractFunctionRevertedError | undefined;
  if (r?.data?.errorName) return new VaultRevert(r.data.errorName, r.data.args ?? []);
  for (let c: unknown = e; c && typeof c === "object"; c = (c as { cause?: unknown }).cause) {
    const data = (c as { data?: unknown }).data;
    const hex = typeof data === "string" ? data : typeof (data as { data?: unknown })?.data === "string" ? (data as { data: string }).data : undefined;
    if (hex?.startsWith("0x")) {
      try {
        const d = decodeErrorResult({ abi: evidenceRegistryAbi, data: hex as Hex });
        return new VaultRevert(d.errorName, (d.args ?? []) as readonly unknown[]);
      } catch {
        /* not ours */
      }
    }
  }
  return e;
}

const ZERO = /^0x0+$/;

export class ViemEvidence {
  constructor(readonly o: ViemEvidenceOptions) {}

  get address() {
    return this.o.address;
  }

  private read<T>(functionName: string, args: readonly unknown[] = []): Promise<T> {
    return this.o.publicClient.readContract({ address: this.o.address, abi: evidenceRegistryAbi, functionName: functionName as "owner", args: args as never }) as Promise<T>;
  }

  async info() {
    const [owner, count] = await Promise.all([this.read<Address>("owner"), this.read<bigint>("count")]);
    return { owner, count: Number(count) };
  }

  isRegistrar(address: string) {
    return this.read<boolean>("isRegistrar", [address as Address]);
  }

  async get(id: string): Promise<EvidenceRecord | undefined> {
    const eid = evidenceId(id);
    if (!(await this.read<boolean>("exists", [eid]))) return undefined;
    const e = await this.read<{ hash: Hex; paymentRef: Hex; registrar: Address; registeredAt: bigint; kind: string }>("get", [eid]);
    return {
      evidence_id: eid,
      hash: e.hash,
      payment_ref: ZERO.test(e.paymentRef) ? undefined : e.paymentRef,
      registrar: e.registrar,
      registered_at: Number(e.registeredAt),
      kind: e.kind,
    };
  }

  /** 오프체인 원본에서 다시 계산한 해시가 체인 기록과 같은지 */
  verify(id: string, hash: string): Promise<boolean> {
    return this.read<boolean>("verify", [evidenceId(id), hash as Hex]);
  }

  /** 결제 ID(또는 paymentRef bytes32)에 연결된 증거 ID들 */
  evidenceOf(paymentId: string): Promise<readonly Hex[]> {
    return this.read<readonly Hex[]>("evidenceOf", [ref(paymentId)]);
  }

  /** 등록 키로 증거 하나 기록. 같은 ID를 다시 쓰면 AlreadyRegistered로 revert */
  async register(r: { id: string; hash: string; paymentId?: string; kind: string }): Promise<EvidenceTx> {
    const w = this.o.wallet;
    if (!w) throw new Error("등록 키 없음 (EVIDENCE_REGISTRAR_KEY)");
    const eid = evidenceId(r.id);
    try {
      const { request } = await this.o.publicClient.simulateContract({
        address: this.o.address,
        abi: evidenceRegistryAbi,
        functionName: "register",
        args: [eid, r.hash as Hex, ref(r.paymentId), r.kind],
        account: w.account,
      });
      const hash = await w.writeContract(request as never);
      const rc = await this.o.publicClient.waitForTransactionReceipt({ hash });
      if (rc.status !== "success") throw new VaultRevert("reverted");
      const out: EvidenceTx = { tx_hash: hash, block: Number(rc.blockNumber), evidence_id: eid };
      if (this.o.explorerTx) out.explorer_url = this.o.explorerTx + hash;
      return out;
    } catch (e) {
      throw asRevert(e);
    }
  }

  decode(l: Pick<Log, "data" | "topics">): EvidenceEvent | undefined {
    let d;
    try {
      d = decodeEventLog({ abi: evidenceRegistryAbi, data: l.data, topics: l.topics as [Hex, ...Hex[]] });
    } catch {
      return undefined;
    }
    const a = d.args as Record<string, unknown>;
    if (d.eventName === "RegistrarSet") return { name: "RegistrarSet", registrar: a.registrar as string, allowed: a.allowed as boolean };
    if (d.eventName === "EvidenceRegistered") {
      const pr = a.paymentRef as string;
      return { name: "EvidenceRegistered", evidence_id: a.evidenceId as string, payment_ref: ZERO.test(pr) ? undefined : pr, registrar: a.registrar as string, hash: a.hash as string, kind: a.kind as string };
    }
    return undefined;
  }

  /** 등록 이벤트 전부 (오래된 순) */
  async events(): Promise<Array<EvidenceEvent & { tx_hash: string; block: number; explorer_url?: string }>> {
    const logs = await this.o.publicClient.getLogs({ address: this.o.address, fromBlock: this.o.fromBlock ?? 0n, toBlock: "latest" });
    return logs.flatMap((l) => {
      const e = this.decode(l);
      if (!e) return [];
      const tx = l.transactionHash!;
      return [{ ...e, tx_hash: tx, block: Number(l.blockNumber), ...(this.o.explorerTx ? { explorer_url: this.o.explorerTx + tx } : {}) }];
    });
  }
}

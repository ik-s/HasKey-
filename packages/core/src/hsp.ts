// HSP 데이터 → 판정 입력. 서명 직전 판정은 "에이전트가 말한 것"이 아니라 HSP가 서명하라고 내준 데이터로 한다.

import type { Eip712TypedData, HspPrepared } from "./ports.js";
import type { Amount } from "./amount.js";

/** 결제 한 다리: 누구에게 무엇을 얼마 */
export interface Leg {
  dir: "pay" | "receive";
  asset: string;
  amount: Amount;
  to: string;
}

/** 최소 단위 정수 문자열 → 10진 문자열 ("800000", 6 → "0.8") */
export function fromRaw(raw: string, decimals: number): string {
  if (!/^\d+$/.test(raw)) throw new Error(`원시 금액 형식 오류: ${raw}`);
  const s = raw.replace(/^0+(?=\d)/, "").padStart(decimals + 1, "0");
  if (decimals === 0) return s;
  const out = `${s.slice(0, -decimals)}.${s.slice(-decimals)}`.replace(/\.?0+$/, "");
  return out === "" ? "0" : out;
}

/** 10진 문자열 → 최소 단위 정수 문자열 ("0.8", 6 → "800000") */
export function toRaw(amount: string, decimals: number): string {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(amount);
  if (!m) throw new Error(`금액 형식 오류: ${amount}`);
  const frac = m[2] ?? "";
  if (frac.length > decimals) throw new Error(`소수 자리 초과: ${amount} (${decimals})`);
  return (BigInt(m[1]! + frac.padEnd(decimals, "0"))).toString();
}

export interface TypedDataFacts {
  /** 실제로 돈을 받는 주소 */
  to?: string;
  from?: string;
  value?: string;
  /** 토큰 컨트랙트 */
  token: string;
  chainId: number;
}

/** EIP-3009 TransferWithAuthorization / Permit2 PermitTransferFrom 에서 받는 사람·금액을 꺼낸다 */
export function typedDataFacts(td: Eip712TypedData): TypedDataFacts {
  const m = td.message as Record<string, unknown>;
  const str = (x: unknown) => (typeof x === "string" || typeof x === "number" || typeof x === "bigint" ? String(x) : undefined);
  const facts: TypedDataFacts = { token: td.domain.verifyingContract, chainId: Number(td.domain.chainId) };
  if (td.primaryType === "TransferWithAuthorization") {
    const to = str(m.to), from = str(m.from), value = str(m.value);
    if (to) facts.to = to;
    if (from) facts.from = from;
    if (value) facts.value = value;
  } else if (td.primaryType === "PermitTransferFrom") {
    const permitted = m.permitted as Record<string, unknown> | undefined;
    const value = str(permitted?.amount);
    const token = str(permitted?.token);
    if (value) facts.value = value;
    if (token) facts.token = token;
    // permit2의 spender는 게이트웨이라 받는 사람이 아님 → to는 prepared.pay_to로 본다
  }
  return facts;
}

/**
 * 서명할 데이터에서 pay 다리를 만든다. 금액은 typed data의 value(없으면 token_total_raw),
 * 받는 사람은 typed data의 to(없으면 prepared.pay_to). 둘이 다르면 더 의심스러운 쪽(typed data)을 쓴다.
 */
export function legFromPrepared(p: HspPrepared, token: { symbol: string; decimals: number }): Leg {
  const f = typedDataFacts(p.typed_data);
  const raw = f.value ?? p.token_total_raw;
  return { dir: "pay", asset: token.symbol, amount: fromRaw(raw, token.decimals), to: f.to ?? p.pay_to };
}

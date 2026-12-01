import { describe, expect, it } from "vitest";
import { AmountError, addAmount, cmpAmount, isAmount } from "./amount.js";

describe("amount", () => {
  it("형식", () => {
    for (const ok of ["0", "800", "0.25", "1000.000001"]) expect(isAmount(ok)).toBe(true);
    for (const bad of ["", "-1", "01", "1.", ".5", "8e2", "1,000", " 1"]) expect(isAmount(bad)).toBe(false);
  });
  it("비교: 끝자리 0은 같은 값", () => {
    expect(cmpAmount("800", "800.00")).toBe(0);
    expect(cmpAmount("0.1", "0.09")).toBe(1);
    expect(cmpAmount("999.999999", "1000")).toBe(-1);
  });
  it("덧셈은 정확하다", () => {
    expect(addAmount("0.1", "0.2")).toBe("0.3");
    expect(addAmount("5.5", "4.5")).toBe("10");
    expect(addAmount("2500", "1000")).toBe("3500");
    expect(addAmount("0", "0.000001")).toBe("0.000001");
  });
  it("잘못된 값은 오류", () => {
    expect(() => cmpAmount("1", "abc")).toThrow(AmountError);
  });
});

import { fromRaw, legFromPrepared, toRaw } from "./hsp.js";

describe("HSP 원시 금액", () => {
  it("raw ↔ 10진", () => {
    expect(fromRaw("800000", 6)).toBe("0.8");
    expect(fromRaw("1000000", 6)).toBe("1");
    expect(fromRaw("1", 6)).toBe("0.000001");
    expect(toRaw("0.8", 6)).toBe("800000");
    expect(toRaw("800", 6)).toBe("800000000");
    expect(() => toRaw("0.0000001", 6)).toThrow(/소수 자리/);
  });
  it("typed data의 to·value가 prepared.pay_to·token_total_raw보다 우선", () => {
    const leg = legFromPrepared(
      {
        flow_id: "f",
        pay_to: "0xSupplier",
        payer: "0xBuyer",
        token_total_raw: "800000",
        typed_data: {
          domain: { chainId: 11155111, verifyingContract: "0xUSDC" },
          types: {},
          primaryType: "TransferWithAuthorization",
          message: { from: "0xBuyer", to: "0xEvil", value: "900000" },
        },
        finalize: { payment_payload: {}, payment_mandate_contents: {}, cart_hash: "h" },
      },
      { symbol: "USDC", decimals: 6 },
    );
    expect(leg).toEqual({ dir: "pay", asset: "USDC", amount: "0.9", to: "0xEvil" });
  });
});

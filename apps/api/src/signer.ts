import { privateKeyToAccount } from "viem/accounts";
import type { Hex } from "viem";
import type { Eip712TypedData, TypedDataSigner } from "@offchase/core";

/** 개인키로 EIP-712 서명기를 만든다. 키는 서버 환경변수에서만 읽는다. */
export function keySigner(privateKey: string): TypedDataSigner {
  const acct = privateKeyToAccount(privateKey as Hex);
  return {
    address: acct.address,
    signTypedData: (td: Eip712TypedData) =>
      acct.signTypedData({
        domain: { ...td.domain, chainId: Number(td.domain.chainId), verifyingContract: td.domain.verifyingContract as Hex },
        types: td.types,
        primaryType: td.primaryType,
        message: td.message,
      } as Parameters<typeof acct.signTypedData>[0]),
  };
}

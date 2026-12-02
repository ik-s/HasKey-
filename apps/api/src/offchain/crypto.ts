import { keccak256, recoverMessageAddress, stringToHex, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sameAddress } from "@offchase/core";

// Only JSON data validated by the record schemas may enter the evidence hash.
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    return "{" + Object.keys(obj).sort().map(key => JSON.stringify(key) + ":" + canonical(obj[key])).join(",") + "}";
  }
  if (value === undefined || (typeof value === "number" && !Number.isFinite(value))) throw new Error("Non-JSON value");
  return JSON.stringify(value);
}

export function termsHash(body: unknown): Hex {
  return keccak256(stringToHex(canonical(body)));
}
export interface Signed<T> { body: T; signer: string; signature: Hex }
export async function sign<T>(key: Hex, body: T): Promise<Signed<T>> {
  const account = privateKeyToAccount(key);
  return { body, signer: account.address, signature: await account.signMessage({ message: { raw: termsHash(body) } }) };
}
export async function verifySigned<T>(record: Signed<T>, expected: string): Promise<boolean> {
  try {
    const address = await recoverMessageAddress({ message: { raw: termsHash(record.body) }, signature: record.signature });
    return sameAddress(expected, address) && sameAddress(record.signer, address);
  } catch { return false; }
}

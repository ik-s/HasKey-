// 데모 키의 주소와 HashKey Chain 잔액을 보여 준다 (키 값은 출력하지 않음).
//   ADMIN_ADDRESS=<MetaMask 주소> pnpm --filter @offchase/hashkey-vault run keys:addresses
import { execFileSync } from "node:child_process";
import { createPublicClient, formatEther, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { network } from "./networks.js";

const net = network();
const pub = createPublicClient({ transport: http(net.rpc) });
const admin = process.env.ADMIN_ADDRESS?.toLowerCase();
const names = ["DEPLOYER_PRIVATE_KEY", "BUYER_AGENT_KEY", "BUYER_AGENT_KEY_2", "SUPPLIER_AGENT_KEY", "ADMIN_PRIVATE_KEY", "VERIFIER_KEY"];
console.log(`${net.label} (${net.chainId})`);
for (const n of names) {
  let k: string;
  try {
    k = execFileSync("security", ["find-generic-password", "-a", process.env.USER!, "-s", `HASHKEY_${n}`, "-w"], { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    console.log(`✗ HASHKEY_${n} 없음`);
    continue;
  }
  const a = privateKeyToAccount(k as Hex).address;
  const clash = admin && a.toLowerCase() === admin ? "  ← MetaMask 관리자와 같음!" : "";
  console.log(`  HASHKEY_${n.padEnd(22)} ${a}  ${formatEther(await pub.getBalance({ address: a }))} HSK${clash}`);
}
if (process.env.ADMIN_ADDRESS) {
  const a = process.env.ADMIN_ADDRESS as Hex;
  console.log(`  MetaMask 관리자${" ".repeat(17)} ${a}  ${formatEther(await pub.getBalance({ address: a }))} HSK · tx ${await pub.getTransactionCount({ address: a })}건`);
}

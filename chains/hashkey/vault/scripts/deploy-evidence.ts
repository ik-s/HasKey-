// EvidenceRegistry 배포 (viem). 비밀 키는 환경변수로만, 출력하지 않는다.
//   NETWORK=hsk_testnet DEPLOYER_PRIVATE_KEY=... ADMIN_ADDRESS=<MetaMask 주소> VERIFIER_KEY=... pnpm --filter @offchase/hashkey-vault run deploy:evidence
// owner = ADMIN_ADDRESS (등록 키 추가·삭제). 등록 키 = VERIFIER_KEY 주소, REGISTRARS(쉼표 구분 주소)로 더 넣을 수 있다.
// VERIFIER_KEY 주소에 HSK 가스가 GAS_TOPUP(기본 0.02)보다 적으면 채워 준다.
// 결과(주소·tx, 비밀 아님)는 deployments/<network>-evidence.json.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createPublicClient, createWalletClient, defineChain, formatEther, http, isAddress, parseEther, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { evidenceRegistryAbi, evidenceRegistryBytecode } from "../src/evidence-artifact.js";
import { network } from "./networks.js";

const env = new Proxy(process.env, { get: (t, k: string) => t[`HASHKEY_${k}`] ?? t[k] });
const net = network();
const key = env.DEPLOYER_PRIVATE_KEY as Hex | undefined;
if (!key) throw new Error("DEPLOYER_PRIVATE_KEY 필요 (키체인에서 꺼내 넣기)");
const admin = env.ADMIN_ADDRESS as Address | undefined;
if (!admin || !isAddress(admin)) throw new Error("ADMIN_ADDRESS (MetaMask 관리자 주소) 필요");

const verifier = env.VERIFIER_KEY ? privateKeyToAccount(env.VERIFIER_KEY as Hex).address : undefined;
const extra = (env.REGISTRARS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
for (const a of extra) if (!isAddress(a)) throw new Error(`REGISTRARS 주소 오류: ${a}`);
const registrars = [...new Set([...(verifier ? [verifier] : []), ...extra])] as Address[];
if (!registrars.length) throw new Error("등록 키가 없음 (VERIFIER_KEY 또는 REGISTRARS)");

const chain = defineChain({ id: net.chainId, name: net.label, nativeCurrency: { name: "HSK", symbol: "HSK", decimals: 18 }, rpcUrls: { default: { http: [net.rpc] } } });
const account = privateKeyToAccount(key);
const pub = createPublicClient({ chain, transport: http(net.rpc) });
const wallet = createWalletClient({ chain, transport: http(net.rpc), account });

if ((await pub.getChainId()) !== net.chainId) throw new Error(`RPC 체인이 ${net.name}가 아님`);
console.log(`${net.label} (${net.chainId}) · 배포자 ${account.address} · ${formatEther(await pub.getBalance({ address: account.address }))} HSK`);
console.log(`owner ${admin} · 등록 키 ${registrars.join(", ")}`);

const wait = async (hash: Hex, what: string) => {
  const rc = await pub.waitForTransactionReceipt({ hash });
  if (rc.status !== "success") throw new Error(`${what} 실패 ${net.explorerTx}${hash}`);
  console.log(`✓ ${what} ${net.explorerTx}${hash}`);
  return rc;
};

const tx = await wallet.deployContract({ abi: evidenceRegistryAbi, bytecode: evidenceRegistryBytecode, args: [admin, registrars] });
const rc = await wait(tx, "EvidenceRegistry 배포");
const address = rc.contractAddress!;

const topup = parseEther(env.GAS_TOPUP ?? "0.02");
if (verifier) {
  const b = await pub.getBalance({ address: verifier });
  if (b < topup) await wait(await wallet.sendTransaction({ to: verifier, value: topup - b }), `VERIFIER_KEY 주소 ${verifier}에 가스 ${formatEther(topup - b)} HSK`);
}

const out = {
  contract: "EvidenceRegistry",
  network: net.name,
  chain_id: net.chainId,
  address,
  owner: admin,
  registrars,
  tx_hash: tx,
  block: Number(rc.blockNumber),
  deployer: account.address,
  deployed_at: new Date().toISOString(),
  explorer: `${net.explorerTx}${tx}`,
};
const dir = join(import.meta.dirname, "..", "..", "deployments");
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, `${net.name}-evidence.json`), JSON.stringify(out, null, 2) + "\n");
console.log(`\nEvidenceRegistry ${address} (블록 ${out.block}) → deployments/${net.name}-evidence.json`);
console.log(`서버: EVIDENCE_REGISTRY_ADDRESS=${address} EVIDENCE_REGISTRY_FROM_BLOCK=${out.block}`);

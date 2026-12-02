// 회사 금고(AgentVault) 배포 (forge 없이 viem). 비밀 키는 환경변수로만, 출력하지 않는다.
//   NETWORK=hsk_testnet DEPLOYER_PRIVATE_KEY=... ADMIN_ADDRESS=<MetaMask 주소> pnpm --filter @offchase/hashkey-vault run deploy
// 선택: TOKEN_ADDRESS (없으면 TestUSDC를 새로 배포하고 금고에 FUND만큼 발행), FUND (기본 100), COMPANY (기본 커피의 신),
//       BUYER_AGENT_KEY·BUYER_AGENT_KEY_2·ADMIN_PRIVATE_KEY → 각 주소에 HSK 가스가 GAS_TOPUP(기본 0.02)보다 적으면 채워 줌
//       메인넷: NETWORK=hsk_mainnet CONFIRM=mainnet (TOKEN_ADDRESS 필수)
// 결과(주소·tx, 비밀 아님)는 deployments/<network>-vault.json.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createPublicClient, createWalletClient, defineChain, formatEther, http, parseEther, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { agentVaultAbi, agentVaultBytecode, testUsdcAbi, testUsdcBytecode } from "../src/vault-artifact.js";
import { network } from "./networks.js";

// 키체인 이름은 HASHKEY_ 접두어. HASHKEY_X 가 있으면 X 대신 쓴다
const env = new Proxy(process.env, { get: (t, k: string) => t[`HASHKEY_${k}`] ?? t[k] });
const net = network();
const key = env.DEPLOYER_PRIVATE_KEY as Hex | undefined;
if (!key) throw new Error("DEPLOYER_PRIVATE_KEY 필요 (키체인에서 꺼내 넣기)");
if (net.name === "hsk_mainnet" && (env.CONFIRM !== "mainnet" || !env.TOKEN_ADDRESS)) throw new Error("메인넷은 CONFIRM=mainnet과 TOKEN_ADDRESS가 필요");

const chain = defineChain({ id: net.chainId, name: net.label, nativeCurrency: { name: "HSK", symbol: "HSK", decimals: 18 }, rpcUrls: { default: { http: [net.rpc] } } });
const account = privateKeyToAccount(key);
const pub = createPublicClient({ chain, transport: http(net.rpc) });
const wallet = createWalletClient({ chain, transport: http(net.rpc), account });
const admin = (env.ADMIN_ADDRESS ?? (env.ADMIN_PRIVATE_KEY ? privateKeyToAccount(env.ADMIN_PRIVATE_KEY as Hex).address : account.address)) as Address;

const got = await pub.getChainId();
if (got !== net.chainId) throw new Error(`RPC 체인 ${got} ≠ ${net.name} ${net.chainId}`);
const bal = await pub.getBalance({ address: account.address });
console.log(`${net.label} (${net.chainId}) · 배포자 ${account.address} · ${formatEther(bal)} HSK · 금고 관리자 ${admin}`);
if (bal === 0n) throw new Error("배포자 잔액 0. 테스트넷 HSK를 먼저 받기");

const wait = async (hash: Hex, what: string) => {
  const rc = await pub.waitForTransactionReceipt({ hash });
  if (rc.status !== "success") throw new Error(`${what} 실패 ${net.explorerTx}${hash}`);
  console.log(`✓ ${what} ${net.explorerTx}${hash}`);
  return rc;
};

let token = env.TOKEN_ADDRESS as Address | undefined;
let tokenTx: Hex | undefined;
if (!token) {
  tokenTx = await wallet.deployContract({ abi: testUsdcAbi, bytecode: testUsdcBytecode });
  token = (await wait(tokenTx, "TestUSDC 배포")).contractAddress!;
}
const company = env.COMPANY ?? "커피의 신";
const vaultTx = await wallet.deployContract({ abi: agentVaultAbi, bytecode: agentVaultBytecode, args: [admin, token, company] });
const rc = await wait(vaultTx, "AgentVault 배포");
const vault = rc.contractAddress!;
if (!env.TOKEN_ADDRESS) {
  const fund = BigInt(Math.round(Number(env.FUND ?? "100") * 1e6));
  await wait(await wallet.writeContract({ address: token, abi: testUsdcAbi, functionName: "mint", args: [vault, fund] }), `금고에 ${env.FUND ?? "100"} tUSDC 발행`);
}

// 가스: Agent 키(공격 시연도 이 키로 tx를 보냄), 서버 관리자 키, MetaMask 관리자 주소
const topup = parseEther(env.GAS_TOPUP ?? "0.02");
if (admin.toLowerCase() !== account.address.toLowerCase()) {
  const b = await pub.getBalance({ address: admin });
  if (b < topup) await wait(await wallet.sendTransaction({ to: admin, value: topup - b }), `관리자 ${admin}에 가스 ${formatEther(topup - b)} HSK`);
}
for (const k of ["BUYER_AGENT_KEY", "BUYER_AGENT_KEY_2", "ADMIN_PRIVATE_KEY"]) {
  if (!env[k]) continue;
  const a = privateKeyToAccount(env[k] as Hex).address;
  const b = await pub.getBalance({ address: a });
  if (b >= topup) continue;
  await wait(await wallet.sendTransaction({ to: a, value: topup - b }), `${k} 주소 ${a}에 가스 ${formatEther(topup - b)} HSK`);
}

const out = {
  contract: "AgentVault",
  network: net.name,
  chain_id: net.chainId,
  address: vault,
  token,
  admin,
  company,
  tx_hash: vaultTx,
  token_tx_hash: tokenTx,
  block: Number(rc.blockNumber),
  deployer: account.address,
  deployed_at: new Date().toISOString(),
  explorer: `${net.explorerTx}${vaultTx}`,
};
const dir = join(import.meta.dirname, "..", "..", "deployments");
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, `${net.name}-vault.json`), JSON.stringify(out, null, 2) + "\n");
console.log(`\nAgentVault ${vault} (블록 ${out.block}) → deployments/${net.name}-vault.json`);
console.log(`서버: VAULT_ADDRESS=${vault} VAULT_FROM_BLOCK=${out.block}`);

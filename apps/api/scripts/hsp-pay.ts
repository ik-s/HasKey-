// HSP 실결제 한 건 (Agentic Payment MCP). 구매 Agent 키가 직접 서명하고, 결과를 deployments/에 남긴다.
//   HSP_MERCHANT_NAME=<팀 이름> PAY_TO=<공급사 수취 주소> AMOUNT=1 \
//   BUYER_AGENT_KEY=$(키체인) pnpm --filter @offchase/api run hsp:pay
// 선택: HSP_MCP_URL (기본 QA 서버), HSP_CHAIN_ID (기본 11155111 Sepolia), HSP_COIN (기본 USDC), PAYMENT_ID (기본 PAY-HSP-<시각>)
//       VAULT_ADDRESS + VAULT_FROM_BLOCK: 결제 전 금고 authorizeExternal, 결제 후 confirmHsp (키에 금고 권한이 있어야 함)
// 키는 HASHKEY_ 접두어 이름도 받는다. 키 값은 출력하지 않는다.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createPublicClient, createWalletClient, defineChain, erc20Abi, formatUnits, http, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { typedDataFacts } from "@offchase/core";
import { McpHspGateway } from "@offchase/hsp-adapter";
import { ViemVault } from "@offchase/hashkey-vault";
import { keySigner } from "../src/signer.js";

const env = new Proxy(process.env, { get: (t, k: string) => t[`HASHKEY_${k}`] ?? t[k] });
const need = (k: string) => {
  const v = env[k];
  if (!v) throw new Error(`${k} 필요`);
  return v;
};

const key = need("BUYER_AGENT_KEY") as Hex;
const merchantName = need("HSP_MERCHANT_NAME");
const payTo = need("PAY_TO") as Address;
const amount = env.AMOUNT ?? "1";
const chainId = Number(env.HSP_CHAIN_ID ?? 11155111);
const paymentId = env.PAYMENT_ID ?? `PAY-HSP-${Date.now()}`;
const payer = privateKeyToAccount(key).address;

const hsp = new McpHspGateway({ url: env.HSP_MCP_URL ?? "https://mcp-qa.hashkeymerchant.com/", merchantName, chainId, coin: env.HSP_COIN ?? "USDC" });
await hsp.connect();
const tokens = await hsp.chainTokens();
const tk = tokens.find((t) => t.symbol === (env.HSP_COIN ?? "USDC") && t.protocol === "eip3009");
if (!tk) throw new Error(`체인 ${chainId}에 eip3009 ${env.HSP_COIN ?? "USDC"} 없음`);

// 잔액 확인 (Sepolia·HashKey 테스트넷 공개 RPC)
const RPC: Record<number, string> = { 11155111: "https://ethereum-sepolia-rpc.publicnode.com", 133: "https://testnet.hsk.xyz" };
const rpc = env.SETTLE_RPC_URL ?? RPC[chainId];
if (rpc) {
  const pub = createPublicClient({ transport: http(rpc) });
  const bal = await pub.readContract({ address: tk.address as Address, abi: erc20Abi, functionName: "balanceOf", args: [payer] });
  console.log(`결제 키 ${payer} · ${tk.symbol} 잔액 ${formatUnits(bal, tk.decimals)} (체인 ${chainId})`);
  if (bal < BigInt(Math.round(Number(amount) * 10 ** tk.decimals))) throw new Error("잔액 부족 (수수료 포함 금액은 prepare 단계에서 정해짐)");
}

// 선택: HashKey Chain 금고가 이 결제를 먼저 승인
let vault: ReturnType<ViemVault["as"]> | undefined;
if (env.VAULT_ADDRESS) {
  const chain = defineChain({ id: 133, name: "HashKey Chain Testnet", nativeCurrency: { name: "HSK", symbol: "HSK", decimals: 18 }, rpcUrls: { default: { http: [env.HSK_RPC_URL ?? "https://testnet.hsk.xyz"] } } });
  const publicClient = createPublicClient({ chain, transport: http() });
  const wallet = createWalletClient({ chain, transport: http(), account: privateKeyToAccount(key) });
  const v = new ViemVault({ address: env.VAULT_ADDRESS as Address, publicClient, wallets: { [payer]: wallet }, explorerTx: "https://testnet-explorer.hskchain.net/tx/", fromBlock: BigInt(env.VAULT_FROM_BLOCK ?? 0) });
  const reasons = await v.check(payTo, amount, paymentId);
  if (reasons.length) throw new Error(`금고 check 거절: ${reasons.join(", ")} (결제하지 않음)`);
  vault = v.as(payer);
  const r = await vault.authorizeExternal(payTo, amount, paymentId, chainId);
  if (r.events[0]?.name !== "ExternalAuthorized") throw new Error(`금고 승인 실패 ${r.explorer_url}`);
  console.log(`✓ 금고 승인 ${r.explorer_url}`);
}

const order = await hsp.createOrder({ cart_id: paymentId, pay_to: payTo, amount, description: `${paymentId} 생두 대금` });
console.log(`✓ 주문 flow ${order.flow_id} · request ${order.payment_request_id}`);
const prepared = await hsp.preparePayment(order.flow_id, payer);
// 서명 직전 판정: HSP가 내준 서명 데이터의 받는 사람·토큰·보내는 사람이 우리가 의도한 값인지
const f = typedDataFacts(prepared.typed_data);
if (f.to?.toLowerCase() !== payTo.toLowerCase()) throw new Error(`서명 데이터의 받는 주소 ${f.to} ≠ ${payTo}`);
if (f.from?.toLowerCase() !== payer.toLowerCase()) throw new Error(`서명 데이터의 보내는 주소 ${f.from} ≠ ${payer}`);
if (f.token.toLowerCase() !== tk.address.toLowerCase()) throw new Error(`서명 데이터 토큰 ${f.token} ≠ ${tk.address}`);
console.log(`서명 데이터 확인: ${payer} → ${payTo} · ${formatUnits(BigInt(prepared.token_total_raw), tk.decimals)} ${tk.symbol}`);
const signature = await keySigner(key).signTypedData(prepared.typed_data);
const sent = await hsp.finalizeAndSubmit(prepared, signature);
console.log(`✓ 제출 ${sent.hsp_status}`);

let last = await hsp.queryPayment(order.flow_id, sent.payment_request_id);
for (let i = 0; i < 40 && last.status === "PENDING"; i++) {
  await new Promise((r) => setTimeout(r, 6000));
  last = await hsp.queryPayment(order.flow_id, sent.payment_request_id);
  console.log(`  ${last.hsp_status}${last.tx_hash ? ` · tx ${last.tx_hash}` : ""}`);
}
await hsp.close();
console.log(`결과 ${last.hsp_status} · attribution_verified ${last.attribution_verified}`);

let confirmTx: string | undefined;
if (vault && (last.status === "SAFE" || last.status === "FINALIZED")) {
  const r = await vault.confirmHsp(paymentId, sent.payment_request_id, last.tx_hash);
  confirmTx = r.explorer_url;
  console.log(`✓ 금고에 HSP 결제 ID 기록 ${confirmTx}`);
}

const explorer: Record<number, string> = { 11155111: "https://sepolia.etherscan.io/tx/", 133: "https://testnet-explorer.hskchain.net/tx/" };
const out = {
  payment_id: paymentId,
  chain_id: chainId,
  token: tk.address,
  payer,
  pay_to: payTo,
  amount,
  token_total_raw: prepared.token_total_raw,
  flow_id: order.flow_id,
  payment_request_id: sent.payment_request_id,
  hsp_status: last.hsp_status,
  attribution_verified: last.attribution_verified,
  tx_hash: last.tx_hash,
  tx_url: last.tx_hash ? (explorer[chainId] ?? "") + last.tx_hash : undefined,
  vault_confirm_tx: confirmTx,
  at: new Date().toISOString(),
};
const dir = join(import.meta.dirname, "..", "..", "..", "chains", "hashkey", "deployments");
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, `hsp-payment-${paymentId}.json`), JSON.stringify(out, null, 2) + "\n");
console.log(`→ chains/hashkey/deployments/hsp-payment-${paymentId}.json`);

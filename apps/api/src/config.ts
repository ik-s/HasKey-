// 환경변수 → 앱 조립. 비밀값(개인키)은 환경변수로만 받고 로그에 찍지 않는다.
//
// MODE=mock (기본)  프로세스 안 ganache에 실제 금고를 배포하고 목 HSP로 끝까지. 관리자 키도 서버에 (MetaMask 불필요).
// MODE=live         HashKey Chain의 AgentVault. 관리자는 MetaMask(ADMIN_PRIVATE_KEY를 주면 서버가 대신 서명).
//
// live 필수: HSK_RPC_URL, HSK_CHAIN_ID, VAULT_ADDRESS,
//            BUYER_AGENT_KEY (구매 Agent v1 = 탈취되는 키), BUYER_AGENT_KEY_2 (교체용 v2),
//            SUPPLIER_AGENT_KEY (공급 Agent), SUPPLIER_PAYEE (공급사 수취 주소), ATTACKER_ADDRESS (공격자 지갑)
// live 선택: ADMIN_PRIVATE_KEY (없으면 MetaMask), VAULT_FROM_BLOCK, EXPLORER_URL (예: https://testnet-explorer.hskchain.net),
//            NETWORK_LABEL, HSP_MODE(mock|mcp, 기본 mock), HSP_MCP_URL, HSP_MERCHANT_NAME, HSP_CHAIN_ID, HSP_COIN, POLL_MS(15000),
//            TRADE_QTY, TRADE_UNIT_PRICE, LIMIT_PER_PAYMENT, LIMIT_DAILY, LIMIT_TOTAL, ATTACK_AMOUNT
//   HSP는 따로 Sepolia(HSP_CHAIN_ID, 기본 11155111)에서 정산한다. 금고(HashKey Chain)는 결제마다 authorizeExternal로
//   같은 규칙(허용 거래처·한도·만료·자동 동결)을 적용해 승인·기록하고, 확정 뒤 confirmHsp로 HSP 결제 ID를 남긴다.
//   구매 Agent 키의 Sepolia USDC 잔액은 결제 한 건 금액만 두는 것을 전제로 한다 (키를 털려도 잃는 건 그 한 건).
//   HSP_EXPLORER_TX (기본 https://sepolia.etherscan.io/tx/)
// 공통: PORT(8790), CORS_ORIGIN(*), DEMO_STEP_MS(400)

import { createPublicClient, createWalletClient, defineChain, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { ViemVault } from "@offchase/hashkey-vault";
import { ViemEvidence } from "@offchase/hashkey-vault/evidence";
import { registryAdapter } from "./offchain/registry.js";
import { address } from "./offchain/records.js";
import { McpHspGateway } from "@offchase/hsp-adapter";
import type { HspGateway } from "@offchase/core";
import { MOCK_USDC, MemoryHsp } from "./mock/hsp.js";
import { createMockTradeEngine } from "./trade/mock.js";
import { TradeEngine, type TradeConfig } from "./trade/engine.js";
import { createTradeHandler } from "./trade/server.js";

type Env = Record<string, string | undefined>;

function need(env: Env, ...keys: string[]): string {
  for (const k of keys) if (env[k]) return env[k]!;
  throw new Error(`환경변수 ${keys.join(" 또는 ")} 필요 (MODE=live)`);
}

function tradeFromEnv(env: Env): Partial<TradeConfig> {
  const t: Partial<TradeConfig> = {};
  if (env.TRADE_QTY) t.qty = Number(env.TRADE_QTY);
  if (env.TRADE_UNIT_PRICE) t.unitPrice = env.TRADE_UNIT_PRICE;
  if (env.LIMIT_PER_PAYMENT) t.maxPerPayment = env.LIMIT_PER_PAYMENT;
  if (env.LIMIT_DAILY) t.dailyCap = env.LIMIT_DAILY;
  if (env.LIMIT_TOTAL) t.totalCap = env.LIMIT_TOTAL;
  if (env.ATTACK_AMOUNT) t.attackAmount = env.ATTACK_AMOUNT;
  return t;
}

/** 키체인 이름은 HASHKEY_ 접두어를 쓴다. HASHKEY_X 가 있으면 X 대신 쓴다 */
export function hashkeyEnv(env: Record<string, string | undefined>): Record<string, string | undefined> {
  return new Proxy(env, { get: (t, k: string) => t[`HASHKEY_${k}`] ?? t[k] });
}

export async function createAppFromEnv(rawEnv: Env = process.env) {
  const env = hashkeyEnv(rawEnv);
  const mode = env.MODE ?? "mock";
  const stepDelayMs = Number(env.DEMO_STEP_MS ?? 400);
  const corsOrigin = env.CORS_ORIGIN;

  if (mode === "mock") {
    const m = await createMockTradeEngine({
      stepDelayMs, trade: tradeFromEnv(env), presetMockWorkspace: true,
      initialFund: env.MOCK_INITIAL_VAULT_USDC ?? "10000",
    });
    const handler = createTradeHandler({ engine: m.engine, ...(corsOrigin ? { corsOrigin } : {}), wallet: { chainId: 31337, chainName: "Mock chain" } });
    return { engine: m.engine, handler, mode, pollMs: 0, describe: "mock: in-process chain with a real AgentVault + mock HSP" };
  }
  if (mode !== "live") throw new Error(`MODE는 mock|live: ${mode}`);

  const rpc = need(env, "HSK_RPC_URL");
  const chainId = Number(need(env, "HSK_CHAIN_ID"));
  const chain = defineChain({ id: chainId, name: "HashKey Chain", nativeCurrency: { name: "HSK", symbol: "HSK", decimals: 18 }, rpcUrls: { default: { http: [rpc] } } });
  const transport = http(rpc);
  const publicClient = createPublicClient({ chain, transport });
  const explorer = env.EXPLORER_URL?.replace(/\/$/, "");
  const keys = {
    buyer1: need(env, "BUYER_AGENT_KEY") as Hex,
    buyer2: need(env, "BUYER_AGENT_KEY_2") as Hex,
    supplier: need(env, "SUPPLIER_AGENT_KEY") as Hex,
  };
  const signing = [keys.buyer1, keys.buyer2, ...(env.GUARDIAN_PRIVATE_KEY ? [env.GUARDIAN_PRIVATE_KEY as Hex] : []), ...(env.ADMIN_PRIVATE_KEY ? [env.ADMIN_PRIVATE_KEY as Hex] : [])];
  const wallets = Object.fromEntries(signing.map((k) => {
    const account = privateKeyToAccount(k);
    return [account.address, createWalletClient({ chain, transport, account })];
  }));
  const vault = new ViemVault({
    address: need(env, "VAULT_ADDRESS") as Hex,
    publicClient,
    wallets,
    ...(explorer ? { explorerTx: `${explorer}/tx/` } : {}),
    ...(env.VAULT_FROM_BLOCK ? { fromBlock: BigInt(env.VAULT_FROM_BLOCK) } : {}),
  });
  const info = await vault.info();
  const registrar = env.EVIDENCE_REGISTRAR_KEY ? privateKeyToAccount(env.EVIDENCE_REGISTRAR_KEY as Hex) : undefined;
  const registry = env.EVIDENCE_REGISTRY_ADDRESS ? registryAdapter(new ViemEvidence({
    address: address.parse(env.EVIDENCE_REGISTRY_ADDRESS) as Hex, publicClient,
    wallet: registrar ? createWalletClient({chain,transport,account:registrar}) : undefined,
    fromBlock: BigInt(env.EVIDENCE_REGISTRY_FROM_BLOCK ?? "0"),
    explorerTx: explorer ? `${explorer}/tx/` : undefined
  }),chainId) : undefined;

  const hspMode = (env.HSP_MODE ?? "mock") === "mcp" ? "mcp" : "mock";
  const settlementChain = Number(env.HSP_CHAIN_ID ?? 11155111);
  let settlementToken = MOCK_USDC;
  let hsp: HspGateway;
  if (hspMode === "mcp") {
    const g = new McpHspGateway({
      url: need(env, "HSP_MCP_URL"),
      merchantName: need(env, "HSP_MERCHANT_NAME"),
      chainId: settlementChain,
      ...(env.HSP_COIN ? { coin: env.HSP_COIN } : {}),
    });
    await g.connect();
    const token = (await g.chainTokens()).find(t => t.symbol === (env.HSP_COIN ?? "USDC") && t.protocol === "eip3009");
    if (!token || token.symbol !== "USDC" || token.decimals !== 6 ||
        env.HSP_TOKEN_ADDRESS?.toLowerCase() !== token.address.toLowerCase()) {
      await g.close();
      throw new Error("HSP chain config does not match the approved 6-decimal USDC token");
    }
    settlementToken = address.parse(token.address);
    hsp = g;
  } else {
    // HSP 없이: Sepolia HSP를 흉내 낸다 (토큰 이동 없음, 금고 승인·기록은 실제 HashKey Chain tx)
    hsp = new MemoryHsp({chainId:settlementChain,token:settlementToken});
  }

  const stamp = crypto.randomUUID();
  const engine = new TradeEngine({
    vault,
    policyKey: need(env,"POLICY_APPROVER_KEY") as Hex, writerKey: need(env,"EVIDENCE_WRITER_KEY") as Hex,
    settlementToken, registry,
    evidenceDir: env.EVIDENCE_DIR ?? ".haskey-evidence", vaultRpc:rpc, settlementRpc: env.HSP_READ_RPC,
    hsp,
    buyerKeys: [keys.buyer1, keys.buyer2],
    supplierKey: keys.supplier,
    supplierPayee: need(env, "SUPPLIER_PAYEE"),
    attackerWallet: need(env, "ATTACKER_ADDRESS"),
    info: { mode: "live", network: env.NETWORK_LABEL ?? `HashKey Chain ${chainId}`, hspMode, chainId, ...(explorer ? { explorerAddress: `${explorer}/address/` } : {}) },
    settle: { mode: "external", chainId: Number(env.HSP_CHAIN_ID ?? 11155111), label: Number(env.HSP_CHAIN_ID ?? 11155111) === 11155111 ? "Sepolia" : `chain ${env.HSP_CHAIN_ID}`, explorerTx: env.HSP_EXPLORER_TX ?? "https://sepolia.etherscan.io/tx/" },
    trade: { maxPerPayment: "2", dailyCap: "4", totalCap: "10", qty: 1, unitPrice: "1", attackAmount: "10", ...tradeFromEnv(env) },
    stepDelayMs,
    // 체인의 결제 참조(ref)는 지울 수 없으므로 서버를 켤 때마다 앞에 붙인다
    idPrefix: `${stamp}-`,
  });
  await engine.restoreBuyerAgent();
  const handler = createTradeHandler({
    engine,
    ...(corsOrigin ? { corsOrigin } : {}),
    wallet: { chainId, rpcUrl: rpc, chainName: env.NETWORK_LABEL ?? `HashKey Chain ${chainId}`, ...(explorer ? { explorer } : {}) },
  });
  return {
    engine,
    handler,
    mode,
    pollMs: Number(env.POLL_MS ?? 15_000),
    describe: `live AgentVault ${vault.address} on chain ${chainId}, admin ${info.owner} (${vault.hasKey(info.owner) ? "server key" : "MetaMask"}), HSP ${hspMode}`,
  };
}

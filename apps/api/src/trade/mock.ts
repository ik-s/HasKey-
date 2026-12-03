// 목 조립: 프로세스 안 ganache에 TestUSDC·금고를 실제로 배포하고, 목 HSP는 확정 때 ganache에서 토큰을 옮긴다.
// 관리자 키가 서버에 있으므로 MetaMask 없이 끝까지 돈다 (live에서는 관리자 = MetaMask).

import { createWalletClient, custom, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { foundry } from "viem/chains";
import { testUsdcAbi } from "@offchase/hashkey-vault";
import { createVaultTestChain, TEST_KEYS } from "@offchase/hashkey-vault/testchain";
import { MOCK_USDC, MemoryHsp } from "../mock/hsp.js";
import { TradeEngine, type TradeConfig } from "./engine.js";
import { registryAdapter } from "../offchain/registry.js";

export async function createMockChain(fund = "10000", settle: "fund" | "external" = "external") {
  const c = await createVaultTestChain({ fund, company: "커피의 신" });
  const registry = registryAdapter((await c.deployEvidence()).registrar,31337);
  await c.vault.as(c.accounts.admin).setGuardian(c.accounts.guardian);
  // external: HSP는 Sepolia USDC로 따로 정산 (목은 토큰을 옮기지 않음). fund: 금고와 같은 체인의 토큰으로
  if (settle === "external") return { ...c, registry, hsp: new MemoryHsp() };
  const hsp = new MemoryHsp({ token: c.token, chainId: 31337, symbol: "USDC" });
  hsp.onFinalize = async ({ payer, pay_to, raw }) => {
    // 실제 HSP 릴레이어 대신 지급인 키로 옮긴다 (목에서만, 키가 공개 테스트 키)
    const key = Object.values(TEST_KEYS).find((k) => privateKeyToAccount(k).address.toLowerCase() === payer.toLowerCase());
    if (!key) return undefined;
    const w = createWalletClient({ chain: foundry, transport: custom({ request: (a) => c.publicClient.request(a as never) }), account: privateKeyToAccount(key as Hex) });
    const hash = await w.writeContract({ address: c.token, abi: testUsdcAbi, functionName: "transfer", args: [pay_to as Hex, BigInt(raw)] });
    await c.publicClient.waitForTransactionReceipt({ hash });
    return hash;
  };
  return { ...c, registry, hsp };
}

export async function createMockTradeEngine(o: { stepDelayMs?: number; trade?: Partial<TradeConfig>; settle?: "fund" | "external"; initialFund?: string; presetMockWorkspace?: boolean } = {}) {
  const mode = o.settle ?? "external";
  const fund = o.initialFund ?? "10000";
  let chain = await createMockChain(fund, mode);
  const engine = new TradeEngine({
    vault: chain.vault,
    registry: chain.registry,
    hsp: chain.hsp,
    buyerKeys: [TEST_KEYS.buyerAgent, TEST_KEYS.buyerAgent2],
    policyKey: TEST_KEYS.admin, writerKey: ("0x" + "e2".repeat(32)) as Hex,
    settlementToken: mode === "external" ? MOCK_USDC : chain.token,
    supplierKey: TEST_KEYS.supplierAgent,
    supplierPayee: chain.accounts.supplier,
    attackerWallet: chain.accounts.attacker,
    info: { mode: "mock", network: "Mock chain (in-process) · no real funds", hspMode: "mock", chainId: 31337 },
    stepDelayMs: o.stepDelayMs ?? 0,
    presetMockWorkspace: o.presetMockWorkspace === true,
    settle: mode === "external" ? { mode: "external", chainId: 11155111, label: "Sepolia", explorerTx: "https://sepolia.etherscan.io/tx/" } : { mode: "fund" },
    ...(o.trade ? { trade: o.trade } : {}),
    mockDeposit: async (amount) => {
      const wallet = createWalletClient({
        chain: foundry, transport: custom({ request: (a) => chain.publicClient.request(a as never) }),
        account: privateKeyToAccount(TEST_KEYS.admin),
      });
      const hash = await wallet.writeContract({ address: chain.token, abi: testUsdcAbi, functionName: "mint", args: [chain.vault.address, amount] });
      const receipt = await chain.publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new Error("테스트 USDC 입금에 실패했습니다.");
    },
    resetChain: async () => {
      await chain.close();
      chain = await createMockChain(fund, mode);
      return { vault: chain.vault, hsp: chain.hsp, registry: chain.registry };
    },
  });
  await engine.prepareMockWorkspace();
  return { engine, chain: () => chain, close: () => chain.close() };
}

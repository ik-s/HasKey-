// 테스트·목 모드용 메모리 체인 (ganache, 프로세스 안). TestUSDC + 회사 금고 하나를 배포하고 금고에 자금을 넣는다.
// 실제 체인과 다른 점: 블록이 트랜잭션마다 즉시 생김.

import ganache from "ganache";
import { createPublicClient, createWalletClient, custom, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { foundry } from "viem/chains";
import { agentVaultAbi, agentVaultBytecode, testUsdcAbi, testUsdcBytecode } from "./vault-artifact.js";
import { ViemVault } from "./vault.js";
import { evidenceRegistryAbi, evidenceRegistryBytecode } from "./evidence-artifact.js";
import { ViemEvidence } from "./evidence.js";

export const TEST_KEYS = {
  admin: ("0x" + "a1".repeat(32)) as Hex, // 구매사 관리자 (실제로는 MetaMask)
  buyerAgent: ("0x" + "b1".repeat(32)) as Hex, // 구매 Agent 키 (탈취되는 키)
  buyerAgent2: ("0x" + "b2".repeat(32)) as Hex, // 교체용 새 구매 Agent 키
  supplier: ("0x" + "c1".repeat(32)) as Hex, // 공급사 수취 주소
  supplierAgent: ("0x" + "c2".repeat(32)) as Hex, // 공급 Agent 키
  attacker: ("0x" + "d1".repeat(32)) as Hex, // 공격자 주소
  guardian: ("0x" + "e1".repeat(32)) as Hex, // 감시 서비스
};

export async function createVaultTestChain(o: { fund?: string; company?: string } = {}) {
  const provider = ganache.provider({
    logging: { quiet: true },
    chain: { chainId: 31337, hardfork: "shanghai" },
    wallet: { accounts: Object.values(TEST_KEYS).map((secretKey) => ({ secretKey, balance: "0x56BC75E2D63100000" })) },
  });
  const transport = custom(provider);
  const publicClient = createPublicClient({ chain: foundry, transport, pollingInterval: 5 });
  const wallet = (k: Hex) => createWalletClient({ chain: foundry, transport, account: privateKeyToAccount(k) });
  const accounts = Object.fromEntries(Object.entries(TEST_KEYS).map(([n, k]) => [n, privateKeyToAccount(k).address])) as Record<keyof typeof TEST_KEYS, Address>;
  const admin = wallet(TEST_KEYS.admin);

  const t = await publicClient.waitForTransactionReceipt({ hash: await admin.deployContract({ abi: testUsdcAbi, bytecode: testUsdcBytecode }) });
  const token = t.contractAddress!;
  const v = await publicClient.waitForTransactionReceipt({
    hash: await admin.deployContract({ abi: agentVaultAbi, bytecode: agentVaultBytecode, args: [accounts.admin, token, o.company ?? "Bean Lab"] }),
  });
  const address = v.contractAddress!;
  const fund = BigInt(Math.round(Number(o.fund ?? "1000") * 1e6));
  await publicClient.waitForTransactionReceipt({ hash: await admin.writeContract({ address: token, abi: testUsdcAbi, functionName: "mint", args: [address, fund] }) });

  const vault = new ViemVault({
    address,
    publicClient,
    wallets: Object.fromEntries(Object.entries(TEST_KEYS).map(([n, k]) => [accounts[n as keyof typeof TEST_KEYS], wallet(k)])),
    explorerTx: "http://localhost/tx/",
  });
  const increaseTime = async (s: number) => {
    await provider.request({ method: "evm_increaseTime", params: [s] });
    await provider.request({ method: "evm_mine", params: [] });
  };
  /** EvidenceRegistry 배포. 관리자가 owner, 가디언 키가 등록 키 */
  const deployEvidence = async (registrars: Address[] = [accounts.guardian]) => {
    const rc = await publicClient.waitForTransactionReceipt({
      hash: await admin.deployContract({ abi: evidenceRegistryAbi, bytecode: evidenceRegistryBytecode, args: [accounts.admin, registrars] }),
    });
    const at = rc.contractAddress!;
    const client = (k: Hex) => new ViemEvidence({ address: at, publicClient, wallet: wallet(k), explorerTx: "http://localhost/tx/" });
    return { address: at, registrar: client(TEST_KEYS.guardian), client };
  };
  return { vault, address, token, accounts, keys: TEST_KEYS, publicClient, increaseTime, deployEvidence, close: () => provider.disconnect() };
}

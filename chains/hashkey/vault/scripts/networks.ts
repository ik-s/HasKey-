// HashKey Chain 네트워크 (foundry.toml과 같은 값)
export const NETWORKS = {
  hsk_testnet: { chainId: 133, rpc: "https://testnet.hsk.xyz", explorerTx: "https://testnet-explorer.hskchain.net/tx/", label: "HashKey Chain 테스트넷" },
  hsk_mainnet: { chainId: 177, rpc: "https://mainnet.hsk.xyz", explorerTx: "https://hsk.blockscout.com/tx/", label: "HashKey Chain 메인넷" },
} as const;
export type NetworkName = keyof typeof NETWORKS;

export function network(name = process.env.NETWORK ?? "hsk_testnet") {
  if (!(name in NETWORKS)) throw new Error(`NETWORK는 ${Object.keys(NETWORKS).join(" | ")}`);
  const n = NETWORKS[name as NetworkName];
  return { name: name as NetworkName, ...n, rpc: process.env.HSK_RPC_URL ?? n.rpc };
}

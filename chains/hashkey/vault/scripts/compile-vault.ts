// AgentVault.sol·TestUSDC.sol·EvidenceRegistry.sol을 solc-js(0.8.28, paris, optimizer 200 — foundry.toml과 같은 설정)로 컴파일해
// src/vault-artifact.ts, src/evidence-artifact.ts에 ABI·바이트코드를 쓴다. forge 없이도 클라이언트·테스트가 돌게 하려는 것.
//   pnpm --filter @offchase/hashkey-vault build:abi

import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const solc = require("solc") as { compile(input: string): string; version(): string };

const dir = join(import.meta.dirname, "..", "..", "contracts", "src");
const files = ["AgentVault.sol", "TestUSDC.sol", "EvidenceRegistry.sol"];
const input = {
  language: "Solidity",
  sources: Object.fromEntries(files.map((f) => [f, { content: readFileSync(join(dir, f), "utf8") }])),
  settings: {
    evmVersion: "paris",
    optimizer: { enabled: true, runs: 200 },
    outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } },
  },
};
const out = JSON.parse(solc.compile(JSON.stringify(input))) as {
  errors?: Array<{ severity: string; formattedMessage: string }>;
  contracts: Record<string, Record<string, { abi: unknown; evm: { bytecode: { object: string } } }>>;
};
const errs = (out.errors ?? []).filter((e) => e.severity === "error");
if (errs.length) {
  console.error(errs.map((e) => e.formattedMessage).join("\n"));
  process.exit(1);
}
const v = out.contracts["AgentVault.sol"]!["AgentVault"]!;
const t = out.contracts["TestUSDC.sol"]!["TestUSDC"]!;
const ts = `// 자동 생성 (scripts/compile-vault.ts, solc ${solc.version()}). 직접 고치지 말 것.
export const agentVaultAbi = ${JSON.stringify(v.abi, null, 2)} as const;

export const agentVaultBytecode = "0x${v.evm.bytecode.object}" as const;

export const testUsdcAbi = ${JSON.stringify(t.abi, null, 2)} as const;

export const testUsdcBytecode = "0x${t.evm.bytecode.object}" as const;
`;
writeFileSync(join(import.meta.dirname, "..", "src", "vault-artifact.ts"), ts);
const r = out.contracts["EvidenceRegistry.sol"]!["EvidenceRegistry"]!;
writeFileSync(
  join(import.meta.dirname, "..", "src", "evidence-artifact.ts"),
  `// 자동 생성 (scripts/compile-vault.ts, solc ${solc.version()}). 직접 고치지 말 것.
export const evidenceRegistryAbi = ${JSON.stringify(r.abi, null, 2)} as const;

export const evidenceRegistryBytecode = "0x${r.evm.bytecode.object}" as const;
`,
);
console.log("wrote src/evidence-artifact.ts", r.evm.bytecode.object.length / 2, "bytes");
console.log("wrote src/vault-artifact.ts", v.evm.bytecode.object.length / 2, "+", t.evm.bytecode.object.length / 2, "bytes");

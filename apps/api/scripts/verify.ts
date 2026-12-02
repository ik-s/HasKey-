import { readFile } from "node:fs/promises";
import { z } from "zod";
import { address } from "../src/offchain/records.js";
import { chainReaders } from "../src/offchain/readers.js";
import { verifyBundle } from "../src/offchain/verifier.js";
import { createPublicClient, http, type Hex } from "viem";
import { ViemEvidence } from "@offchase/hashkey-vault/evidence";
import { registryAdapter } from "../src/offchain/registry.js";

const [bundlePath,trustPath,pdfPath] = process.argv.slice(2);
if (!bundlePath || !trustPath) throw new Error("verify <bundle.json> <trusted-config.json> [original.pdf]");
const trust = z.object({buyer:address,supplier:address,authority:address,verifier:address,agents:z.record(address),vault:address,
  vaultChain:z.number().int().positive(), vaultRpc:z.string().url().optional(),settlementRpc:z.string().url().optional(),
  registry:z.object({address,chainId:z.number().int().positive(),rpc:z.string().url(),fromBlock:z.number().int().nonnegative().optional()}).strict().optional()}).strict()
  .parse(JSON.parse(await readFile(trustPath,"utf8")));
const config = trust.registry;
const registry = config && registryAdapter(new ViemEvidence({address:config.address as Hex,
  publicClient:createPublicClient({transport:http(config.rpc)}),fromBlock:BigInt(config.fromBlock ?? 0)}),config.chainId);
const report = await verifyBundle(JSON.parse(await readFile(bundlePath,"utf8")),trust,{...chainReaders(trust.vaultRpc,trust.settlementRpc),registry},
  pdfPath ? await readFile(pdfPath) : undefined);
console.log(JSON.stringify(report,null,2));
process.exitCode = report.status === "VERIFIED" ? 0 : 1;

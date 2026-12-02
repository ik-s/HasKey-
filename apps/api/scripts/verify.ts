import { readFile } from "node:fs/promises";
import { z } from "zod";
import { address } from "../src/offchain/records.js";
import { chainReaders } from "../src/offchain/readers.js";
import { verifyBundle } from "../src/offchain/verifier.js";

const [bundlePath,trustPath,pdfPath] = process.argv.slice(2);
if (!bundlePath || !trustPath) throw new Error("verify <bundle.json> <trusted-config.json> [original.pdf]");
const trust = z.object({buyer:address,supplier:address,authority:address,verifier:address,agents:z.record(address),vault:address,
  vaultChain:z.number().int().positive(), vaultRpc:z.string().url().optional(),settlementRpc:z.string().url().optional()}).strict()
  .parse(JSON.parse(await readFile(trustPath,"utf8")));
const report = await verifyBundle(JSON.parse(await readFile(bundlePath,"utf8")),trust,chainReaders(trust.vaultRpc,trust.settlementRpc),
  pdfPath ? await readFile(pdfPath) : undefined);
console.log(JSON.stringify(report,null,2));
process.exitCode = report.status === "VERIFIED" ? 0 : 1;

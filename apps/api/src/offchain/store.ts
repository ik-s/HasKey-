import { mkdir, mkdtemp, readFile, writeFile, link, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { Bundle, type Payload } from "./records.js";
import { sign, termsHash } from "./crypto.js";
import type { RegistryAdapter } from "./verifier.js";
import type { Hex } from "viem";
export class EvidenceStore {
  private readonly directory: Promise<string>;
  constructor(dir?: string) {
    this.directory = dir ? mkdir(dir,{recursive:true,mode:0o700}).then(() => dir) : mkdtemp(join(tmpdir(),"haskey-"));
  }
  private async path(id: string, ext: string) {
    if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error("Invalid evidence identifier");
    return join(await this.directory,id + ext);
  }
  async document(id: string, pdf: Buffer, analysis: unknown) {
    await writeFile(await this.path(id,".pdf"),pdf,{flag:"wx",mode:0o600});
    await writeFile(await this.path(id,".analysis.json"),JSON.stringify(analysis),{flag:"wx",mode:0o600});
  }
  async original(id: string) { return readFile(await this.path(id,".pdf")); }
  async load(id: string) { return Bundle.parse(JSON.parse(await readFile(await this.path(id,".json"),"utf8"))); }
  async append(payload: Payload, key: Hex, registry?: RegistryAdapter) {
    const hash = termsHash(payload);
    const { id, request } = payload;
    const paymentId = request.body.paymentId;
    let anchor: Bundle["anchor"] = { mode:"unconfigured", evidenceId:id,paymentId,hash,chainId:null,registry:null,tx:null,block:null };
    if (registry) {
      try { anchor = await registry.register(id,paymentId,hash); }
      catch { anchor = {...anchor,mode:"unconfirmed",registry:registry.address,chainId:registry.chainId}; }
    }
    const bundle = Bundle.parse({ payload, seal:await sign(key,{payloadHash:hash}),anchor });
    const temp = await this.path(randomUUID(),".tmp");
    await writeFile(temp,JSON.stringify(bundle,null,2),{flag:"wx",mode:0o600});
    try { await link(temp,await this.path(id,".json")); } finally { await unlink(temp); }
    return bundle;
  }
}

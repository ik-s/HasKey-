import { paymentRef } from "@offchase/hashkey-vault";
import { ViemEvidence, evidenceId, evidenceRegistryAbi } from "@offchase/hashkey-vault/evidence";
import type { RegistryAdapter } from "./verifier.js";
import type { Hex } from "viem";

export function registryAdapter(client: ViemEvidence, chainId: number): RegistryAdapter {
  const { publicClient, fromBlock = 0n } = client.o;
  async function assertChain() {
    if (await publicClient.getChainId() !== chainId) throw new Error("Evidence Registry RPC chain mismatch");
  }
  return {
    address: client.address,
    chainId,
    explorerTx: client.o.explorerTx,
    async register(id, paymentId, hash) {
      await assertChain();
      const tx = await client.register({id,paymentId,hash,kind:"HasKey/1"});
      return {mode:"onchain",evidenceId:id,paymentId,hash,chainId,registry:client.address,tx:tx.tx_hash,block:tx.block};
    },
    async lookup(id, paymentId) {
      await assertChain();
      const record = await client.get(id);
      if (!record) return null;
      const logs = await publicClient.getContractEvents({
        address:client.address,abi:evidenceRegistryAbi,eventName:"EvidenceRegistered",
        args:{evidenceId:evidenceId(id)},fromBlock,toBlock:"latest",strict:true
      });
      const log = logs.find(l => l.args.hash === record.hash && l.args.paymentRef === record.payment_ref &&
        l.args.registrar === record.registrar && l.args.kind === record.kind);
      if (!log?.transactionHash || log.blockNumber === null) throw new Error("Evidence Registry event unavailable");
      return {hash:record.hash,paymentId:record.payment_ref === paymentRef(paymentId) ? paymentId : "",tx:log.transactionHash,block:Number(log.blockNumber)};
    },
    async confirmedEvent(record, id) {
      if (!record.paymentId) return false;
      const receipt = await publicClient.getTransactionReceipt({hash:record.tx as Hex});
      return receipt.status === "success" && Number(receipt.blockNumber) === record.block && receipt.logs.some(log => {
        if (log.address.toLowerCase() !== client.address.toLowerCase()) return false;
        const event = client.decode(log);
        return event?.name === "EvidenceRegistered" && event.evidence_id === evidenceId(id) &&
          event.hash === record.hash && event.payment_ref === paymentRef(record.paymentId) && event.kind === "HasKey/1";
      });
    }
  };
}

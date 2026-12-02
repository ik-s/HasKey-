import { createPublicClient, decodeEventLog, erc20Abi, http, type Hex } from "viem";
import { agentVaultAbi } from "@offchase/hashkey-vault";
import type { Bundle } from "./records.js";

export function chainReaders(vaultRpc?: string, settlementRpc?: string) {
  const client = (rpc: string) => createPublicClient({transport:http(rpc)});
  return {
    freeze: vaultRpc ? async (bundle: Bundle) => {
      const {policy,execution} = bundle.payload;
      const c = client(vaultRpc);
      if (await c.getChainId() !== policy.body.vaultChain || !execution.freezeTx) return false;
      const receipt = await c.getTransactionReceipt({hash:execution.freezeTx as Hex});
      return receipt.status === "success" && receipt.logs.some(log => {
        if (log.address.toLowerCase() !== policy.body.vault.toLowerCase()) return false;
        try {
          const event = decodeEventLog({abi:agentVaultAbi,data:log.data,topics:log.topics,eventName:"MandateFrozen"});
          return Number(event.args.mandateId) === policy.body.mandate && event.args.reason === bundle.payload.decision.body.reasons.join(",");
        } catch { return false; }
      });
    } : undefined,
    transfer: settlementRpc ? async (bundle: Bundle) => {
      const {request,execution} = bundle.payload;
      if (!execution.settlementTx || execution.mode !== "live") return false;
      const r = request.body, c = client(settlementRpc);
      if (await c.getChainId() !== r.chainId) return false;
      const receipt = await c.getTransactionReceipt({hash:execution.settlementTx as Hex});
      return receipt.status === "success" && receipt.logs.some(log => {
        if (log.address.toLowerCase() !== r.token.toLowerCase()) return false;
        try {
          const event = decodeEventLog({abi:erc20Abi,eventName:"Transfer",data:log.data,topics:log.topics});
          return event.args.from.toLowerCase() === request.signer.toLowerCase() && event.args.to.toLowerCase() === r.payee.toLowerCase() &&
            event.args.value.toString() === r.amountUnits && execution.actualUnits === r.amountUnits;
        } catch { return false; }
      });
    } : undefined
  };
}

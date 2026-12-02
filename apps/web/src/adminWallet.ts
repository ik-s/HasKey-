import type { Address, EIP1193Provider, Hex } from 'viem'
import { request } from './backend'

export type WalletAction = { vault:string; owner:string; function:string; args:unknown[] }
export async function sendAdminAction(action:WalletAction):Promise<Hex> {
  const provider=(window as Window & {ethereum?:EIP1193Provider}).ethereum
  if(!provider) throw new Error('금고 관리자 지갑을 연결한 브라우저에서 실행하세요.')
  const config=await request<{chainId:number;vault:string;owner:string}>('config')
  const equal=(a:string,b:string)=>a.toLowerCase()===b.toLowerCase()
  if(!equal(config.vault,action.vault)||!equal(config.owner,action.owner)) throw new Error('금고 관리자 설정 불일치')
  const {createPublicClient,custom,encodeFunctionData,isAddress,parseAbi}=await import('viem')
  const [account]=await provider.request({method:'eth_requestAccounts'})
  if(!account || !equal(account,config.owner)) throw new Error('현재 계정이 금고 관리자가 아닙니다.')
  const chain=Number(await provider.request({method:'eth_chainId'}))
  if(chain!==config.chainId) throw new Error('관리자 지갑을 체인 '+config.chainId+'에 연결하세요.')
  const abi=parseAbi(['function setPayee(address,bool,string)','function grant(address,uint128,uint128,uint128,uint64)','function revoke()'])
  const [target,...args]=action.args
  let data:Hex
  if(action.function==='revoke' && action.args.length===0) data=encodeFunctionData({abi,functionName:'revoke'})
  else if(action.function==='setPayee' && typeof target==='string' && isAddress(target) && args[0]===true && typeof args[1]==='string') {
    data=encodeFunctionData({abi,functionName:'setPayee',args:[target,true,args[1]]})
  } else if(action.function==='grant' && typeof target==='string' && isAddress(target) && args.length===4 && args.every(x=>typeof x==='string' && /^\d+$/.test(x))) {
    const [per,daily,total,expiry]=args.map(x=>BigInt(String(x)))
    data=encodeFunctionData({abi,functionName:'grant',args:[target,per!,daily!,total!,expiry!]})
  } else throw new Error('금고 관리자 작업의 인자가 올바르지 않습니다.')
  const hash=await provider.request({method:'eth_sendTransaction',params:[{from:account,to:config.vault as Address,data}]})
  const receipt=await createPublicClient({transport:custom(provider)}).waitForTransactionReceipt({hash})
  if(receipt.status!=='success') throw new Error('관리자 트랜잭션이 실패했습니다.')
  return hash
}

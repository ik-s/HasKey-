import { encodeFunctionData, erc20Abi, isAddress, parseUnits, stringToHex, type EIP1193Provider } from 'viem'
import type { BuyerOnboarding, BuyerSession } from '../../../packages/core/src/security'
import { request } from './backend'

type InjectedWallet = EIP1193Provider & { isMetaMask?: boolean; providers?: InjectedWallet[] }

export interface LoginStatus {
  session: BuyerSession | null
  mode: 'mock' | 'live'
  chainId: number
  chainName: string
}

export function metaMask() {
  const provider = (window as Window & { ethereum?: InjectedWallet }).ethereum
  return provider?.providers?.find(wallet => wallet.isMetaMask) ?? (provider?.isMetaMask ? provider : undefined)
}

export function amountUnits(value: string) {
  if (/^\d{1,33}(\.\d{1,6})?$/.test(value)) {
    const amount = parseUnits(value, 6)
    if (amount > 0n && amount < 2n ** 128n) return amount
  }
  throw new Error('0보다 큰 USDC 금액을 소수점 6자리까지 입력하세요.')
}

function sendJson<T>(path: string, payload: object) {
  return request<T>(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) })
}

export async function signIn(status: LoginStatus) {
  const provider = metaMask()
  if (!provider) throw new Error('MetaMask 확장 프로그램을 설치한 브라우저에서 다시 시도하세요.')
  const [address] = await provider.request({ method: 'eth_requestAccounts' })
  if (!address) throw new Error('MetaMask에서 로그인할 계정을 선택하세요.')
  let chainId = Number(await provider.request({ method: 'eth_chainId' }))
  if (status.mode === 'live' && chainId !== status.chainId) {
    try {
      await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: `0x${status.chainId.toString(16)}` }] })
      chainId = Number(await provider.request({ method: 'eth_chainId' }))
    } catch {
      throw new Error(`MetaMask를 ${status.chainName}(${status.chainId})에 연결한 뒤 다시 시도하세요.`)
    }
  }
  const { nonce, message } = await sendJson<{ nonce: string; message: string }>('auth/challenge', { address, chainId })
  const signature = await provider.request({ method: 'personal_sign', params: [stringToHex(message), address] })
  if (!signature) throw new Error('MetaMask에서 로그인 메시지를 서명하세요.')
  return sendJson<BuyerSession>('auth/verify', { nonce, signature })
}

export async function depositUsdc(mode: LoginStatus['mode'], session: BuyerSession, vault: BuyerOnboarding['vault'], value: string) {
  const amount = amountUnits(value)
  if (mode === 'mock') return sendJson<BuyerOnboarding>('onboarding/deposit', { amount: value })
  const provider = metaMask()
  if (!provider || !isAddress(vault.token) || !isAddress(vault.address)) throw new Error('Vault 정보와 MetaMask 연결을 확인하세요.')
  const [account] = await provider.request({ method: 'eth_requestAccounts' })
  if (!account || account.toLowerCase() !== session.address.toLowerCase() || account.toLowerCase() !== vault.owner.toLowerCase()) {
    throw new Error('로그인한 Vault 관리자 계정을 MetaMask에서 선택하세요.')
  }
  if (Number(await provider.request({ method: 'eth_chainId' })) !== vault.chainId) {
    throw new Error(`MetaMask를 Vault 네트워크(${vault.chainId})로 전환하세요.`)
  }
  const data = encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [vault.address, amount] })
  const hash = await provider.request({ method: 'eth_sendTransaction', params: [{ from: account, to: vault.token, data }] })
  const { createPublicClient, custom } = await import('viem')
  const receipt = await createPublicClient({ transport: custom(provider) }).waitForTransactionReceipt({ hash })
  if (receipt.status !== 'success') throw new Error('USDC 전송이 실패했습니다. MetaMask의 거래를 확인하세요.')
  const next = await request<BuyerOnboarding>('onboarding')
  if (next.vault.balance === '0') throw new Error('입금 거래는 확인됐습니다. Vault 잔액을 다시 확인하세요.')
  return next
}

export function walletError(error: unknown) {
  if ((error as { code?: number } | null)?.code === 4001) return 'MetaMask 요청이 취소되었습니다. 준비되면 다시 시도하세요.'
  return error instanceof Error ? error.message : '요청을 완료하지 못했습니다.'
}

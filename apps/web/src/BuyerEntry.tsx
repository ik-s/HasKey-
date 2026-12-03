import { useState, type FormEvent, type PointerEvent } from 'react'
import { ArrowRight, Check, KeyRound, LockKeyhole, Wallet } from 'lucide-react'
import type { BuyerOnboarding, BuyerSession, OnboardingPolicy } from '../../../packages/core/src/security'
import { adminCommand, request } from './backend'
import { amountUnits, depositUsdc, walletError, type LoginStatus } from './buyerWallet'
import { Logo } from './components'

const metaMaskFox = new URL('./assets/metamask-fox.svg', import.meta.url).href
const stages = ['Vault 입금', 'Agent 연결', '결제 정책']
const short = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`

function moveEntryGlow({ currentTarget, pointerType, clientX, clientY }: PointerEvent<HTMLDivElement>) {
  if (pointerType !== 'mouse') return
  currentTarget.style.setProperty('--hero-pointer-x', `${clientX}px`)
  currentTarget.style.setProperty('--hero-pointer-y', `${clientY}px`)
}

function resetEntryGlow({ currentTarget }: PointerEvent<HTMLDivElement>) {
  currentTarget.style.removeProperty('--hero-pointer-x')
  currentTarget.style.removeProperty('--hero-pointer-y')
}

export function ServiceHome({ status, busy, error, enter, retry }: {
  status?: LoginStatus
  busy: boolean
  error: string
  enter: () => void
  retry: () => void
}) {
  return <div className="buyer-entry entry-home" onPointerMove={moveEntryGlow} onPointerLeave={resetEntryGlow}>
    <main className="entry-hero">
      <Logo />
      <h1>기업 Agent 결제를<br />안전하게 관리하세요</h1>
      <button className="button primary entry-cta" disabled={busy || !status} onClick={enter}>
        <span>{busy ? '연결 중…' : status?.session ? '커피의 신 계속하기' : 'MetaMask로 로그인'}</span>
        {status?.session ? <ArrowRight aria-hidden="true" size={20} /> : <img className="entry-wallet-mark" src={metaMaskFox} alt="" width={24} height={24} />}
      </button>
      {error && <div className="entry-feedback"><p className="form-error" role="alert">{error}</p>
        {!status && <button className="text-button" onClick={retry} disabled={busy}>다시 연결</button>}
      </div>}
    </main>
  </div>
}

function timeInput(seconds: number) {
  const date = new Date(seconds * 1000)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

function PolicyForm({ setup, busy, save }: {
  setup: BuyerOnboarding
  busy: boolean
  save: (policy: OnboardingPolicy) => void
}) {
  const [policy, setPolicy] = useState(setup.defaults)
  const [expiry, setExpiry] = useState(() => timeInput(policy.expiresAt))
  const fields = [['maxPerPayment', '건당 한도'], ['dailyCap', '일일 한도'], ['totalCap', '총 한도']] as const
  return <form className="entry-form" onSubmit={event => {
    event.preventDefault()
    save({ ...policy, expiresAt: Math.floor(new Date(expiry).getTime() / 1_000) })
  }}>
    <dl className="entry-facts"><div><dt>허용 거래처</dt><dd>{setup.payee.name} <span title={setup.payee.address}>{short(setup.payee.address)}</span></dd></div></dl>
    <div className="limit-fields">{fields.map(([name, label]) => <label key={name}>{label} <span>USDC</span>
      <input required inputMode="decimal" value={policy[name]} onChange={event => setPolicy({ ...policy, [name]: event.target.value })} />
    </label>)}</div>
    <label>만료 일시 <span>브라우저 현지 시간</span><input required type="datetime-local" value={expiry} onChange={event => setExpiry(event.target.value)} /></label>
    <button className="button primary entry-cta" disabled={busy} type="submit">{busy ? '권한 확인 중…' : '권한 저장 및 시작'}</button>
  </form>
}

export function BuyerSetup({ setup, session, mode, update, logout, logoutError }: {
  setup: BuyerOnboarding
  session: BuyerSession
  mode: LoginStatus['mode']
  update: (next: BuyerOnboarding) => void
  logout: () => void
  logoutError: string
}) {
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const step = Number(setup.vault.balance) <= 0 ? 0 : setup.agent.connected ? 2 : 1
  const title = ['Vault에 USDC를 입금하세요', '구매 Agent를 연결하세요', 'Agent 결제 정책을 설정하세요'][step]
  const Icon = [Wallet, KeyRound, LockKeyhole][step]!

  async function run(action: () => Promise<BuyerOnboarding>) {
    if (busy) return
    setBusy(true)
    setError('')
    try { update(await action()) }
    catch (error) { setError(walletError(error)) }
    finally { setBusy(false) }
  }

  function deposit(event: FormEvent) {
    event.preventDefault()
    void run(() => depositUsdc(mode, session, setup.vault, amount.trim()))
  }

  function save(policy: OnboardingPolicy) {
    void run(async () => {
      const values = [policy.maxPerPayment, policy.dailyCap, policy.totalCap].map(amountUnits)
      if (values[0]! > values[1]! || values[1]! > values[2]!) throw new Error('건당 한도 ≤ 일일 한도 ≤ 총 한도로 입력하세요.')
      if (!Number.isSafeInteger(policy.expiresAt) || policy.expiresAt * 1000 <= Date.now()) throw new Error('유효 기간은 현재 시각 이후로 설정하세요.')
      await adminCommand('onboarding/policy', policy)
      return request<BuyerOnboarding>('onboarding')
    })
  }

  return <div className="buyer-entry">
    <header className="entry-header"><Logo /><div className="entry-account"><span title={session.address}>{short(session.address)}</span><button className="button compact" disabled={busy} onClick={logout}>로그아웃</button></div></header>
    <main className="entry-setup">
      <div className="setup-heading"><h1>커피의 신</h1>{mode === 'mock' && <span className="entry-mode">로컬 데모</span>}</div>
      <ol className="setup-steps" aria-label="초기 설정 단계">{stages.map((stage, index) =>
        <li key={stage} aria-current={index === step ? 'step' : undefined} className={index < step ? 'done' : ''}>
          <span aria-hidden="true">{index < step ? <Check size={13} /> : index + 1}</span>{stage}
        </li>,
      )}</ol>
      <section className="entry-card" aria-labelledby="setup-step-title">
        <div className="entry-icon"><Icon aria-hidden="true" size={22} /></div>
        <h2 id="setup-step-title">{title}</h2>
        {step === 0 && <>
          <p>{mode === 'mock' ? '테스트 USDC로 입금을 체험할 수 있습니다.' : 'MetaMask에서 USDC 전송을 승인하면 Vault 잔액을 확인합니다.'}</p>
          <form className="entry-form" onSubmit={deposit}>
            <dl className="entry-facts"><div><dt>Vault 잔액</dt><dd>{setup.vault.balance} USDC</dd></div><div><dt>받는 Vault</dt><dd title={setup.vault.address}>{short(setup.vault.address)}</dd></div></dl>
            <label>입금 금액 <span>USDC</span><input required inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} placeholder="예: 2000" /></label>
            <button className="button primary entry-cta" disabled={busy} type="submit">{busy ? '입금 확인 중…' : mode === 'mock' ? '테스트 USDC 입금' : 'MetaMask에서 입금'}</button>
            {mode === 'live' && <button className="text-button" type="button" onClick={() => void run(() => request<BuyerOnboarding>('onboarding'))} disabled={busy}>Vault 잔액 새로고침</button>}
          </form>
        </>}
        {step === 1 && <>
          <p>내부 시뮬레이션 Agent가 구매기업의 결제 요청을 재현합니다.</p>
          <dl className="entry-facts"><div><dt>연결할 Agent</dt><dd>{setup.agent.name}</dd></div></dl>
          <button className="button primary entry-cta" disabled={busy} onClick={() => void run(() => request<BuyerOnboarding>('onboarding/agent', { method: 'POST' }))}>{busy ? '연결 중…' : '시뮬레이션 Agent 연결'}</button>
        </>}
        {step === 2 && <><p>Agent가 결제할 수 있는 금액과 유효 기간을 정하세요.</p><PolicyForm setup={setup} busy={busy} save={save} /></>}
        {error && <p className="form-error" role="alert">{error}</p>}
        {logoutError && <p className="form-error" role="alert">{logoutError}</p>}
      </section>
    </main>
  </div>
}

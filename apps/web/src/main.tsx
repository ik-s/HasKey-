import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, LoaderCircle } from 'lucide-react'
import { AppShell, Card, Empty, Panel } from './components'
import { ConnectAgent } from './ConnectAgent'
import { OperatorPage } from './OperatorPage'
import { AgentDetails, AgentHistory, Agents, ContractFields, Dashboard, DeveloperSettings, Incidents, PageHeading, PaymentDetails, Payments, type RecordRef } from './SecurityScreens'
import type { PaymentState, SecurityApi, SecurityView } from './securityApi'
import type { BuyerOnboarding } from '../../../packages/core/src/security'
import { backend, post, request } from './backend'
import { BuyerSetup, ServiceHome } from './BuyerEntry'
import { metaMask, signIn, walletError, type LoginStatus } from './buyerWallet'
import { DocumentReview, EvidenceReview, evidenceRecords } from './DocumentReview'
import './styles.css'

type Overlay = { type: 'contract' | 'evidence' | 'revoke'; id: string } | { type: 'connect' | 'report' }
type NavigationState = { openedDetail: true }
const currentPath = () => window.location.pathname.replace(/\/$/, '') || '/'
const agentPath = (id: string) => '/agents/id-' + encodeURIComponent(id)
const paymentPath = (id: string) => '/payments/' + encodeURIComponent(id)
const presentationRoot = '/presentation'

function isPresentationSubpage(path: string) {
  return path === '/payments' || path.startsWith('/payments/') || path.startsWith('/agents/')
}

function presentationHref(path: string) {
  if (path === '/workspace') return presentationRoot
  return isPresentationSubpage(path) ? presentationRoot + path : path
}

function Workspace({ api, path, navigate, logout, presentation }: {
  api: SecurityApi; path: string; navigate: (path: string, state?: NavigationState) => void; logout?: () => void; presentation?: boolean
}) {
  const [view, setView] = useState<SecurityView>()
  const [readError, setReadError] = useState('')
  const [revision, setRevision] = useState(0)
  const [overlay, setOverlay] = useState<Overlay>()
  const [filter, setFilter] = useState<PaymentState | ''>('')
  const [actionError, setActionError] = useState('')
  const [pending, setPending] = useState(false)
  const running = useRef(false)
  const operator = path === '/operator'
  const supplier = view?.company === 'supplier'
  const resolveHref = presentation ? presentationHref : undefined
  const workspacePath = (presentation ? path.slice(presentationRoot.length) : path) || '/workspace'
  const allowedPath = !supplier || workspacePath === '/workspace' || workspacePath === '/payments' || workspacePath.startsWith('/payments/') || workspacePath.startsWith('/trades')
  const page = allowedPath ? workspacePath : '/workspace'
  const agentPage = page.startsWith('/agents/')
  const paymentPage = page.startsWith('/payments/')
  const reloadView = () => setRevision(value => value + 1)
  const mock = view?.hspMode === 'mock'

  useEffect(() => {
    let active = true
    let version = 0
    const load = () => {
      const expected = ++version
      const reading = presentation ? request<SecurityView>('view?scope=workspace&presentation=1') : api.read(operator ? 'operator' : 'workspace')
      void reading.then((data) => {
        if (active && version === expected) { setView(data); setReadError('') }
      }, () => { if (active && version === expected) setReadError('데이터를 불러오지 못했습니다.') })
    }
    const unsubscribe = api.subscribe(load)
    load()
    return () => { active = false; unsubscribe() }
  }, [api, operator, presentation, revision])

  useEffect(() => {
    const onPopState = () => {
      setOverlay(undefined)
      setActionError('')
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  function go(next: string, state?: NavigationState) {
    navigate(resolveHref?.(next) ?? next, state)
    setOverlay(undefined)
    setActionError('')
  }

  function close() {
    if (running.current) return
    setOverlay(undefined)
    setActionError('')
  }

  function openDetail(next: string) {
    go(next, { openedDetail: true })
  }

  function open({ type, id }: RecordRef) {
    setActionError('')
    if (type === 'agent') openDetail(agentPath(id))
    else if (type === 'payment') openDetail(paymentPath(id))
    else setOverlay({ type, id })
  }

  function backFromDetail(fallback: string) {
    const state = window.history.state as NavigationState | null
    if (state?.openedDetail) window.history.back()
    else go(fallback)
  }

  async function perform(task: () => Promise<void>, done?: () => void) {
    if (running.current) return
    running.current = true
    setPending(true)
    setActionError('')
    try { await task(); done?.() }
    catch (error) { setActionError(error instanceof Error ? error.message : '요청을 완료하지 못했습니다.') }
    finally { running.current = false; setPending(false) }
  }

  if (operator) return <OperatorPage view={view} api={api} error={readError} retry={reloadView} />

  function showPage() {
    if (!view) return !readError && <div className="loading-state" role="status"><LoaderCircle className="spin" size={20} />불러오는 중…</div>
    if (page === '/workspace') return <Dashboard view={view} go={go} open={open} />
    if (page === '/agents') return <Agents view={view} open={open} connect={() => setOverlay({ type: 'connect' })} settings={() => go('/developers')} />
    if (agentPage) {
      const historyPage = page.endsWith('/history')
      const detailPath = historyPage ? page.slice(0, -'/history'.length) : page
      const previous = historyPage ? detailPath : presentation ? '/workspace' : '/agents'
      const agent = view.agents.find(record => agentPath(record.id) === detailPath)
      return <>
        <button type="button" className="text-button back" onClick={() => backFromDetail(previous)}><ArrowLeft size={15} />이전</button>
        {agent ? historyPage ? <AgentHistory agent={agent} /> : <>
          <PageHeading title={`${agent.name} · 결제 권한`} />
          <AgentDetails agent={agent} rows={view.payments.filter(row => row.agentId === agent.id)}
            revoke={() => setOverlay({ type: 'revoke', id: agent.id })} open={open} settings={() => go('/developers')}
            showHistory={() => openDetail(detailPath + '/history')} mock={mock} />
        </> : <Empty>Agent를 찾을 수 없습니다.</Empty>}
      </>
    }
    if (page === '/developers') return <DeveloperSettings view={view} go={go} />
    if (page === '/evidence') return <><PageHeading title="외부 결제 증거 검증" action={<button className="button compact" onClick={() => go('/developers')}>Vault 관리</button>}>제공받은 결제 증거 파일의 판단과 무결성을 확인하세요.</PageHeading><EvidenceReview records={[]} /></>
    if (page === '/payments' || page === '/trades') return <Payments view={view} filter={filter} setFilter={setFilter} open={open} />
    if (paymentPage) {
      const row = view.payments.find(payment => paymentPath(payment.id) === page)
      const data = row && !supplier ? view.documents?.[row.id] : undefined
      return <>
        <button type="button" className="text-button back" onClick={() => backFromDetail('/payments')}><ArrowLeft size={15} />이전</button>
        {row ? <>
          <PageHeading title={`결제 상세 · ${row.id}`} />
          <PaymentDetails row={row} supplier={supplier} open={open} mock={mock} data={data} incident={() => row.incidentId && go(`/incidents/${row.incidentId}`)}>
            {data && <DocumentReview record={data} hspOrderCreated={row.hspOrderCreated} />}
          </PaymentDetails>
        </> : <Empty>결제 요청을 찾을 수 없습니다.</Empty>}
      </>
    }
    if (page === '/incidents' || page === `/incidents/${view.incident?.id}`) return (
      <Incidents view={view} detail={page !== '/incidents'} go={go} open={open} review={(id) => void perform(() => api.review(id))} revoke={(id) => setOverlay({ type: 'revoke', id })} report={() => setOverlay({ type: 'report' })}>
        {page !== '/incidents' && view.incident?.payments.map(id => {
          const record = view.documents?.[id]
          return record && <DocumentReview key={id} record={record} hspOrderCreated={view.payments.find(row => row.id === id)?.hspOrderCreated}/>
        })}
      </Incidents>
    )
    if (page === `/trades/${view.trade.id}` && view.trade.contract) return <><PageHeading title="관련 거래 기록">결제 요청과 함께 수신된 외부 계약 정보입니다.</PageHeading><Card title="계약 조건" action={<button className="button compact" onClick={() => go('/payments')}>결제·정산</button>}><div className="contract-body"><ContractFields trade={view.trade} /></div></Card>{Object.entries(view.documents ?? {}).map(([id,record])=><DocumentReview key={id} record={record} hspOrderCreated={view.payments.find(row => row.id === id)?.hspOrderCreated} controls/>)}</>
    return <Empty>페이지를 찾을 수 없습니다. <button className="text-button" onClick={() => go('/workspace')}>대시보드로 이동</button></Empty>
  }

  function showOverlay() {
    if (!view || !overlay || (supplier && overlay.type !== 'contract')) return null
    const { trade, payments, agents } = view
    if (overlay.type === 'connect') return <ConnectAgent close={close} save={api.connect} />
    if (overlay.type === 'report') {
      const request = payments.find((payment) => payment.id === 'PAY-001')
      if (!request) return null
      return <Panel title="결제 요청 이상 신고" kind="modal" close={close}><div className="panel-body"><p>커피의 신 보안 담당자가 {request.agentName}의 결제 요청을 검토 대상으로 등록합니다.</p>{actionError && <p className="form-error" role="alert">{actionError}</p>}</div><div className="panel-actions"><button className="button" onClick={close} disabled={pending}>취소</button><button className="button primary" disabled={pending} onClick={() => void perform(() => api.report(request.agentId), () => setOverlay(undefined))}>사고 신고</button></div></Panel>
    }
    if (overlay.type === 'contract') return trade.contract?.id === overlay.id && <Panel title="관련 거래 기록" kind="drawer" close={close}><div className="panel-body security-stack"><ContractFields trade={trade} />{Object.entries(view.documents ?? {}).map(([id,record])=><DocumentReview key={id} record={record} hspOrderCreated={payments.find(row => row.id === id)?.hspOrderCreated} controls/>)}</div></Panel>
    if (overlay.type === 'evidence') {
      const paymentId = overlay.id
      const data = view.documents?.[paymentId]
      if (!data) return null
      return <Panel key="evidence" title={`${paymentId} · 결제 증거`} kind="drawer" close={close}>
        <div className="panel-body security-stack">
          <button className="text-button" onClick={() => open({type:'payment',id:paymentId})}>결제 상세 보기</button>
          <EvidenceReview records={evidenceRecords({[paymentId]:data})}/>
        </div>
      </Panel>
    }
    if (overlay.type !== 'revoke') return null
    const agent = agents.find((record) => record.id === overlay.id)
    if (!agent) return null
    return <Panel key="revoke" title="해당 Agent의 결제 권한을 폐기하시겠습니까?" kind="modal" close={close}>
      <div className="panel-body"><p><strong>{agent.name} · {agent.version}</strong></p><p className="panel-note">폐기가 반영되면 해당 권한을 사용하는 새로운 결제 서명이 제한됩니다. 이미 발급된 결제 서명과 기존 계약 자체는 자동으로 취소되지 않습니다.</p>{actionError && <p className="form-error" role="alert">{actionError}</p>}</div>
      <div className="panel-actions"><button className="button" disabled={pending} onClick={close}>취소</button><button className="button danger" disabled={pending || !agent.active || agent.revokeState === 'pending'} onClick={() => void perform(() => api.revoke(agent.id), () => setOverlay(undefined))}>결제 권한 폐기</button></div>
    </Panel>
  }

  return <AppShell section={agentPage ? '/agents' : paymentPage || page.startsWith('/trades') ? '/payments' : page.startsWith('/incidents') ? '/incidents' : page === '/evidence' ? '/developers' : page} actor={view?.company ?? 'buyer'} go={go} resolveHref={resolveHref} logout={logout}>
    {readError && <div className="load-error" role="alert">{readError}<button className="button compact" onClick={reloadView}>다시 시도</button></div>}
    {actionError && overlay?.type !== 'revoke' && overlay?.type !== 'report' && !supplier && <div className="load-error" role="alert">{actionError}</div>}
    {showPage()}{showOverlay()}
  </AppShell>
}

function navigate(path: string, setPath: (path: string) => void, replace = false, state: NavigationState | null = null) {
  if (currentPath() === path) return
  if (replace) window.history.replaceState(state, '', path)
  else window.history.pushState(state, '', path)
  setPath(path)
  window.scrollTo(0, 0)
}

function App() {
  const [path, setPath] = useState(currentPath)
  const [status, setStatus] = useState<LoginStatus>()
  const [setup, setSetup] = useState<BuyerOnboarding>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [retry, setRetry] = useState(0)
  const session = status?.session
  const presentation = path === presentationRoot || (path.startsWith(presentationRoot + '/') && isPresentationSubpage(path.slice(presentationRoot.length)))
  const demoRoute = path === '/operator' || presentation
  const needsSetup = !!session && !demoRoute && path !== '/'
  const go = (next: string, state?: NavigationState) => navigate(next, setPath, false, state)

  useEffect(() => {
    let active = true
    void request<LoginStatus>('auth/session').then(
      data => { if (active) { setStatus(data); setError('') } },
      error => { if (active) setError(walletError(error)) },
    )
    return () => { active = false }
  }, [retry])

  useEffect(() => {
    if (!needsSetup || setup) return
    let active = true
    void request<BuyerOnboarding>('onboarding').then(
      data => { if (active) { setSetup(data); setError('') } },
      error => { if (active) setError(walletError(error)) },
    )
    return () => { active = false }
  }, [needsSetup, setup, retry])

  useEffect(() => {
    const change = () => setPath(currentPath())
    function clearSession() {
      setStatus(value => value && { ...value, session: null })
      setSetup(undefined)
      navigate('/', setPath, true)
    }
    const wallet = metaMask()
    const changeWallet = (addresses: string[]) => {
      if (session && addresses[0]?.toLowerCase() !== session.address.toLowerCase()) {
        clearSession()
        setError('MetaMask 계정이 바뀌었습니다. 다시 로그인하세요.')
        void post('auth/logout').catch(() => undefined)
      }
    }
    window.addEventListener('popstate', change)
    window.addEventListener('haskey:session-expired', clearSession)
    wallet?.on('accountsChanged', changeWallet)
    return () => {
      window.removeEventListener('popstate', change)
      window.removeEventListener('haskey:session-expired', clearSession)
      wallet?.removeListener('accountsChanged', changeWallet)
    }
  }, [session])

  useEffect(() => {
    if (!needsSetup || !setup) return
    if (setup.complete && path === '/onboarding') navigate('/workspace', setPath, true)
    if (!setup.complete && path !== '/onboarding') navigate('/onboarding', setPath, true)
  }, [needsSetup, path, setup])

  async function enter() {
    if (!status || busy) return
    setError('')
    if (session) { go('/workspace'); return }
    setBusy(true)
    try {
      setStatus({ ...status, session: await signIn(status) })
      navigate(demoRoute || path.startsWith('/agents/') || path.startsWith('/payments/') ? path : '/workspace', setPath, true)
    } catch (error) { setError(walletError(error)) }
    finally { setBusy(false) }
  }

  async function logout() {
    if (busy) return
    setBusy(true)
    try {
      await post('auth/logout')
      setStatus(value => value && { ...value, session: null })
      setSetup(undefined)
      setError('')
      navigate('/', setPath, true)
    } catch (error) { setError(walletError(error)) }
    finally { setBusy(false) }
  }

  if (demoRoute && (status?.mode === 'mock' || session)) return <Workspace api={backend} path={path} navigate={go} presentation={presentation} />
  if (!needsSetup || !status || !session) return <ServiceHome status={status} busy={busy} error={error} enter={() => void enter()} retry={() => setRetry(value => value + 1)} />
  if (!setup) return <main className="entry-setup">{error
    ? <div className="load-error" role="alert">{error}<button className="button compact" onClick={() => setRetry(value => value + 1)}>다시 시도</button></div>
    : <div className="loading-state" role="status"><LoaderCircle className="spin" size={20} />커피의 신 설정을 불러오는 중…</div>}</main>
  const signOut = () => void logout()
  if (!setup.complete) return <BuyerSetup setup={setup} session={session} mode={status.mode} update={setSetup} logout={signOut} logoutError={error} />
  return <>{error && <div className="load-error" role="alert">{error}</div>}<Workspace api={backend} path={path === '/onboarding' ? '/workspace' : path} navigate={go} logout={signOut} /></>
}

createRoot(document.getElementById('root')!).render(<App />)

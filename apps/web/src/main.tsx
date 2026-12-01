import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { LoaderCircle } from 'lucide-react'
import { AgentConversation, AppShell, Empty, Panel } from './components'
import { OperatorPage } from './OperatorPage'
import { AgentDetails, Agents, ContractFields, Dashboard, Incidents, PaymentDetails, Payments, RevokeWarning, SecurityTradeDetail, Trades, type RecordRef } from './SecurityScreens'
import type { Company, PaymentState, SecurityApi, SecurityView } from './securityApi'
import { securityMock } from './securityMock'
import './styles.css'

type Overlay = RecordRef | { type: 'chat' } | { type: 'revoke'; id: string }
const currentPath = () => window.location.pathname.replace(/\/$/, '') || '/'

function Workspace({ api }: { api: SecurityApi }) {
  const [path, setPath] = useState(currentPath)
  const [actor, setActor] = useState<Company>('buyer')
  const [view, setView] = useState<SecurityView>()
  const [readError, setReadError] = useState('')
  const [revision, setRevision] = useState(0)
  const [overlay, setOverlay] = useState<Overlay>()
  const [filter, setFilter] = useState<PaymentState | ''>('')
  const [actionError, setActionError] = useState('')
  const [pending, setPending] = useState(false)
  const running = useRef(false)

  useEffect(() => {
    let active = true
    let version = 0
    const load = () => {
      const expected = ++version
      void api.read().then((data) => {
        if (active && version === expected) { setView(data); setReadError('') }
      }, () => { if (active && version === expected) setReadError('데이터를 불러오지 못했습니다.') })
    }
    const unsubscribe = api.subscribe(load)
    load()
    return () => { active = false; unsubscribe() }
  }, [api, revision])

  useEffect(() => {
    const onPopState = () => { setPath(currentPath()); setOverlay(undefined); setActionError('') }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  function go(next: string) {
    if (path !== next) { window.history.pushState(null, '', next); setPath(next); window.scrollTo(0, 0) }
    setOverlay(undefined)
    setActionError('')
  }

  const close = () => { if (!running.current) { setOverlay(undefined); setActionError('') } }
  const open = (record: RecordRef) => { setActionError(''); setOverlay(record) }

  async function perform(task: () => Promise<void>, done?: () => void) {
    if (running.current) return
    running.current = true
    setPending(true)
    setActionError('')
    try { await task(); done?.() }
    catch (error) { setActionError(error instanceof Error ? error.message : '요청을 완료하지 못했습니다.') }
    finally { running.current = false; setPending(false) }
  }

  if (path === '/operator') return <OperatorPage demo={view?.demo} run={api.run} error={readError} />

  function showPage() {
    if (!view) return !readError && <div className="loading-state" role="status"><LoaderCircle className="spin" size={20} />불러오는 중…</div>
    if (path === '/') return <Dashboard view={view} go={go} />
    if (path === '/agents') return <Agents agents={view.agents} actor={actor} open={open} />
    if (path === '/payments') return <Payments rows={view.payments} filter={filter} setFilter={setFilter} open={open} />
    if (path === '/incidents') return <Incidents view={view} open={open} openReview={(id) => void perform(() => api.review(id))} />
    if (path === '/trades') return <Trades view={view} go={go} />
    if (path === `/trades/${view.trade.id}` || path === '/contracts' || path === '/inventory') return <SecurityTradeDetail view={view} go={go} open={open} chat={() => setOverlay({ type: 'chat' })} />
    return <Empty>페이지를 찾을 수 없습니다. <button className="text-button" onClick={() => go('/')}>대시보드로 이동</button></Empty>
  }

  function showOverlay() {
    if (!view || !overlay) return null
    const { trade, payments, agents } = view
    if (overlay.type === 'chat') return <Panel title="Agent 협의 기록" kind="drawer" close={close}><AgentConversation messages={trade.messages} /></Panel>
    if (overlay.type === 'contract') return <Panel title="계약 및 Mock 등록 기록" kind="drawer" close={close}><div className="panel-body"><ContractFields trade={trade} /></div></Panel>
    if (overlay.type === 'payment') {
      const row = payments.find((payment) => payment.id === overlay.id)
      return <Panel title={`결제 상세 · ${overlay.id}`} kind="drawer" close={close}>{row ? <PaymentDetails row={row} open={open} /> : <Empty>결제 요청을 찾을 수 없습니다.</Empty>}</Panel>
    }
    const agent = agents.find((record) => record.id === overlay.id)
    if (!agent) return null
    if (overlay.type === 'revoke') return <Panel key="revoke" title="긴급 권한 폐기 확인" kind="modal" close={close}>
      <div className="panel-body"><RevokeWarning agent={agent} />{actionError && <p className="form-error" role="alert">{actionError}</p>}</div>
      <div className="panel-actions"><button className="button" disabled={pending} onClick={() => open({ type: 'agent', id: agent.id })}>취소</button><button className="button danger" disabled={pending || !agent.active || agent.company !== actor} onClick={() => void perform(() => api.revoke(actor, agent.id), () => open({ type: 'agent', id: agent.id }))}>권한 폐기 확인</button></div>
    </Panel>
    return <Panel key="agent" title={`${agent.name} · 거래 권한`} kind="drawer" close={close}><AgentDetails agent={agent} rows={payments.filter((row) => row.agentId === agent.id)} canRevoke={agent.company === actor} revoke={() => setOverlay({ type: 'revoke', id: agent.id })} open={open} /></Panel>
  }

  return <AppShell section={path.startsWith('/trades') || path === '/contracts' || path === '/inventory' ? '/trades' : path} network={api.network} actor={actor} setActor={(company) => { close(); setActor(company) }} go={go}>
    {readError && <div className="load-error" role="alert">{readError}<button className="button compact" onClick={() => setRevision((value) => value + 1)}>다시 시도</button></div>}
    {actionError && overlay?.type !== 'revoke' && <div className="load-error" role="alert">{actionError}</div>}
    {showPage()}{showOverlay()}
  </AppShell>
}

createRoot(document.getElementById('root')!).render(<Workspace api={securityMock} />)

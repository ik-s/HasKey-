import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { LoaderCircle } from 'lucide-react'
import { AppShell, Card, Empty, Panel } from './components'
import { ConnectAgent } from './ConnectAgent'
import { OperatorPage } from './OperatorPage'
import { AgentDetails, Agents, ContractFields, Dashboard, DeveloperSettings, Incidents, PageHeading, PaymentDetails, Payments, type RecordRef } from './SecurityScreens'
import type { PaymentState, SecurityApi, SecurityView } from './securityApi'
import { backend } from './backend'
import { DocumentReview, EvidenceReview, evidenceRecords } from './DocumentReview'
import './styles.css'

type Overlay = RecordRef | { type: 'connect' | 'report' } | { type: 'revoke'; id: string }
const currentPath = () => window.location.pathname.replace(/\/$/, '') || '/'

function Workspace({ api }: { api: SecurityApi }) {
  const [path, setPath] = useState(currentPath)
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
  const allowedPath = !supplier || path === '/' || path === '/payments' || path.startsWith('/trades')
  const page = allowedPath ? path : '/'
  const reloadView = () => setRevision(value => value + 1)
  const mock = view?.hspMode === 'mock'

  useEffect(() => {
    let active = true
    let version = 0
    const load = () => {
      const expected = ++version
      void api.read(operator ? 'operator' : 'workspace').then((data) => {
        if (active && version === expected) { setView(data); setReadError('') }
      }, () => { if (active && version === expected) setReadError('데이터를 불러오지 못했습니다.') })
    }
    const unsubscribe = api.subscribe(load)
    load()
    return () => { active = false; unsubscribe() }
  }, [api, operator, revision])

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

  if (operator) return <OperatorPage view={view} api={api} error={readError} retry={reloadView} />

  function showPage() {
    if (!view) return !readError && <div className="loading-state" role="status"><LoaderCircle className="spin" size={20} />불러오는 중…</div>
    if (page === '/') return <Dashboard view={view} go={go} open={open} />
    if (page === '/agents') return <Agents view={view} open={open} connect={() => setOverlay({ type: 'connect' })} settings={() => go('/developers')} />
    if (page === '/developers') return <DeveloperSettings view={view} go={go} />
    if (page === '/evidence') return <><PageHeading title="외부 결제 증거 검증" action={<button className="button compact" onClick={() => go('/developers')}>개발자 설정</button>}>제공받은 결제 증거 파일의 판단과 무결성을 확인하세요.</PageHeading><EvidenceReview records={[]} /></>
    if (page === '/payments' || page === '/trades') return <Payments view={view} filter={filter} setFilter={setFilter} open={open} />
    if (page === '/incidents' || page === `/incidents/${view.incident?.id}`) return <>
      <Incidents view={view} detail={page !== '/incidents'} go={go} open={open} review={(id) => void perform(() => api.review(id))} revoke={(id) => setOverlay({ type: 'revoke', id })} report={() => setOverlay({ type: 'report' })} />
      {page !== '/incidents' && view.incident?.payments.map(id => {
        const record = view.documents?.[id]
        return record && <DocumentReview key={id} record={record} hspOrderCreated={view.payments.find(row => row.id === id)?.hspOrderCreated}/>
      })}
    </>
    if (page === `/trades/${view.trade.id}` && view.trade.contract) return <><PageHeading title="관련 거래 기록">결제 요청과 함께 수신된 외부 계약 정보입니다.</PageHeading><Card title="계약 조건" action={<button className="button compact" onClick={() => go('/payments')}>결제·정산</button>}><div className="contract-body"><ContractFields trade={view.trade} /></div></Card>{Object.entries(view.documents ?? {}).map(([id,record])=><DocumentReview key={id} record={record} hspOrderCreated={view.payments.find(row => row.id === id)?.hspOrderCreated} controls/>)}</>
    return <Empty>페이지를 찾을 수 없습니다. <button className="text-button" onClick={() => go('/')}>대시보드로 이동</button></Empty>
  }

  function showOverlay() {
    if (!view || !overlay || (supplier && overlay.type !== 'payment' && overlay.type !== 'contract')) return null
    const { trade, payments, agents } = view
    if (overlay.type === 'connect') return <ConnectAgent close={close} save={api.connect} />
    if (overlay.type === 'report') {
      const request = payments.find((payment) => payment.id === 'PAY-001')
      if (!request) return null
      return <Panel title="결제 요청 이상 신고" kind="modal" close={close}><div className="panel-body"><p>커피의 신 보안 담당자가 {request.agentName}의 결제 요청을 검토 대상으로 등록합니다.</p>{actionError && <p className="form-error" role="alert">{actionError}</p>}</div><div className="panel-actions"><button className="button" onClick={close} disabled={pending}>취소</button><button className="button primary" disabled={pending} onClick={() => void perform(() => api.report(request.agentId), () => setOverlay(undefined))}>사고 신고</button></div></Panel>
    }
    if (overlay.type === 'contract') return trade.contract?.id === overlay.id && <Panel title="관련 거래 기록" kind="drawer" close={close}><div className="panel-body security-stack"><ContractFields trade={trade} />{Object.entries(view.documents ?? {}).map(([id,record])=><DocumentReview key={id} record={record} hspOrderCreated={payments.find(row => row.id === id)?.hspOrderCreated} controls/>)}</div></Panel>
    if (overlay.type === 'payment') {
      const row = payments.find((payment) => payment.id === overlay.id)
      const data = row ? view.documents?.[row.id] : undefined
      return <Panel key="payment" title={`결제 상세 · ${overlay.id}`} kind="drawer" close={close}>{row ? <PaymentDetails row={row} supplier={supplier} open={open} mock={mock} data={data} incident={() => row.incidentId && go(`/incidents/${row.incidentId}`)}>
        {data && <DocumentReview record={data} hspOrderCreated={row.hspOrderCreated}/>}
      </PaymentDetails> : <Empty>결제 요청을 찾을 수 없습니다.</Empty>}</Panel>
    }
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
    if (!('id' in overlay)) return null
    const agent = agents.find((record) => record.id === overlay.id)
    if (!agent) return null
    if (overlay.type === 'revoke') return <Panel key="revoke" title="해당 Agent의 결제 권한을 폐기하시겠습니까?" kind="modal" close={close}>
      <div className="panel-body"><p><strong>{agent.name} · {agent.version}</strong></p><p className="panel-note">폐기가 반영되면 해당 권한을 사용하는 새로운 결제 서명이 제한됩니다. 이미 발급된 결제 서명과 기존 계약 자체는 자동으로 취소되지 않습니다.</p>{actionError && <p className="form-error" role="alert">{actionError}</p>}</div>
      <div className="panel-actions"><button className="button" disabled={pending} onClick={close}>취소</button><button className="button danger" disabled={pending || !agent.active || agent.revokeState === 'pending'} onClick={() => void perform(() => api.revoke(agent.id), () => page.startsWith('/incidents') ? setOverlay(undefined) : open({ type: 'agent', id: agent.id }))}>결제 권한 폐기</button></div>
    </Panel>
    return <Panel key="agent" title={`${agent.name} · 결제 권한`} kind="drawer" close={close}><AgentDetails agent={agent} rows={payments.filter((row) => row.agentId === agent.id)} revoke={() => setOverlay({ type: 'revoke', id: agent.id })} open={open} settings={() => go('/developers')} mock={mock} /></Panel>
  }

  return <AppShell section={page.startsWith('/trades') ? '/payments' : page.startsWith('/incidents') ? '/incidents' : page === '/evidence' ? '/developers' : page} actor={view?.company ?? 'buyer'} go={go} environment={mock ? `${view?.mode === 'mock' ? '로컬 데모 · ' : ''}Mock HSP` : undefined}>
    {readError && <div className="load-error" role="alert">{readError}<button className="button compact" onClick={reloadView}>다시 시도</button></div>}
    {actionError && overlay?.type !== 'revoke' && overlay?.type !== 'report' && !supplier && <div className="load-error" role="alert">{actionError}</div>}
    {showPage()}{showOverlay()}
  </AppShell>
}

createRoot(document.getElementById('root')!).render(<Workspace api={backend} />)

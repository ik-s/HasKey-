import { Activity as ActivityIcon, ArrowLeft, ArrowUpRight, Check, ChevronRight, CircleAlert, CircleCheck, Code2, KeyRound, Link2, ShieldAlert, Wallet } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { Activity, Label } from './apiClient'
import { Badge, Card, Empty, Fields, formatAmount, money, Panel, SettlementAlert } from './components'
import { companies, type Agent, type Payment, type PaymentState, type SecurityView } from './securityApi'
import type { DocumentCaseView } from './securityApi'
import { agentIntegration, agentPermission, decisionReason, documentFreezeStatus, freezeLabel, paymentNotSubmitted } from './statusLabels'

export type RecordRef = { type: 'agent' | 'payment' | 'contract' | 'evidence'; id: string }
export const paymentLabels: Record<PaymentState, Label> = {
  pending: { text: '결제 대기', tone: 'neutral' }, checking: { text: '검사 중', tone: 'blue' }, submitted: { text: '제출됨 · 정산 미확인', tone: 'blue' },
  settled: { text: '정산 완료', tone: 'green' }, blocked: { text: '서명 전 차단', tone: 'red' }, failed: { text: '지급 실패', tone: 'amber' }, review: { text: '조사 필요', tone: 'amber' },
}

const paymentLabel = (state: PaymentState, mock?: boolean): Label => state === 'settled' && mock
  ? { text: '모의 정산 완료', tone: 'green' } : paymentLabels[state]

export function timestamp(value?: string) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('ko-KR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Seoul' }).format(new Date(value))
}

export function PageHeading({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="page-heading"><div><h1>{title}</h1>{children && <p className="subheading">{children}</p>}</div>{action}</div>
}

function Metrics({ items }: { items: [string, ReactNode, ReactNode?][] }) {
  return <div className="summary security-metrics card">{items.map(([label, value, detail]) => <div key={label}><span>{label}</span><strong>{value}</strong>{detail && <small>{detail}</small>}</div>)}</div>
}

function Amount({ value }: { value: number | null }) { return value === null ? <span className="amount-unknown">확인 전</span> : <>{formatAmount(value)} <small>USDC</small></> }
const amountText = (value: number | null) => value === null ? '확인 전' : money(value)

function Timeline({ rows, record, preview = false }: { rows: Activity[]; record?: (id: string) => void; preview?: boolean }) {
  if (!rows.length) return <Empty>표시할 기록이 없습니다.</Empty>
  return <ol className={preview ? 'timeline timeline-preview' : 'timeline'}>{rows.map(({ id, title, time, tone, description, actor }) => <li key={id}>
    <span className={`timeline-dot ${tone}`} /><div className="timeline-copy"><div><strong>{record ? <button className="row-link" onClick={() => record(id)}>{title}</button> : title}</strong><time dateTime={time}>{timestamp(time)}</time></div>{!preview && <>{actor && <span className="event-actor">{actor}</span>}<p>{description}</p></>}</div>
  </li>)}</ol>
}

function PaymentTable({ rows, open, compact = false, mock, documents }: {
  rows: Payment[]; open: (record: RecordRef) => void; compact?: boolean; mock?: boolean; documents?: SecurityView['documents']
}) {
  if (!rows.length) return <Empty>수신된 결제 요청이 없습니다.</Empty>
  return <div className="table-wrap"><table><thead><tr><th>요청 ID</th><th>요청 Agent</th><th>거래처</th><th className="numeric">요청 금액</th><th>결제 상태</th>{!compact && <th className="numeric">실제 지급액</th>}</tr></thead><tbody>
    {rows.map((row) => <tr key={row.id}><td><button className="row-link" onClick={() => open({ type: 'payment', id: row.id })}>{row.id} <ArrowUpRight size={13} /></button></td><td>{row.agentName}</td><td>{row.counterparty}</td><td className="numeric amount">{money(row.amount)}</td><td><Badge {...paymentLabel(row.state, mock)} loading={row.state === 'submitted' || row.state === 'checking'} /></td>{!compact && <td className="numeric amount">{row.moved === null && paymentNotSubmitted(row, documents?.[row.id]) ? 'HSP 미제출' : amountText(row.moved)}</td>}</tr>)}
  </tbody></table></div>
}

function incidentResponseComplete(incident: SecurityView['incident'], agent?: Agent) {
  return !!incident && (!!incident.revokedAt || agent?.chainStatus === 'REVOKED')
}

export function Dashboard({ view, go, open }: { view: SecurityView; go: (path: string) => void; open: (record: RecordRef) => void }) {
  const [showActivity, setShowActivity] = useState(false)
  const supplier = view.company === 'supplier'
  const activity = view.trade.activity
  const mock = view.hspMode === 'mock'
  const pending = view.payments.filter((row) => ['pending', 'checking', 'submitted'].includes(row.state)).reduce((total, row) => total + row.amount, 0)
  const blocked = view.payments.filter((row) => row.state === 'blocked').reduce((total, row) => total + row.amount, 0)
  const settled = view.payments.reduce((total, row) => total + (row.state === 'settled' ? row.amount : 0), 0)
  const confirmed = view.payments.filter((row) => row.moved !== null)
  const received = confirmed.reduce((total, row) => total + (row.moved ?? 0), 0)
  const incident = view.incident
  const incidentAgent = view.agents.find(agent => agent.id === incident?.agentId)
  const incidentResolved = incidentResponseComplete(incident, incidentAgent)
  const registered = view.agents.some(agent => agent.integrationStatus !== 'disconnected')
  const relationshipStatus = view.agents.some(agent => agent.integrationStatus === 'verified') ? '연결 확인됨' : '연결 미확인'
  return <><PageHeading title="대시보드">{supplier ? '수신 예정 결제와 정산 현황을 확인하세요.' : '기존 Agent가 보낸 결제 요청의 보안 검사와 자산 이동 현황을 확인하세요.'}</PageHeading>
    {!supplier && view.mode !== 'mock' && !view.payments.length && <Card title="결제 보호 시작하기" icon={<ShieldAlert size={18} />}
      action={<button className="button compact primary" onClick={() => go(registered ? '/developers' : '/agents')}>{registered ? '연동과 금고 설정 확인' : '기존 Agent 등록'}</button>}>
      <div className="contract-body"><Fields items={[
        ['기존 Agent', registered ? '등록됨' : '등록 전'], ['결제 경로', relationshipStatus],
        ['금고 및 결제 정책', view.vault ? '등록된 금고 · 권한 별도 확인' : '설정 필요'],
      ]}/></div>
    </Card>}
    <Metrics items={supplier ? [['결제 진행 금액', <Amount value={pending} />], ...(mock ? [['모의 정산 요청액', <Amount value={settled} />]] as [string, ReactNode][] : []), ['확인된 실제 수취', <Amount value={confirmed.length ? received : null} />]] : [
      ['등록된 Agent', view.agents.length], ['결제 대기 금액', <Amount value={pending} />],
      ['차단된 결제 요청액', <Amount value={blocked} />], ['대응 완료 보안 사고', `${incidentResolved ? 1 : 0}건`],
    ]} />
    {incident && !incidentResolved && <div className="notice amber"><ShieldAlert size={20} /><div><strong>{incident.type}</strong><p>{incident.reporter} · {incident.reviewedAt ? '검토 완료 · 권한 폐기 확인 필요' : incident.status.text}</p></div><button className="button compact notice-action" onClick={() => go(`/incidents/${incident.id}`)}>사고 상세</button></div>}
    <div className="security-stack">
      <Card title="최근 결제 요청" icon={<Wallet size={18} />} action={<button className="text-button" onClick={() => go('/payments')}>결제·정산 <ArrowUpRight size={13} /></button>}><PaymentTable rows={[...view.payments].reverse()} open={open} compact={!supplier} mock={mock} documents={view.documents} /></Card>
      {!supplier && <div className="dashboard-grid">
        <Card title="외부 Agent" icon={<Link2 size={18} />} action={<button className="text-button" onClick={() => go('/agents')}>Agent 연동 <ArrowUpRight size={13} /></button>}>
          {view.agents.length ? <ul className="agent-links">{view.agents.map((agent) => {
            const revoked = agent.chainStatus === 'REVOKED' || (incidentResolved && agent.id === incident?.agentId)
            return <li key={agent.id}>
              <button className="row-link" onClick={() => open({ type: 'agent', id: agent.id })}>{agent.name}</button>
              {revoked ? <Badge text="권한 폐기됨" tone="red" /> : agent.integrationStatus !== 'simulated' && <Badge {...agentIntegration(agent)} />}
            </li>
          })}</ul> : <Empty>등록된 외부 Agent가 없습니다.</Empty>}
        </Card>
        <Card title="최근 보안 활동" icon={<ActivityIcon size={18} />} action={activity.length > 0 && <button type="button" className="text-button" aria-haspopup="dialog" onClick={() => setShowActivity(true)}>자세히 보기 <ArrowUpRight size={13} /></button>}>
          <Timeline rows={activity.slice(0, 2)} preview />
        </Card>
      </div>}
    </div>
    {!supplier && showActivity && <Panel title="전체 보안 활동" kind="modal" className="activity-dialog" close={() => setShowActivity(false)}>
      <Timeline rows={activity} />
    </Panel>}
  </>
}

export function ContractFields({ trade }: { trade: SecurityView['trade'] }) {
  const contract = trade.contract
  return <Fields items={[
    ['거래 ID', trade.id], ['거래 당사자', '커피의 신 · 원두종결'], ['상품 및 수량', `${trade.item} · ${trade.qty} kg`], ['공급 단가', `${money(trade.price)} / kg`],
    ['계약 금액', money(trade.amount)], ['계약 상태', contract ? <Badge {...contract.status} /> : '확인 전'],
    ['계약 ID 및 버전', contract ? `${contract.id} · ${contract.version}` : '—'], ['계약 출처', contract?.registration ?? '—'],
  ]} />
}

export function Agents({ view, open, connect, settings }: { view: SecurityView; open: (record: RecordRef) => void; connect: () => void; settings: () => void }) {
  return <><PageHeading title="Agent 연동" action={<button className="button compact primary" onClick={connect}><Link2 size={16} />기존 Agent 정보 등록</button>}>기업의 기존 Agent를 등록하고 결제 경로 연결과 금고 권한을 확인하세요.</PageHeading>
    <Card title="등록된 Agent" icon={<KeyRound size={18} />} action={<button className="text-button" onClick={settings}>금고 및 결제 정책 <ArrowUpRight size={13} /></button>}>
      {view.agents.length ? <div className="table-wrap"><table><thead><tr><th>Agent / 소속 기업</th><th>Agent 식별자</th><th>연동 방식</th><th>연결 상태</th><th>결제 권한</th><th>최근 결제 요청</th><th>최근 활동 · KST</th></tr></thead><tbody>
        {view.agents.map((agent) => <tr key={agent.id}><td><button className="row-link" onClick={() => open({ type: 'agent', id: agent.id })}>{agent.name} <ArrowUpRight size={13} /></button><small>{companies[agent.company]}</small></td><td>{agent.identifier}</td><td>{agent.method}</td><td><Badge {...agentIntegration(agent)} /></td><td><div className="status-cell">{agent.mandateId && <span className="version-label">{agent.version}</span>}<Badge {...agentPermission(agent)} /></div></td><td>{view.payments.filter((row) => row.agentId === agent.id).at(-1)?.id ?? '—'}</td><td>{timestamp(agent.lastActivity)}</td></tr>)}
      </tbody></table></div> : <Empty>등록된 외부 Agent가 없습니다.</Empty>}
    </Card>
  </>
}

export function RevocationStatus({ agent, freeze }: { agent?: Agent; freeze?: string }) {
  if (agent?.chainStatus === 'REVOKED') return <SettlementAlert alert={{ title: '권한 폐기 확인', description: '금고에서 이 권한을 사용하는 새 결제 승인이 제한됩니다.', tone: 'blue' }} />
  if (agent?.revokeState === 'pending') return <SettlementAlert alert={{ title: '폐기 요청 처리 중', description: '금고의 응답을 기다리고 있습니다.', tone: 'amber' }} />
  if (agent?.revokeState === 'failed') return <SettlementAlert alert={{ title: '권한 폐기 반영 실패', description: '현재 권한 상태를 확인한 뒤 다시 요청하세요.', tone: 'red' }} />
  if (agent?.chainStatus === 'FROZEN' || (!agent?.chainStatus && freeze === 'confirmed')) return <SettlementAlert alert={{ title: '권한 동결 확인', description: '해당 요청의 금고 조치로 동결이 확인됐습니다.', tone: 'amber' }} />
  if (freeze === 'checking' || freeze === 'failed' || freeze === 'unconfirmed') {
    const label = freezeLabel(freeze)
    const description = freeze === 'checking' ? '금고에서 동결 결과를 확인하고 있습니다.' : '현재 금고 권한을 확인하고 관리자 대응을 진행하세요.'
    return <SettlementAlert alert={{ title: label.text, description, tone: label.tone }} />
  }
  return null
}

export function AgentDetails({ agent, rows, revoke, open, settings, showHistory, mock }: {
  agent: Agent; rows: Payment[]; revoke: () => void; open: (record: RecordRef) => void; settings: () => void; showHistory: () => void; mock?: boolean
}) {
  const latest = rows.at(-1)
  const draft = !agent.mandateId
  const revokeAction = !draft && agent.active && <button type="button" className="button compact danger" disabled={agent.revokeState === 'pending'} onClick={revoke}><ShieldAlert size={16} />긴급 권한 폐기</button>
  return <div className="security-stack">
    <RevocationStatus agent={agent} />
    <div className="agent-detail-grid">
      <Card title="기본 정보"><div className="contract-body"><Fields items={[
        ['이름 및 식별자', `${agent.name} · ${agent.identifier}`], ['소속 기업', companies[agent.company]], ['Agent 유형', '기업이 운영하는 외부 Agent'], ['연동 상태', <Badge {...agentIntegration(agent)} />],
      ]} /></div></Card>
      <Card title={draft ? '등록된 정책 초안' : '금고 결제 정책'} action={revokeAction}><div className="contract-body"><Fields items={[
        ['허용 거래 상대방', agent.counterparty], ['건당 한도', money(agent.limit)], ['결제 토큰', agent.token], ['유효기간 · KST', timestamp(agent.expires)],
        ['일일 한도', agent.dailyCap === undefined ? '—' : money(agent.dailyCap)], ['누적 한도', agent.totalCap === undefined ? '—' : money(agent.totalCap)],
        ['권한 식별자', draft ? '—' : agent.version], ['권한 상태', <Badge {...agentPermission(agent)} />],
      ]} /></div></Card>
      <Card title="결제 보안 적용 범위" action={<button type="button" className="text-button" onClick={settings}>금고 및 결제 정책 보기 <ArrowUpRight size={13} /></button>}>
        <div className="contract-body"><Fields items={[
          ['Agent 서명 주소', agent.address ?? '확인 전'], ['보호된 서명 경로', agentIntegration(agent).text],
          ['권한 조회', draft ? '관리자 부여 필요' : 'AgentVault'], ['최근 검사 결과', latest?.checkedPermission ?? '검사 내역 없음'],
        ]} /></div>
      </Card>
      <Card title="권한 변경 이력" action={agent.history.length > 0 && <button type="button" className="text-button" aria-label="권한 변경 이력 자세히 보기" onClick={showHistory}>자세히 보기 <ArrowUpRight size={13} /></button>}>
        <Timeline rows={agent.history.slice(-2).reverse()} preview />
      </Card>
    </div>
    <Card title="결제 요청"><div className="contract-body inline-actions">
      {rows.length ? rows.map((payment) => <button type="button" className="button" key={payment.id} onClick={() => open({ type: 'payment', id: payment.id })}>{payment.id} · {paymentLabel(payment.state, mock).text} <ArrowUpRight size={13} /></button>) : <p className="muted">수신된 결제 요청이 없습니다.</p>}
    </div></Card>
  </div>
}

export function AgentHistory({ agent }: { agent: Agent }) {
  return <>
    <PageHeading title="권한 변경 이력">{agent.name}</PageHeading>
    <div className="card"><Timeline rows={agent.history} /></div>
  </>
}

export function Payments({ view, filter, setFilter, open }: { view: SecurityView; filter: PaymentState | ''; setFilter: (value: PaymentState | '') => void; open: (record: RecordRef) => void }) {
  const mock = view.hspMode === 'mock'
  return <><PageHeading title="결제·정산">{view.company === 'supplier' ? '원두종결에 지급될 결제와 대금 수취를 확인하세요.' : '보호된 서명 경로로 수신된 결제 요청의 검사와 정산 결과를 확인하세요.'}</PageHeading><Card title="결제 요청" icon={<Wallet size={18} />} action={<label className="select-trade">결제 상태<select value={filter} onChange={(event) => setFilter(event.target.value as PaymentState | '')}><option value="">전체 상태</option>{Object.keys(paymentLabels).map((value) => <option key={value} value={value}>{paymentLabel(value as PaymentState, mock).text}</option>)}</select></label>}><PaymentTable rows={view.payments.filter((row) => !filter || row.state === filter)} open={open} mock={mock} documents={view.documents} /></Card></>
}

function PaymentPath({ state, mock }: { state: PaymentState; mock?: boolean }) {
  const labels = ['결제 요청 수신', '최신 권한 검사', '기업의 결제 서명', 'HSP 결제', mock ? '모의 정산' : '정산 확인']
  const completed = state === 'settled' ? 5 : state === 'submitted' ? 3 : 1
  return <ol className="payment-path" aria-label="결제 처리 과정">{labels.map((text, index) => {
    const blocked = state === 'blocked' && index === 1
    const failed = state === 'failed' && index === 3
    const current = (state === 'checking' && index === 1) || (state === 'submitted' && index === 3)
    const status = blocked ? '신규 서명 차단' : failed ? '지급 실패' : current ? '진행 중' : index < completed ? '완료' : state === 'blocked' && index > 1 ? '미진행' : '대기'
    return <li key={text} className={blocked || failed ? 'stopped' : current ? 'current' : index < completed ? 'done' : ''}><span>{blocked || failed ? <CircleAlert size={16} /> : index < completed ? <Check size={16} /> : <ChevronRight size={15} />}{text}</span><small>{status}</small></li>
  })}</ol>
}

export function PaymentDetails({ row, supplier, open, incident, mock, data, children }: {
  row: Payment; supplier: boolean; open: (record: RecordRef) => void; incident: () => void; mock?: boolean; data?: DocumentCaseView; children?: ReactNode
}) {
  const excluded = paymentNotSubmitted(row, data)
  const decision = data?.decision
  const freeze = documentFreezeStatus(data)
  return <div className="security-stack">
    <Metrics items={[
      ['결제 요청 금액', <Amount value={row.amount} />], [supplier ? '실제 수취 금액' : '실제 지급 금액', row.moved === null && excluded ? 'HSP 미제출' : <Amount value={row.moved} />],
    ]} />
    {row.state === 'blocked' && !supplier && <SettlementAlert alert={{ title: decisionReason(decision?.reasons ?? row.reasonCodes), description: [excluded && 'HSP 미제출', freeze && freezeLabel(freeze).text].filter(Boolean).join(' · ') || '결제 판단과 실행 기록을 확인하세요.', tone: 'red' }} />}
    {mock && row.state === 'settled' && <SettlementAlert alert={{ title: '모의 정산 완료', description: row.moved === null ? '실제 자산 이동 확인 전' : `실제 자산 이동 ${money(row.moved)}`, tone: 'blue' }} />}
    {!supplier && (row.incidentId || !!data?.evidenceIds.length) && <div className="inline-actions">
      {row.incidentId && <button className="button compact" onClick={incident}>관련 보안 사고 <ArrowUpRight size={13} /></button>}
      {!!data?.evidenceIds.length && <button className="button compact" onClick={() => open({type:'evidence',id:row.id})}>결제 증거 검증 <ArrowUpRight size={13} /></button>}
    </div>}
    <div className="payment-detail-grid">
      <Card title="결제 기본 정보"><div className="contract-body"><Fields items={[
        ['결제 상태', <Badge {...paymentLabel(row.state, mock)} />], ['거래 상대방', row.counterparty],
        ['결제 요청 Agent', supplier ? row.agentName : <button className="row-link" onClick={() => open({ type: 'agent', id: row.agentId })}>{row.agentName} <ArrowUpRight size={13} /></button>],
        ['현재 금고 권한', row.currentVersion],
      ]} /></div></Card>
      <Card title="관련 거래 및 증빙"><div className="contract-body"><Fields items={[
        ['관련 거래 기록', <button className="row-link" onClick={() => open({ type: 'contract', id: row.contractId })}>{row.contractId} · 계약 조건 <ArrowUpRight size={13} /></button>],
        ['HSP Payment ID', row.reference ?? '해당 없음'], ['트랜잭션 해시', row.hspTx?.url ? <a href={row.hspTx.url} target="_blank" rel="noreferrer">{row.hspTx.hash}</a> : row.hspTx?.hash ?? (excluded || (mock && row.state === 'settled') ? '해당 없음' : '정산 트랜잭션 미확인')], ['정산 증빙', row.evidence],
        ...(row.txs ?? []).map(tx=>[tx.label,tx.url?.startsWith('https://') ? <a href={tx.url} target="_blank" rel="noreferrer">{tx.hash}</a> : tx.hash] as [string,ReactNode]),
        ...(row.scenarioAmount === undefined ? [] : [['모의 정산 요청액', money(row.scenarioAmount)] as [string, ReactNode]]),
      ]} /></div></Card>
    </div>
    {children}
    {!supplier && <Card title="결제 보안 검사"><div className="contract-body"><PaymentPath state={row.state} mock={mock} /><Fields items={[
      ['요청 당시 권한', row.requestedVersion], ['검사 당시 권한', row.checkedPermission], ['권한 검사 시각 · KST', timestamp(row.checkedAt)], ['계약 및 거래 조건 검사', row.contractCheck ?? '검사 전'],
      ['HSP 주문', row.hspOrderCreated === undefined ? '확인 전' : row.hspOrderCreated ? '주문 생성됨' : '주문 생성 전'],
      ['신규 서명', row.signed], ['HSP 결제 제출', row.submitted], ['최종 검사 결과', decision?.result === 'REJECT' ? decisionReason(decision.reasons) : row.reason ?? row.contractCheck ?? '확인 전'],
    ]} /></div></Card>}
    {!supplier && <Card title="검사 및 처리 이력"><Timeline rows={row.history} /></Card>}
  </div>
}

export function Incidents({ view, detail, go, open, review, revoke, report, children }: { view: SecurityView; detail: boolean; go: (path: string) => void; open: (record: RecordRef) => void; review: (id: string) => void; revoke: (id: string) => void; report: () => void; children?: ReactNode }) {
  const incident = view.incident
  const agent = view.agents.find((row) => row.id === incident?.agentId)
  const completedStatus: Label = { text: '대응 완료', tone: 'green' }
  const status = incidentResponseComplete(incident, agent) ? completedStatus : incident?.status
  if (!incident || !detail) return <><PageHeading title="보안 사고 관리" action={!incident && view.payments.some((row) => row.id === 'PAY-001') && <button className="button" onClick={report}>결제 요청 이상 신고</button>}>신고된 사고의 대응과 관련 결제의 자산 이동 내역을 확인하세요.</PageHeading><Card title="보안 사고" icon={<ShieldAlert size={18} />}>
    {incident ? <div className="table-wrap"><table><thead><tr><th>사고 ID</th><th>영향받은 Agent</th><th>사고 유형</th><th>인지 시각 · KST</th><th>대응 상태</th><th>관련 결제</th></tr></thead><tbody><tr><td><button className="row-link" onClick={() => go(`/incidents/${incident.id}`)}>{incident.id} <ArrowUpRight size={13} /></button></td><td>{agent?.name}</td><td>{incident.type}</td><td>{timestamp(incident.detectedAt)}</td><td><Badge {...(status ?? incident.status)} /></td><td>{incident.payments.length}건</td></tr></tbody></table></div> : <Empty>기록된 보안 사고가 없습니다.</Empty>}
  </Card></>
  const payments = view.payments.filter((row) => incident.payments.includes(row.id))
  const documents = incident.payments.map(id => view.documents?.[id]).filter(record => record !== undefined)
  const rejected = payments.find(row => view.documents?.[row.id]?.decision?.result === 'REJECT')
  const decision = rejected && view.documents?.[rejected.id]
  const recovery = view.payments.find(row => row.id === incident.recoveryPaymentId)
  const mock = view.hspMode === 'mock'
  const total = payments.reduce((sum, row) => sum + row.amount, 0)
  const blocked = payments.filter((row) => row.state === 'blocked').reduce((sum, row) => sum + row.amount, 0)
  const confirmed = payments.filter((row) => row.moved !== null)
  const moved = confirmed.reduce((sum, row) => sum + (row.moved ?? 0), 0)
  const unknown = payments.filter(row => row.moved === null && !paymentNotSubmitted(row, view.documents?.[row.id])).length
  const quarantined = documents.some(record => record.documents.some(doc => doc.quarantined))
  const allNotSubmitted = payments.length > 0 && payments.every(row => paymentNotSubmitted(row, view.documents?.[row.id]))
  const nextAction = !incident.reviewedAt ? '차단 근거를 확인한 뒤 문제 문서와 실행 컨텍스트를 격리하세요.'
    : !recovery ? '권한 상태와 정상 청구서를 확인하고 안전한 새 결제 요청을 준비하세요.'
      : recovery.state !== 'settled' ? '재발행된 결제의 검증 및 정산 상태를 확인하세요.'
        : mock ? '모의 복구 결제가 완료됐습니다. 실제 자산 이동은 0 USDC입니다.' : '재발행 결제의 정산이 확인됐습니다.'
  return <><button className="text-button back" onClick={() => go('/incidents')}><ArrowLeft size={15} />사고 목록</button><PageHeading title={incident.type} action={<Badge {...(status ?? incident.status)} />}>{incident.id} · {agent?.name}</PageHeading>
    <div className="security-stack">
      <Card title="사고 대응 현황" icon={<ShieldAlert size={18} />} action={rejected && decision?.evidenceIds.length ? <button className="button compact" onClick={() => open({type:'evidence',id:rejected.id})}>차단 증거 검증</button> : undefined}>
        <div className="contract-body security-stack">
          {decision && <p className="decision-overview">{decisionReason(decision.decision?.reasons)}</p>}
          <Fields items={[
            ['결제 차단', blocked > 0 ? `${money(blocked)} 차단` : '확인 필요'],
            ['지급 결과', allNotSubmitted ? '이 요청은 HSP 미제출' : confirmed.length ? money(moved) : '정산 미확인'],
            ['현재 금고 권한', agent ? <Badge {...agentPermission(agent)} /> : '권한 확인 필요'],
            ['문서 격리', quarantined ? '격리 완료' : '격리 확인 전'],
            ['사고 검토', incident.reviewedAt ? '검토 완료' : '검토 필요'],
            ['거래 재개', recovery ? <button className="row-link" onClick={() => open({type:'payment',id:recovery.id})}>{recovery.id} · {paymentLabel(recovery.state, mock).text} <ArrowUpRight size={13} /></button> : '재발행 전'],
          ]}/>
          <p className="panel-note">{nextAction}</p>
          {!incident.reviewedAt && blocked > 0 && <div><button className="button primary compact" onClick={() => review(incident.id)}><CircleCheck size={15} />사고 검토 및 문서 격리</button></div>}
        </div>
      </Card>
      <Card title="사고 개요" icon={<ShieldAlert size={18} />} action={agent?.active && <button className="button danger compact" disabled={agent.revokeState === 'pending'} onClick={() => revoke(agent.id)}>긴급 권한 폐기</button>}><div className="contract-body"><Fields items={[
        ['영향받은 Agent', <button className="row-link" onClick={() => open({ type: 'agent', id: incident.agentId })}>{agent?.name ?? incident.agentId} <ArrowUpRight size={13} /></button>],
        ['사고 신고 주체', incident.reporter], ['인지 시각 · KST', timestamp(incident.detectedAt)], ['폐기 반영 시각 · KST', timestamp(incident.revokedAt)],
      ]} /><p className="panel-note">금고 조치는 금고의 결제 권한에 적용됩니다. 외부 자산 이동은 정산 증빙에서 확인합니다.</p></div></Card>
    </div>
    <div className="security-section"><RevocationStatus agent={agent} freeze={documentFreezeStatus(decision)} /></div>
    <section className="security-section"><h2>피해 범위</h2><Metrics items={[
      ['관련 결제 요청 금액', <Amount value={total} />], ['차단된 결제 요청액', <Amount value={blocked} />], ['확인된 실제 지급액', allNotSubmitted ? 'HSP 미제출' : <Amount value={confirmed.length ? moved : null} />, '이 사고의 결제 요청 기준'], ['추가 정산 확인 필요', `${unknown}건`],
    ]} /></section>
    <div className="security-stack"><Card title="관련 결제 요청" icon={<Wallet size={18} />}><PaymentTable rows={payments} open={open} mock={mock} documents={view.documents} /></Card>
      <Card title="사고 타임라인" icon={<ActivityIcon size={18} />}>
        <Timeline rows={incident.timeline} record={(id) => { const row = incident.timeline.find((event) => event.id === id); if (row) open({ type: row.record, id: row.recordId }) }} />
      </Card>
      {children}
    </div>
  </>
}

export function DeveloperSettings({ view, go }: { view: SecurityView; go: (path: string) => void }) {
  const verified = view.agents.filter(agent => agent.integrationStatus === 'verified')
  const simulatedCount = view.agents.filter(agent => agent.integrationStatus === 'simulated').length
  const vault = view.vault
  return <><PageHeading title="Vault 관리" action={<button className="button compact" onClick={() => go('/evidence')}>외부 증거 검증 <ArrowUpRight size={13} /></button>}>기업의 기존 결제 시스템과 AgentVault 연동 상태를 확인하세요.</PageHeading>
    <div className="security-stack">
      <Card title="Agent API 연동" icon={<Code2 size={18} />} action={<button className="text-button" onClick={() => go('/agents')}>Agent 연동 <ArrowUpRight size={13} /></button>}><div className="contract-body"><Fields items={[
        ['API 연결 상태', verified.some(agent => agent.method === 'API') ? '연결 확인됨' : simulatedCount > 0 ? '데모 연동' : '연결 미확인'], ['연동된 Agent (데모 포함)', `${verified.length + simulatedCount}개`], ['결제 요청 인터페이스', 'Agent 식별자, 권한 식별자, 결제 금액·토큰, 거래처, 계약 참조'], ['SDK 및 API 키', '연동 예정'],
      ]} /></div></Card>
      <Card title="기업 결제 시스템" icon={<KeyRound size={18} />}><div className="contract-body"><Fields items={[
        ['보호된 서명 시스템', simulatedCount > 0 ? '데모 서명 경로' : '연동 확인 전'], ['기업 결제 지갑', '연동 예정'], ['서명 전 권한 검사', '결제 요청을 계약과 금고 권한에 대조합니다.'], ['서명 키 관리', '기업 결제 시스템에서 별도 관리'],
      ]} /></div></Card>
      <Card title="금고 및 결제 정책" icon={<Wallet size={18} />} action={<button className="text-button" onClick={() => go('/agents')}>Agent별 정책 보기 <ArrowUpRight size={13} /></button>}><div className="contract-body security-stack">
        <p className="panel-note">관리자 지갑이 금고와 지출 권한을 관리합니다. Agent는 허용된 거래처와 결제 한도 안에서 요청을 보냅니다.</p>
        {vault ? <Fields items={[
          ['금고 잔액', money(vault.balance)], ['금고 체인', `${view.network ?? 'AgentVault'} (${vault.chainId})`],
          ['금고 주소', vault.explorerAddress?.startsWith('https://') ? <a href={vault.explorerAddress} target="_blank" rel="noreferrer">{vault.address}</a> : vault.address],
          ['관리자 지갑', vault.owner], ['금고 토큰', vault.token],
          ['관리자 서명', view.mode==='mock' ? '로컬 테스트 서명' : vault.adminOnServer ? '서버 관리' : '관리자 지갑'],
          ['HSP 정산 경로', view.hspMode==='mock' ? 'Mock HSP · 외부 지급 없음' : view.hspMode==='mcp' ? 'HSP MCP' : '확인 중'],
        ]}/> : <Empty>설정된 AgentVault 정보를 확인할 수 없습니다.</Empty>}
        <p className="panel-note">금고 동결은 이 금고의 권한에 적용됩니다. 외부 정산은 HSP 증빙으로 확인하세요.</p>
      </div></Card>
    </div>
  </>
}

import { Activity as ActivityIcon, ArrowLeft, ArrowUpRight, CircleAlert, CircleCheck, ClipboardList, FileText, History, KeyRound, MessageSquare, ShieldAlert, Wallet } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Activity, Label } from './apiClient'
import { Badge, Card, Empty, Fields, money, SettlementAlert } from './components'
import { companies, type Agent, type Company, type Incident, type Payment, type PaymentState, type SecurityView } from './securityApi'

export type RecordRef = { type: 'agent' | 'payment' | 'contract'; id: string }
export const paymentLabels: Record<PaymentState, Label> = {
  pending: { text: '결제 대기', tone: 'neutral' }, submitted: { text: '지급 중', tone: 'blue' },
  settled: { text: '정산 완료', tone: 'green' }, blocked: { text: '차단', tone: 'red' },
  failed: { text: '기술적 실패', tone: 'amber' }, review: { text: '조사 필요', tone: 'amber' },
}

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

function Amount({ value }: { value: number }) { return <>{value.toLocaleString('en-US')} <small>USDC</small></> }

function Timeline({ rows, record }: { rows: Activity[]; record?: (id: string) => void }) {
  if (!rows.length) return <Empty>표시할 기록이 없습니다.</Empty>
  return <ol className="timeline">{rows.map(({ id, title, time, tone, description }) => <li key={id}>
    <span className={`timeline-dot ${tone}`} /><div className="timeline-copy"><div><strong>{record ? <button className="row-link" onClick={() => record(id)}>{title}</button> : title}</strong><time dateTime={time}>{timestamp(time)}</time></div><p>{description}</p></div>
  </li>)}</ol>
}

function TradeTable({ view, go }: { view: SecurityView; go: (path: string) => void }) {
  const { trade, agents, payments } = view
  if (!trade.contract) return <Empty>진행 중인 거래가 없습니다.</Empty>
  const latest = payments.at(-1)
  const buyer = agents.find((agent) => agent.id === latest?.agentId)
  return <div className="table-wrap"><table><thead><tr><th>거래처</th><th>상품명</th><th className="numeric">계약 금액</th><th>담당 Agent</th><th>결제 상태</th></tr></thead><tbody>
    <tr><td><button className="row-link" onClick={() => go(`/trades/${trade.id}`)}>빈랩 · 생두 공급사 <ArrowUpRight size={13} /></button><small>{trade.id}</small></td><td>{trade.item}</td><td className="numeric amount">{money(trade.amount)}</td><td>{buyer?.name ?? '—'}</td><td>{latest ? <Badge {...paymentLabels[latest.state]} /> : '—'}</td></tr>
  </tbody></table></div>
}

export function Dashboard({ view, go }: { view: SecurityView; go: (path: string) => void }) {
  const payment = view.payments.at(-1)
  const pending = view.payments.filter((row) => row.state === 'pending').reduce((total, row) => total + row.amount, 0)
  const incident = view.incident
  return <><PageHeading title="대시보드">기업 간 거래, Agent 권한과 결제 위험을 확인하세요.</PageHeading>
    <Metrics items={[
      ['활성 Agent', `${view.agents.filter((agent) => agent.active).length}명`], ['진행 중인 거래', `${view.trade.contract && payment?.state !== 'settled' ? 1 : 0}건`],
      ['결제 예정 금액', <Amount value={pending} />], ['확인이 필요한 보안 사고', `${incident && !incident.reviewedAt ? 1 : 0}건`],
    ]} />
    {incident && !incident.reviewedAt && <div className="notice amber"><ShieldAlert size={20} /><div><strong>{incident.type}</strong><p>구매 Agent · {incident.status.text}</p></div><button className="button compact notice-action" onClick={() => go('/incidents')}>사고 상세</button></div>}
    <div className="security-stack">
      <Card title="진행 중인 거래" icon={<FileText size={18} />} action={<button className="text-button" onClick={() => go('/trades')}>전체 거래 <ArrowUpRight size={13} /></button>}>
        {payment?.state === 'settled' ? <Empty>진행 중인 거래가 없습니다.</Empty> : <TradeTable view={view} go={go} />}
      </Card>
      <Card title="최근 보안 이벤트" icon={<ActivityIcon size={18} />} action={incident && <button className="text-button" onClick={() => go('/incidents')}>사고 기록 <ArrowUpRight size={13} /></button>}>
        <Timeline rows={view.trade.activity.filter((row) => ['detect', 'revoke', 'blocked', 'review'].includes(row.id))} />
      </Card>
    </div>
  </>
}

export function Trades({ view, go }: { view: SecurityView; go: (path: string) => void }) {
  return <><PageHeading title="거래 관리">기업 간 무역 거래와 계약을 확인하세요.</PageHeading><Card title="거래 목록" icon={<FileText size={18} />}><TradeTable view={view} go={go} /></Card></>
}

function AgentRows({ agents, open }: { agents: Agent[]; open: (record: RecordRef) => void }) {
  if (!agents.length) return <Empty>부여된 Agent 권한이 없습니다.</Empty>
  return <div className="table-wrap"><table><thead><tr><th>Agent</th><th>소속 기업</th><th>권한 버전</th><th>권한 상태</th><th className="numeric">결제 한도</th></tr></thead><tbody>
    {agents.map((agent) => <tr key={agent.id}><td><button className="row-link" onClick={() => open({ type: 'agent', id: agent.id })}>{agent.name}</button><small>{agent.counterparty} · {timestamp(agent.expires)}</small></td><td>{companies[agent.company]}</td><td>{agent.version}</td><td><Badge {...agent.status} /></td><td className="numeric">{money(agent.limit)}</td></tr>)}
  </tbody></table></div>
}

export function ContractFields({ trade }: { trade: SecurityView['trade'] }) {
  const contract = trade.contract
  return <Fields items={[
    ['거래 ID', trade.id], ['거래 당사자', '빈랩 · 생두 공급사'], ['상품 및 수량', `${trade.item} · ${trade.qty} kg`], ['공급 단가', `${money(trade.price)} / kg`],
    ['계약 금액', money(trade.amount)], ['계약 상태', contract ? <Badge {...contract.status} /> : '등록 전'],
    ['계약 ID 및 버전', contract ? `${contract.id} · ${contract.version}` : '—'], ['온체인 등록 정보', contract ? `${contract.registration} · ${timestamp(contract.registeredAt)}` : '—'],
  ]} />
}

export function SecurityTradeDetail({ view, go, open, chat }: { view: SecurityView; go: (path: string) => void; open: (record: RecordRef) => void; chat: () => void }) {
  const { trade, agents, payments } = view
  const blocked = payments.find((row) => row.state === 'blocked')
  const latest = payments.at(-1)
  return <>
    <button className="text-button back" onClick={() => go('/trades')}><ArrowLeft size={15} />전체 거래</button>
    <PageHeading title={`${trade.item} 공급 거래`} action={trade.contract && <Badge text="계약 유효" tone="green" />}>빈랩 · 생두 공급사 · {trade.id}</PageHeading>
    <Metrics items={[
      ['계약 금액', <Amount value={trade.amount} />], ['공급 수량', `${trade.qty} kg`], ['실제 자산 이동', <Amount value={payments.reduce((sum, row) => sum + row.moved, 0)} />],
    ]} />
    {blocked && <SettlementAlert alert={{ title: '기존 1,000 USDC 결제가 서명 전에 차단됐습니다', description: '요청 당시 권한 v1 · 현재 v1 폐기 · 유효하지 않은 Agent 권한 · 실제 지급 0 USDC · HSP 미호출', tone: 'red' }} />}
    {latest?.state === 'settled' && <SettlementAlert alert={{ title: '신규 Agent의 결제 요청이 Mock 정산됐습니다', description: 'PAY-002 · 신규 구매 Agent 권한 v2 · 기존 계약 v1 · 모의 지급 1,000 USDC', tone: 'green' }} />}
    {view.incident && !blocked && <SettlementAlert alert={{ title: view.incident.type, description: `구매 Agent · ${view.incident.status.text} · 기업 간 계약 상태는 별도로 표시합니다.`, tone: 'amber' }} />}
    <div className="detail-grid"><div className="detail-main">
      <Card title="현재 계약" icon={<FileText size={18} />}><div className="contract-body"><ContractFields trade={trade} /></div></Card>
      <Card title="Agent 권한" icon={<KeyRound size={18} />}><AgentRows agents={agents} open={open} /></Card>
      <Card title="결제 및 정산" icon={<Wallet size={18} />}><SecurityPayments rows={payments} open={open} /></Card>
    </div><aside className="detail-aside" aria-label="관련 정보">
      <Card title="활동 타임라인" icon={<History size={18} />} action={<button className="text-button" onClick={chat}><MessageSquare size={14} />대화 보기</button>}><Timeline rows={trade.activity} /></Card>
    </aside></div>
  </>
}

export function Agents({ agents, actor, open }: { agents: Agent[]; actor: Company; open: (record: RecordRef) => void }) {
  return <><PageHeading title="Agent 권한 관리">{companies[actor]} 워크스페이스 · 자사 권한 관리 및 상대방 공개 상태 조회</PageHeading>
    <Card title="거래 Agent" icon={<KeyRound size={18} />}>
      {agents.length ? <div className="table-wrap"><table><thead><tr><th>Agent / 소속 기업</th><th>담당 업무</th><th>Agent 식별자</th><th className="numeric">거래 한도</th><th>권한 버전 및 상태</th><th>최근 활동 · KST</th></tr></thead><tbody>
        {agents.map((agent) => <tr key={agent.id}><td><button className="row-link" onClick={() => open({ type: 'agent', id: agent.id })}>{agent.name} <ArrowUpRight size={13} /></button><small>{companies[agent.company]}</small></td><td>{agent.duty}</td><td>{agent.identifier}</td><td className="numeric amount">{money(agent.limit)}</td><td><div className="status-cell"><span className="version-label">{agent.version}</span><Badge {...agent.status} /></div></td><td>{timestamp(agent.lastActivity)}</td></tr>)}
      </tbody></table></div> : <Empty>등록된 Agent가 없습니다.</Empty>}
    </Card>
  </>
}

export function AgentDetails({ agent, rows, canRevoke, revoke, open }: { agent: Agent; rows: Payment[]; canRevoke: boolean; revoke: () => void; open: (record: RecordRef) => void }) {
  return <div className="panel-body security-stack"><Fields items={[
    ['소속 기업', companies[agent.company]], ['Agent 식별자', agent.identifier], ['담당 업무', agent.duty], ['권한 상태', <Badge {...agent.status} />],
    ['권한 버전', agent.version], ['허용 결제 토큰', agent.token], ['허용 거래 상대방', agent.counterparty], ['거래 금액 한도', money(agent.limit)], ['유효기간 · KST', timestamp(agent.expires)], ['최근 활동 · KST', timestamp(agent.lastActivity)],
  ]} />
    {canRevoke && agent.active && <button className="button danger" onClick={revoke}><ShieldAlert size={16} />긴급 권한 폐기</button>}
    {!canRevoke && <p className="panel-note">상대 기업 Agent의 공개 권한 정보입니다. 권한 폐기는 소속 기업에서 수행합니다.</p>}
    <Card title="권한 변경 이력"><Timeline rows={[...agent.history].reverse()} /></Card>
    <section className="record-section"><h3>생성한 결제 요청</h3>{rows.length ? rows.map((payment) => <button className="button" key={payment.id} onClick={() => open({ type: 'payment', id: payment.id })}>{payment.id} · {paymentLabels[payment.state].text} <ArrowUpRight size={13} /></button>) : <p className="muted">생성한 결제 요청이 없습니다.</p>}</section>
  </div>
}

function SecurityPayments({ rows, open, incident = false }: { rows: Payment[]; open: (record: RecordRef) => void; incident?: boolean }) {
  if (!rows.length) return <Empty>표시할 결제 요청이 없습니다.</Empty>
  return <div className="table-wrap"><table><thead><tr><th>결제 요청</th><th className="numeric">요청 금액</th><th>요청 권한</th><th>{incident ? '검사 결과' : '현재 권한 / 결제 상태'}</th><th className="numeric">실제 지급액</th></tr></thead><tbody>
    {rows.map((row) => <tr key={row.id}><td><button className="row-link" onClick={() => open({ type: 'payment', id: row.id })}>{row.id} <ArrowUpRight size={13} /></button><small>{row.agentName}</small></td><td className="numeric">{money(row.amount)}</td><td>{row.requestedVersion}</td><td><Badge {...paymentLabels[row.state]} loading={row.state === 'submitted'} /><small>{incident ? (row.state === 'blocked' ? '권한 폐기로 차단' : row.checkedPermission) : row.currentVersion}</small></td><td className="numeric amount">{money(row.moved)}</td></tr>)}
  </tbody></table></div>
}

export function Payments({ rows, filter, setFilter, open }: { rows: Payment[]; filter: PaymentState | ''; setFilter: (value: PaymentState | '') => void; open: (record: RecordRef) => void }) {
  return <><PageHeading title="결제·정산">결제 요청 금액, 실제 지급액과 정산 증빙을 확인하세요.</PageHeading><Card title="결제 요청" icon={<Wallet size={18} />} action={<label className="select-trade">결제 상태<select value={filter} onChange={(event) => setFilter(event.target.value as PaymentState | '')}><option value="">전체 상태</option>{Object.entries(paymentLabels).map(([value, label]) => <option key={value} value={value}>{label.text}</option>)}</select></label>}><SecurityPayments rows={rows.filter((row) => !filter || row.state === filter)} open={open} /></Card></>
}

export function PaymentDetails({ row, open }: { row: Payment; open: (record: RecordRef) => void }) {
  return <div className="panel-body security-stack"><Metrics items={[
    ['결제 요청액', <Amount value={row.amount} />], ['실제 지급액', <Amount value={row.moved} />],
  ]} /><Fields items={[
    ['거래 ID', row.tradeId], ['계약 ID', <button className="row-link" onClick={() => open({ type: 'contract', id: row.contractId })}>{row.contractId} <ArrowUpRight size={13} /></button>],
    ['요청 Agent', <button className="row-link" onClick={() => open({ type: 'agent', id: row.agentId })}>{row.agentName} <ArrowUpRight size={13} /></button>], ['결제 상태', <Badge {...paymentLabels[row.state]} />],
    ['요청 당시 권한', row.requestedVersion], ['현재 유효 권한', row.currentVersion], ['검사 당시 권한', row.checkedPermission], ['차단 사유', row.reason ?? '해당 없음'],
    ['결제 서명', row.signed], ['결제 제출', row.submitted], ['HSP 호출 상태', row.hsp], ['HSP Payment ID', row.reference ?? '해당 없음'],
    ['트랜잭션 해시', row.state === 'settled' || row.state === 'submitted' ? '미연동 · Mock' : '미제출'], ['정산 증빙', row.evidence],
    ...(row.scenarioAmount === undefined ? [] : [['시나리오 정산액', money(row.scenarioAmount)] as [string, ReactNode]]),
  ]} /></div>
}

export function Incidents({ view, open, openReview }: { view: SecurityView; open: (record: RecordRef) => void; openReview: (id: string) => void }) {
  const incident = view.incident
  if (!incident) return <><PageHeading title="보안 사고 관리">Agent 권한과 결제에 영향을 준 보안 사고를 확인하세요.</PageHeading><Card title="보안 사고" icon={<ShieldAlert size={18} />}><Empty>기록된 보안 사고가 없습니다.</Empty></Card></>
  const agent = view.agents.find((row) => row.id === incident.agentId)
  const payments = view.payments.filter((row) => incident.payments.includes(row.id))
  const blocked = payments.filter((row) => row.state === 'blocked').reduce((sum, row) => sum + row.amount, 0)
  const moved = payments.reduce((sum, row) => sum + row.moved, 0)
  return <><PageHeading title="보안 사고 관리" action={<Badge {...incident.status} />}>{incident.id} · {incident.type}</PageHeading>
    <Card title="사고 개요" icon={<ShieldAlert size={18} />}><div className="contract-body"><Fields items={[
      ['사고 ID', incident.id], ['소속 기업', agent ? companies[agent.company] : '—'],
      ['영향받은 Agent', <button className="row-link" onClick={() => open({ type: 'agent', id: incident.agentId })}>{agent?.name ?? incident.agentId} <ArrowUpRight size={13} /></button>],
      ['사고 유형', incident.type], ['인지 시점 · KST', timestamp(incident.detectedAt)], ['권한 폐기 · KST', timestamp(incident.revokedAt)],
    ]} /><p className="panel-note">대상은 구매 Agent 인증 키입니다. 기업 자금 지갑의 마스터 키와는 별개의 인증 수단입니다.</p></div></Card>
    <section className="security-section"><h2>피해 범위</h2><Metrics items={[
      ['관련 결제 요청', `${payments.length}건`], ['차단된 요청 금액', <Amount value={blocked} />],
      ['실제 자산 이동', <Amount value={moved} />, '관련 결제 기준'], ['추가 조사 필요', `${incident.reviewedAt ? 0 : payments.length}건`],
    ]} /></section>
    <div className="security-stack"><Card title="관련 결제" icon={<Wallet size={18} />}><SecurityPayments rows={payments} open={open} incident /></Card>
      <Card title="사고 타임라인" icon={<ClipboardList size={18} />} action={incident.reviewedAt ? <Badge text="검토 완료" tone="green" /> : blocked > 0 && <button className="button primary compact" onClick={() => openReview(incident.id)}><CircleCheck size={15} />피해 범위 확인 완료</button>}>
        <Timeline rows={incident.timeline} record={(id) => { const row: Incident['timeline'][number] | undefined = incident.timeline.find((event) => event.id === id); if (row) open({ type: row.record, id: row.recordId }) }} />
      </Card>
    </div>
  </>
}

export function RevokeWarning({ agent }: { agent: Agent }) {
  return <><div className="notice red"><CircleAlert size={19} /><div><strong>{agent.name} · {agent.version} 권한 폐기</strong><p>해당 권한을 사용하는 새로운 결제 서명 요청이 제한됩니다.</p></div></div><p className="panel-note">기존 기업 간 계약은 유효합니다. 이미 서명된 요청은 별도 조사 대상입니다.</p></>
}

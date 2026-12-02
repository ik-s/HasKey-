import { Activity as ActivityIcon, ArrowLeft, ArrowUpRight, Check, ChevronRight, CircleAlert, CircleCheck, Code2, FileText, KeyRound, Link2, ShieldAlert, Wallet } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Activity, Label } from './apiClient'
import { Badge, Card, Empty, Fields, money, SettlementAlert } from './components'
import { companies, type Agent, type Payment, type PaymentState, type SecurityView } from './securityApi'

export type RecordRef = { type: 'agent' | 'payment' | 'contract'; id: string }
export const paymentLabels: Record<PaymentState, Label> = {
  pending: { text: '결제 대기', tone: 'neutral' }, checking: { text: '검사 중', tone: 'blue' }, submitted: { text: '지급 중', tone: 'blue' },
  settled: { text: '정산 완료', tone: 'green' }, blocked: { text: '서명 전 차단', tone: 'red' }, failed: { text: '지급 실패', tone: 'amber' }, review: { text: '조사 필요', tone: 'amber' },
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

function Amount({ value }: { value: number | null }) { return value === null ? <span className="amount-unknown">확인 전</span> : <>{value.toLocaleString('en-US')} <small>USDC</small></> }
const amountText = (value: number | null) => value === null ? '확인 전' : money(value)

function Timeline({ rows, record }: { rows: Activity[]; record?: (id: string) => void }) {
  if (!rows.length) return <Empty>표시할 기록이 없습니다.</Empty>
  return <ol className="timeline">{rows.map(({ id, title, time, tone, description, actor }) => <li key={id}>
    <span className={`timeline-dot ${tone}`} /><div className="timeline-copy"><div><strong>{record ? <button className="row-link" onClick={() => record(id)}>{title}</button> : title}</strong><time dateTime={time}>{timestamp(time)}</time></div>{actor && <span className="event-actor">{actor}</span>}<p>{description}</p></div>
  </li>)}</ol>
}

function PaymentTable({ rows, open, compact = false }: { rows: Payment[]; open: (record: RecordRef) => void; compact?: boolean }) {
  if (!rows.length) return <Empty>수신된 결제 요청이 없습니다.</Empty>
  return <div className="table-wrap"><table><thead><tr><th>요청 ID</th><th>요청 Agent</th><th>거래처</th><th className="numeric">요청 금액</th><th>결제 상태</th>{!compact && <th className="numeric">실제 지급액</th>}</tr></thead><tbody>
    {rows.map((row) => <tr key={row.id}><td><button className="row-link" onClick={() => open({ type: 'payment', id: row.id })}>{row.id} <ArrowUpRight size={13} /></button></td><td>{row.agentName}</td><td>{row.counterparty}</td><td className="numeric amount">{money(row.amount)}</td><td><Badge {...paymentLabels[row.state]} loading={row.state === 'submitted' || row.state === 'checking'} /></td>{!compact && <td className="numeric amount">{amountText(row.moved)}</td>}</tr>)}
  </tbody></table></div>
}

export function Dashboard({ view, go, open }: { view: SecurityView; go: (path: string) => void; open: (record: RecordRef) => void }) {
  const supplier = view.company === 'supplier'
  const pending = view.payments.filter((row) => ['pending', 'checking', 'submitted'].includes(row.state)).reduce((total, row) => total + row.amount, 0)
  const blocked = view.payments.filter((row) => row.state === 'blocked').reduce((total, row) => total + row.amount, 0)
  const settled = view.payments.reduce((total, row) => total + (row.scenarioAmount ?? 0), 0)
  const confirmed = view.payments.filter((row) => row.moved !== null)
  const received = confirmed.reduce((total, row) => total + (row.moved ?? 0), 0)
  const incident = view.incident
  return <><PageHeading title="대시보드">{supplier ? '원두종결에 지급될 결제와 정산 증빙을 확인하세요.' : 'AI Agent는 속을 수 있어도, 기업의 자금까지 속아서는 안 됩니다.'}</PageHeading>
    <Metrics items={supplier ? [['결제 진행 금액', <Amount value={pending} />], ['모의 수취 확인', <Amount value={settled} />], ['확인된 실제 수취', <Amount value={confirmed.length ? received : null} />]] : [
      ['연결된 Agent', `${view.agents.filter((agent) => agent.connected).length}명`], ['결제 대기 금액', <Amount value={pending} />],
      ['차단된 결제 요청액', <Amount value={blocked} />], ['조사 중인 보안 사고', `${incident && !incident.reviewedAt ? 1 : 0}건`],
    ]} />
    {incident && !incident.reviewedAt && <div className="notice amber"><ShieldAlert size={20} /><div><strong>{incident.type}</strong><p>{incident.reporter} · {incident.status.text}</p></div><button className="button compact notice-action" onClick={() => go(`/incidents/${incident.id}`)}>사고 상세</button></div>}
    <div className="security-stack">
      <Card title="최근 결제 요청" icon={<Wallet size={18} />} action={<button className="text-button" onClick={() => go('/payments')}>결제·정산 <ArrowUpRight size={13} /></button>}><PaymentTable rows={[...view.payments].reverse()} open={open} compact={!supplier} /></Card>
      {!supplier && <div className="dashboard-grid">
        <Card title="연결된 외부 Agent" icon={<Link2 size={18} />} action={<button className="text-button" onClick={() => go('/agents')}>Agent 연동 <ArrowUpRight size={13} /></button>}>
          {view.agents.length ? <ul className="agent-links">{view.agents.map((agent) => <li key={agent.id}><button className="row-link" onClick={() => open({ type: 'agent', id: agent.id })}>{agent.name}</button><Badge text={agent.connected ? '연결됨' : '미연결'} tone={agent.connected ? 'green' : 'neutral'} /></li>)}</ul> : <Empty>연결된 외부 Agent가 없습니다.</Empty>}
        </Card>
        <Card title="최근 보안 활동" icon={<ActivityIcon size={18} />}><Timeline rows={view.trade.activity.slice(0, 7)} /></Card>
      </div>}
    </div>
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

export function Agents({ view, open, connect }: { view: SecurityView; open: (record: RecordRef) => void; connect: () => void }) {
  return <><PageHeading title="Agent 연동" action={<button className="button primary" onClick={connect}><Link2 size={16} />외부 Agent 연결</button>}>커피의 신이 운영하는 기존 Agent와 보호된 결제 서명 경로를 확인하세요.</PageHeading>
    <Card title="연결된 Agent" icon={<KeyRound size={18} />}>
      {view.agents.length ? <div className="table-wrap"><table><thead><tr><th>Agent / 소속 기업</th><th>Agent 식별자</th><th>연동 방식</th><th>연결 상태</th><th>결제 권한</th><th>최근 결제 요청</th><th>최근 활동 · KST</th></tr></thead><tbody>
        {view.agents.map((agent) => <tr key={agent.id}><td><button className="row-link" onClick={() => open({ type: 'agent', id: agent.id })}>{agent.name} <ArrowUpRight size={13} /></button><small>{companies[agent.company]}</small></td><td>{agent.identifier}</td><td>{agent.method}</td><td><Badge text={agent.connected ? '연결됨' : '미연결'} tone={agent.connected ? 'green' : 'neutral'} /></td><td><div className="status-cell"><span className="version-label">{agent.version}</span><Badge {...agent.status} /></div></td><td>{view.payments.filter((row) => row.agentId === agent.id).at(-1)?.id ?? '—'}</td><td>{timestamp(agent.lastActivity)}</td></tr>)}
      </tbody></table></div> : <Empty>연결된 외부 Agent가 없습니다.</Empty>}
    </Card>
  </>
}

export function RevocationStatus({ agent }: { agent: Agent }) {
  if (agent.revokeState === 'pending') return <SettlementAlert alert={{ title: '폐기 요청 처리 중', description: '금고의 응답을 기다리고 있습니다.', tone: 'amber' }} />
  if (agent.revokeState === 'failed') return <SettlementAlert alert={{ title: '권한 폐기 반영 실패', description: '현재 권한 상태를 확인한 뒤 다시 요청하세요.', tone: 'red' }} />
  if (!agent.active) return <SettlementAlert alert={{ title: '권한 폐기 반영 완료', description: '보호된 서명 경로의 최신 권한 조회에서 폐기 상태가 적용됩니다.', tone: 'blue' }} />
  return null
}

export function AgentDetails({ agent, rows, revoke, open }: { agent: Agent; rows: Payment[]; revoke: () => void; open: (record: RecordRef) => void }) {
  const latest = rows.at(-1)
  return <div className="panel-body security-stack">
    <section className="record-section"><h3>기본 정보</h3><Fields items={[
      ['이름 및 식별자', `${agent.name} · ${agent.identifier}`], ['소속 기업', companies[agent.company]], ['Agent 유형', '기업이 운영하는 외부 Agent'], ['연동 상태', `${agent.method} · ${agent.connected ? '연결됨' : '미연결'}`],
    ]} /></section>
    <section className="record-section"><h3>결제 권한</h3><Fields items={[
      ['허용 거래 상대방', agent.counterparty], ['최대 결제 금액', money(agent.limit)], ['결제 토큰', agent.token], ['유효기간 · KST', timestamp(agent.expires)], ['권한 식별자', agent.version], ['권한 상태', <Badge {...agent.status} />],
    ]} /></section>
    <RevocationStatus agent={agent} />
    {agent.active && <button className="button danger" disabled={agent.revokeState === 'pending'} onClick={revoke}><ShieldAlert size={16} />긴급 권한 폐기</button>}
    <section className="record-section"><h3>결제 보안 적용 범위</h3><Fields items={[
      ['Agent 인증 키 / 서명 키', '구매 Agent 서명'], ['보호된 서명 경로', agent.connected ? '연결됨' : '미연결'],
      ['권한 조회', 'HashKey Chain 권한 레지스트리'], ['최근 검사 결과', latest?.checkedPermission ?? '검사 내역 없음'],
    ]} /></section>
    <section><h3>권한 변경 이력</h3><Timeline rows={[...agent.history].reverse()} /></section>
    <section className="record-section"><h3>결제 요청</h3>{rows.length ? rows.map((payment) => <button className="button" key={payment.id} onClick={() => open({ type: 'payment', id: payment.id })}>{payment.id} · {paymentLabels[payment.state].text} <ArrowUpRight size={13} /></button>) : <p className="muted">수신된 결제 요청이 없습니다.</p>}</section>
  </div>
}

export function Payments({ view, filter, setFilter, open }: { view: SecurityView; filter: PaymentState | ''; setFilter: (value: PaymentState | '') => void; open: (record: RecordRef) => void }) {
  return <><PageHeading title="결제·정산">{view.company === 'supplier' ? '원두종결에 지급될 결제와 대금 수취를 확인하세요.' : '보호된 서명 경로로 수신된 결제 요청의 검사와 정산 결과를 확인하세요.'}</PageHeading><Card title="결제 요청" icon={<Wallet size={18} />} action={<label className="select-trade">결제 상태<select value={filter} onChange={(event) => setFilter(event.target.value as PaymentState | '')}><option value="">전체 상태</option>{Object.entries(paymentLabels).map(([value, label]) => <option key={value} value={value}>{label.text}</option>)}</select></label>}><PaymentTable rows={view.payments.filter((row) => !filter || row.state === filter)} open={open} /></Card></>
}

function PaymentPath({ state }: { state: PaymentState }) {
  const labels = ['결제 요청 수신', '최신 권한 검사', '기업의 결제 서명', 'HSP 결제', '정산 확인']
  const completed = state === 'settled' ? 5 : state === 'submitted' ? 3 : 1
  return <ol className="payment-path" aria-label="결제 처리 과정">{labels.map((text, index) => {
    const blocked = state === 'blocked' && index === 1
    const failed = state === 'failed' && index === 3
    const current = (state === 'checking' && index === 1) || (state === 'submitted' && index === 3)
    const status = blocked ? '신규 서명 차단' : failed ? '지급 실패' : current ? '진행 중' : index < completed ? '완료' : state === 'blocked' && index > 1 ? '미진행' : '대기'
    return <li key={text} className={blocked || failed ? 'stopped' : current ? 'current' : index < completed ? 'done' : ''}><span>{blocked || failed ? <CircleAlert size={16} /> : index < completed ? <Check size={16} /> : <ChevronRight size={15} />}{text}</span><small>{status}</small></li>
  })}</ol>
}

export function PaymentDetails({ row, supplier, open, incident }: { row: Payment; supplier: boolean; open: (record: RecordRef) => void; incident: () => void }) {
  return <div className="panel-body security-stack">
    <Metrics items={[
      ['결제 요청 금액', <Amount value={row.amount} />], [supplier ? '실제 수취 금액' : '실제 지급 금액', <Amount value={row.moved} />],
    ]} />
    <Fields items={[
      ['결제 상태', <Badge {...paymentLabels[row.state]} />], ['거래 상대방', row.counterparty],
      ['결제 요청 Agent', supplier ? row.agentName : <button className="row-link" onClick={() => open({ type: 'agent', id: row.agentId })}>{row.agentName} <ArrowUpRight size={13} /></button>],
      ['공개 권한 상태', row.currentVersion],
    ]} />
    {!supplier && <section><h3>결제 보안 검사</h3><PaymentPath state={row.state} /><Fields items={[
      ['요청 당시 권한', row.requestedVersion], ['검사 당시 권한', row.checkedPermission], ['권한 검사 시각 · KST', timestamp(row.checkedAt)], ['계약 및 거래 조건 검사', row.contractCheck ?? '검사 전'],
      ['신규 서명', row.signed], ['HSP 결제 제출', row.submitted], ['최종 검사 결과', row.reason ?? row.contractCheck ?? '확인 전'],
    ]} /></section>}
    <section><h3>관련 거래 및 증빙</h3><Fields items={[
      ['관련 거래 기록', <button className="row-link" onClick={() => open({ type: 'contract', id: row.contractId })}>{row.contractId} · 계약 조건 <ArrowUpRight size={13} /></button>],
      ['HSP Payment ID', row.reference ?? '해당 없음'], ['트랜잭션 해시', row.hspTx?.url ? <a href={row.hspTx.url} target="_blank" rel="noreferrer">{row.hspTx.hash}</a> : row.hspTx?.hash ?? '정산 트랜잭션 미확인'], ['정산 증빙', row.evidence],
      ...(row.txs ?? []).map(tx=>[tx.label,tx.url?.startsWith('https://') ? <a href={tx.url} target="_blank" rel="noreferrer">{tx.hash}</a> : tx.hash] as [string,ReactNode]),
      ...(row.scenarioAmount === undefined ? [] : [['시나리오 정산액', money(row.scenarioAmount)] as [string, ReactNode]]),
      ...(!supplier && row.incidentId ? [['관련 보안 사고', <button className="row-link" onClick={incident}>{row.incidentId} <ArrowUpRight size={13} /></button>] as [string, ReactNode]] : []),
    ]} /></section>
    {!supplier && <section><h3>검사 및 처리 이력</h3><Timeline rows={row.history} /></section>}
  </div>
}

export function Incidents({ view, detail, go, open, review, revoke, report }: { view: SecurityView; detail: boolean; go: (path: string) => void; open: (record: RecordRef) => void; review: (id: string) => void; revoke: (id: string) => void; report: () => void }) {
  const incident = view.incident
  const agent = view.agents.find((row) => row.id === incident?.agentId)
  if (!incident || !detail) return <><PageHeading title="보안 사고 관리" action={!incident && view.payments.some((row) => row.id === 'PAY-001') && <button className="button" onClick={report}>결제 요청 이상 신고</button>}>신고된 사고의 대응과 관련 결제의 자산 이동 내역을 확인하세요.</PageHeading><Card title="보안 사고" icon={<ShieldAlert size={18} />}>
    {incident ? <div className="table-wrap"><table><thead><tr><th>사고 ID</th><th>영향받은 Agent</th><th>사고 유형</th><th>인지 시각 · KST</th><th>대응 상태</th><th>관련 결제</th></tr></thead><tbody><tr><td><button className="row-link" onClick={() => go(`/incidents/${incident.id}`)}>{incident.id} <ArrowUpRight size={13} /></button></td><td>{agent?.name}</td><td>{incident.type}</td><td>{timestamp(incident.detectedAt)}</td><td><Badge {...incident.status} /></td><td>{incident.payments.length}건</td></tr></tbody></table></div> : <Empty>기록된 보안 사고가 없습니다.</Empty>}
  </Card></>
  const payments = view.payments.filter((row) => incident.payments.includes(row.id))
  const total = payments.reduce((sum, row) => sum + row.amount, 0)
  const blocked = payments.filter((row) => row.state === 'blocked').reduce((sum, row) => sum + row.amount, 0)
  const confirmed = payments.filter((row) => row.moved !== null)
  const moved = confirmed.reduce((sum, row) => sum + (row.moved ?? 0), 0)
  return <><button className="text-button back" onClick={() => go('/incidents')}><ArrowLeft size={15} />사고 목록</button><PageHeading title={incident.type} action={<Badge {...incident.status} />}>{incident.id} · {agent?.name}</PageHeading>
    <Card title="사고 개요" icon={<ShieldAlert size={18} />} action={agent?.active && <button className="button danger compact" disabled={agent.revokeState === 'pending'} onClick={() => revoke(agent.id)}>긴급 권한 폐기</button>}><div className="contract-body"><Fields items={[
      ['영향받은 Agent', <button className="row-link" onClick={() => open({ type: 'agent', id: incident.agentId })}>{agent?.name ?? incident.agentId} <ArrowUpRight size={13} /></button>],
      ['사고 신고 주체', incident.reporter], ['인지 시각 · KST', timestamp(incident.detectedAt)], ['현재 결제 권한', agent && <Badge {...agent.status} />], ['폐기 반영 시각 · KST', timestamp(incident.revokedAt)],
    ]} /><p className="panel-note">금고 권한은 HashKey Chain에서 관리됩니다. Sepolia 지급 여부는 정산 증빙에서 별도로 확인합니다.</p></div></Card>
    {agent && <div className="security-section"><RevocationStatus agent={agent} /></div>}
    <section className="security-section"><h2>피해 범위</h2><Metrics items={[
      ['관련 결제 요청 금액', <Amount value={total} />], ['차단된 결제 요청액', <Amount value={blocked} />], ['확인된 실제 지급액', <Amount value={confirmed.length ? moved : null} />, '이 사고의 확인된 결제 요청 기준'], ['추가 확인 필요', `${incident.reviewedAt ? payments.length - confirmed.length : payments.length}건`],
    ]} /></section>
    <div className="security-stack"><Card title="관련 결제 요청" icon={<Wallet size={18} />}><PaymentTable rows={payments} open={open} /></Card>
      <Card title="사고 타임라인" icon={<ActivityIcon size={18} />} action={incident.reviewedAt ? <Badge text="검토 완료" tone="green" /> : blocked > 0 && <button className="button primary compact" onClick={() => review(incident.id)}><CircleCheck size={15} />사고 검토 및 문서 격리</button>}>
        <Timeline rows={incident.timeline} record={(id) => { const row = incident.timeline.find((event) => event.id === id); if (row) open({ type: row.record, id: row.recordId }) }} />
      </Card>
    </div>
  </>
}

export function DeveloperSettings({ view, go }: { view: SecurityView; go: (path: string) => void }) {
  const connected = view.agents.some((agent) => agent.connected)
  return <><PageHeading title="개발자 설정">기업의 기존 Agent와 결제 서명 시스템을 연결하는 구성입니다.</PageHeading>
    <div className="security-stack">
      <Card title="Agent API 연동" icon={<Code2 size={18} />} action={<button className="text-button" onClick={() => go('/agents')}>Agent 연동 <ArrowUpRight size={13} /></button>}><div className="contract-body"><Fields items={[
        ['API 연결 상태', view.agents.some((agent) => agent.connected && agent.method === 'API') ? '연결됨' : '연동 예정'], ['연결된 Agent', `${view.agents.length}개`], ['결제 요청 인터페이스', 'Agent 식별자, 권한 식별자, 결제 금액·토큰, 거래처, 계약 참조'], ['SDK 연동 안내', '기업 개발자가 기존 결제 요청 흐름에 SDK를 연결합니다. 설치 및 API 키 발급은 연동 예정입니다.'],
      ]} /></div></Card>
      <Card title="기업 결제 시스템" icon={<KeyRound size={18} />}><div className="contract-body"><Fields items={[
        ['보호된 서명 시스템', connected ? '연결됨' : '연동 예정'], ['결제 지갑 주소', '연동 예정'], ['서명 전 권한 검사', 'Payment Guard 검사 통과 후 기업 서명 시스템에서 서명하도록 구성'], ['서명 키 관리', '기업 결제 시스템에서 별도 관리'],
      ]} /></div></Card>
      <Card title="HashKey 연동" icon={<FileText size={18} />}><div className="contract-body"><Fields items={[
        ['대상 네트워크', view.network ?? '확인 중'], ['권한 관리', 'AgentVault'], ['HSP',view.hspMode ?? '확인 중'],
      ]} /></div></Card>
    </div>
  </>
}

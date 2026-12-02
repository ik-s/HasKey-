import type { Activity, Tone } from './apiClient'
import { companies, type Agent, type AgentConnection, type Company, type Incident, type Payment, type Scenario, type SecurityApi, type SecurityView } from './securityApi'

const key = 'haskey.demo.v2'
const tradeId = 'TRD-2026-001'
const contractId = 'CTR-001-V1'
const original = 'AGT-BEANLAB-01'
const replacement = 'AGT-BEANLAB-02'
const incidentId = 'INC-2026-001'
const payer = '빈랩 구매 Agent'
const guard = 'HasKey? Payment Guard'
const admin = '빈랩 관리자'
const reporter = '빈랩 보안 담당자'
type TimerJob = 'contract' | 'block' | 'submit' | 'settle' | 'revoke'
type State = {
  phase: number; company: Company; times: Record<number, string>; revoked: Record<string, string>;
  custom: (AgentConnection & { at: string })[]; failRevocation: boolean; rejectedAt?: string;
  revocation?: { id: string; status: 'pending' | 'failed'; at: string };
  job?: { kind: TimerJob; due: number };
}
const initial = (): State => ({ phase: 0, company: 'buyer', times: {}, revoked: {}, custom: [], failRevocation: false })
const steps: [string, string, Scenario[]][] = [
  ['시작 대기', '외부 Agent 연동 및 정상 거래 시작을 누르세요.', ['start']],
  ['외부 Agent 연동', '외부 계약과 PAY-001이 이어서 표시됩니다.', []],
  ['외부 계약 · 결제 요청 수신', '키 탈취 정황을 모의 신고하세요.', ['detect']],
  ['키 탈취 정황 신고', '빈랩의 보안 사고 상세에서 G1 결제 권한을 폐기하세요.', []],
  ['긴급 권한 폐기 반영', '기존 결제 요청 실행 시도를 누르세요.', ['attempt']],
  ['서명 전 결제 차단', '사고 상세에서 PAY-001의 지급 여부 확인을 완료하세요.', []],
  ['사고 경위 및 지급 여부 확인', '신규 Agent 연결을 누르세요.', ['replace']],
  ['신규 외부 Agent 연결', 'PAY-002의 정상 결제를 진행하세요.', ['settle']],
  ['정상 결제 지급 중', 'Mock HSP 정산 결과를 확인하는 중입니다.', []],
  ['HSP 정상 결제 및 정산 확인', '공급기업 화면에서 정산 증빙을 확인할 수 있습니다.', ['retry']],
]

function activity(id: string, title: string, description: string, time: string, actor: string, tone: Tone = 'blue'): Activity {
  return { id, title, description, time, actor, tone }
}

function toView(state: State, scope: 'workspace' | 'operator'): SecurityView {
  const { phase, times, revoked, company, revocation, job } = state
  const [title, next, available] = steps[phase]
  const demo = scope === 'operator'
    ? { step: Math.min(8, phase), title, next, available: job ? [] : available, failRevocation: state.failRevocation, duplicateRejected: !!state.rejectedAt }
    : { step: 0, title: '', next: '', available: [], failRevocation: false, duplicateRejected: false }
  const agents: Agent[] = []
  const fixture = (id: string, name: string): AgentConnection => ({ name, identifier: id, method: 'API', counterparty: companies.supplier, limit: 1000, token: 'USDC', expires: '2026-12-31T14:59:59Z' })
  function addAgent(config: AgentConnection, version: string, at: string) {
    const id = config.identifier
    const revokedAt = revoked[id]
    const history = [activity(`${id}-connection`, '외부 Agent 연동 완료', `${config.method} · 결제 서명 경로 연결 (Mock)`, at, '빈랩 개발자'), activity(`${id}-grant`, `결제 권한 ${version} 등록`, `${config.limit.toLocaleString('en-US')} ${config.token} · ${config.counterparty}`, at, admin)]
    if (revocation?.id === id) history.push(activity(`${id}-revocation`, revocation.status === 'failed' ? '권한 폐기 반영 실패' : '권한 폐기 요청', version, revocation.at, admin, revocation.status === 'failed' ? 'red' : 'amber'))
    if (revokedAt) history.push(activity(`${id}-revoke`, `권한 ${version} 폐기 반영`, '최신 권한 조회에서 폐기 확인 (Mock)', revokedAt, 'HashKey Chain 권한 레지스트리', 'red'))
    agents.push({ ...config, id, company: 'buyer', duty: '외부 결제 요청', version, connected: true, active: !revokedAt,
      status: revokedAt ? { text: '폐기됨', tone: 'red' } : { text: '유효', tone: 'green' },
      revokeState: revocation?.id === id ? revocation.status : undefined, lastActivity: history.at(-1)?.time ?? at, history,
    })
  }
  if (company === 'buyer') {
    if (phase >= 1) addAgent(fixture(original, payer), 'G1', times[1])
    if (phase >= 7) addAgent(fixture(replacement, '빈랩 신규 구매 Agent'), 'G2', times[7])
    state.custom.forEach((agent, index) => addAgent(agent, `M${index + 1}`, agent.at))
  }

  const payments: Payment[] = []
  const pay = (id: string, agentId: string, agentName: string, version: string, recordedAt: string): Payment => ({
    id, tradeId, contractId, agentId, agentName, amount: 1000, moved: null, counterparty: company === 'buyer' ? companies.supplier : companies.buyer,
    requestedVersion: version, currentVersion: revoked[agentId] ? `${version} · 폐기됨` : `${version} · 유효`, checkedPermission: '검사 전', state: 'pending',
    signed: '미발급', submitted: '미제출', hsp: '미호출', evidence: '지급 결과 확인 전',
    history: [activity(`${id}-receive`, '결제 요청 수신', `외부 Agent · ${version} · 계약 v1 참조`, recordedAt, guard)],
  })
  if (phase >= 2) {
    const row = pay('PAY-001', original, payer, 'G1', times[2])
    if (phase >= 3) row.incidentId = incidentId
    if (job?.kind === 'block') row.state = 'checking'
    if (phase >= 5) {
      Object.assign(row, { state: 'blocked', moved: 0, checkedPermission: 'G1 · 폐기됨', checkedAt: times[5], contractCheck: '계약 v1 유효 · 권한 검사에서 중단', reason: '폐기된 Agent 권한', evidence: '조사 대상 PAY-001의 지급액 0 USDC · 보호된 경로에서 서명 및 HSP 제출 기록 없음' })
      row.history.push(activity('blocked', '권한 검사 · 신규 서명 차단', 'G1 폐기 확인 · 신규 서명 미발급 · HSP 미제출', times[5], guard, 'red'), activity('movement', '조사 대상 지급 확인', 'PAY-001의 확인된 실제 지급액 0 USDC', times[5], reporter, 'green'))
    }
    payments.push(row)
  }
  if (phase >= 7) {
    const row = pay('PAY-002', replacement, '빈랩 신규 구매 Agent', 'G2', times[7])
    if (job?.kind === 'submit') row.state = 'checking'
    if (phase >= 8) {
      Object.assign(row, { state: 'submitted', checkedPermission: 'G2 · 유효', checkedAt: times[8], contractCheck: '계약 v1 · 상대방, 토큰 및 금액 일치 (Mock)', signed: '발급 모의 처리', submitted: '제출 모의 처리', hsp: '요청 모의 처리' })
      row.history.push(activity('pass', '최신 권한과 계약 조건 검사 통과', 'G2 유효 · 계약 v1 참조', times[8], guard), activity('sign', '기업 서명 시스템 · Mock 발급', '보호된 기업 서명 경로', times[8], '빈랩 결제 서명 시스템'), activity('submit', 'HSP 결제 제출 모의 처리', 'PAY-002 · 1,000 USDC', times[8], 'HSP (Mock)'))
    }
    if (phase >= 9) {
      Object.assign(row, { state: 'settled', moved: 0, scenarioAmount: 1000, hsp: '정산 결과 모의 확인', reference: 'MOCK-HSP-PAY-002', evidence: '모의 수취 확인 1,000 USDC · 실제 메인넷 지급 0 USDC' })
      row.history.push(activity('settle', 'Mock 정산 확인', '1,000 USDC 모의 수취 · 실제 지급 0 USDC', times[9], 'HSP (Mock)', 'green'))
    }
    if (state.rejectedAt) row.history.push(activity('duplicate', '중복 결제 요청 거절', '기존 정산 결과 반환 · 추가 지급 없음', state.rejectedAt, guard, 'amber'))
    payments.push(row)
  }

  const timeline: Incident['timeline'] = []
  function log(id: string, title: string, detail: string, at: string | undefined, actor: string, record: Incident['timeline'][number]['record'], recordId: string, tone: Tone = 'blue') {
    if (at) timeline.push({ ...activity(id, title, detail, at, actor, tone), record, recordId })
  }
  log('connection', '외부 Agent 연동 완료', 'API로 외부 Agent와 보호된 서명 경로 연결 (Mock)', times[1], '빈랩 개발자', 'agent', original)
  log('grant', '결제 권한 G1 등록', '허용 상대방 생두 공급사 · 1,000 USDC', times[1], admin, 'agent', original)
  log('request', '결제 요청 수신', 'PAY-001 · 외부에서 체결된 계약 v1 · 1,000 USDC', times[2], guard, 'payment', 'PAY-001')
  log('report', 'Agent 인증 키 탈취 정황 신고', '빈랩이 신고한 모의 사고', times[3], reporter, 'agent', original, 'amber')
  log('revoke-request', '긴급 권한 폐기 요청', 'G1 결제 권한', times[10], admin, 'agent', original, 'amber')
  log('revoke-failed', '권한 폐기 상태 반영 실패', 'G1에 변경 사항이 반영되지 않았습니다.', times[11], 'HashKey Chain 권한 레지스트리 (Mock)', 'agent', original, 'red')
  log('revoke', '온체인 폐기 상태 반영', 'G1 폐기 확인 (Mock) · 외부 계약 v1 유효', revoked[original], 'HashKey Chain 권한 레지스트리 (Mock)', 'agent', original, 'red')
  log('check', '기존 결제 요청 최신 권한 검사', 'PAY-001의 서명 경로에서 G1 조회', times[5], guard, 'payment', 'PAY-001')
  log('blocked', '신규 결제 서명 차단', 'G1 폐기 · HSP 미제출', times[5], guard, 'payment', 'PAY-001', 'red')
  log('movement', '조사 대상 지급 여부 확인', 'PAY-001 실제 지급 0 USDC · 확인 범위는 해당 요청', times[6], reporter, 'payment', 'PAY-001', 'green')
  timeline.sort((a, b) => a.time.localeCompare(b.time))

  if (company === 'supplier') {
    for (const row of payments) {
      row.incidentId = undefined
      row.history = []
      row.checkedAt = undefined
      row.contractCheck = undefined
      row.evidence = row.state === 'blocked' ? '관련 결제의 HSP 제출 및 대금 수취 없음' : row.evidence
    }
  }

  const knownPayments = new Set(payments.map((row) => row.id))
  return { company, agents, payments, demo,
    trade: { id: tradeId, item: '콜롬비아 수프리모', qty: 100, price: 10, amount: 1000,
      contract: phase >= 2 ? { id: contractId, version: 'v1', status: { text: '유효', tone: 'green' }, registration: '외부 계약 참조 (Mock)', registeredAt: times[2] } : undefined,
      agents: agents.map(({ id }) => id), activity: company === 'supplier' ? [] : [...timeline, ...payments.flatMap((row) => row.history.filter((event) => event.id === 'settle' || event.id === 'duplicate')), ...agents.filter((agent) => agent.id !== original).flatMap((agent) => agent.history)].sort((a, b) => b.time.localeCompare(a.time)),
    },
    incident: company === 'buyer' && phase >= 3 ? { id: incidentId, agentId: original, type: 'Agent 인증 키 탈취 의심', reporter, detectedAt: times[3], revokedAt: revoked[original], reviewedAt: times[6], payments: ['PAY-001'].filter((id) => knownPayments.has(id)), timeline,
      status: phase >= 6 ? { text: '검토 완료', tone: 'green' } : phase >= 5 ? { text: '지급 여부 확인 필요', tone: 'amber' } : phase >= 4 ? { text: '권한 폐기 반영 완료', tone: 'amber' } : { text: '대응 필요', tone: 'red' },
    } : undefined,
  }
}

let memory = initial()
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()
const now = () => new Date().toISOString()
const newJob = (kind: TimerJob, delay = 1000) => ({ kind, due: Date.now() + delay })

function read(): State {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? memory }
  catch { return memory }
}

function lock<T>(task: () => T): Promise<T> {
  return navigator.locks ? navigator.locks.request(key, task) : Promise.resolve().then(task)
}

function complete(state: State, kind: TimerJob) {
  if (kind === 'revoke') {
    const attempt = state.revocation
    if (!attempt) return
    if (state.failRevocation) {
      write({ ...state, failRevocation: false, job: undefined, revocation: { ...attempt, status: 'failed' }, times: attempt.id === original ? { ...state.times, 11: now() } : state.times })
    } else {
      const updated = { ...state, revoked: { ...state.revoked, [attempt.id]: now() }, revocation: undefined, job: undefined }
      if (attempt.id === original && state.phase === 3) advance(updated, 4)
      else write(updated)
    }
    return
  }
  if (kind === 'contract') advance(state, 2)
  if (kind === 'block') advance(state, 5)
  if (kind === 'submit') advance(state, 8, newJob('settle', 1500))
  if (kind === 'settle') advance(state, 9)
}

function notify() {
  clearTimeout(timer)
  const job = read().job
  if (job && listeners.size) timer = setTimeout(() => void lock(() => {
    const state = read()
    if (state.job && state.job.due <= Date.now()) complete(state, state.job.kind)
    else notify()
  }), Math.max(0, job.due - Date.now()))
  for (const callback of listeners) callback()
}

function write(state: State) {
  memory = state
  try { localStorage.setItem(key, JSON.stringify(state)) } catch { /* This tab retains the snapshot. */ }
  notify()
}

function advance(state: State, phase: number, job?: State['job']) { write({ ...state, phase, times: { ...state.times, [phase]: now() }, job }) }
function reportIncident(state: State) {
  if (state.revoked[original]) advance({ ...state, times: { ...state.times, 3: now() } }, 4)
  else advance(state, 3)
}
function onStorage(event: StorageEvent) { if (event.key === key) notify() }

export const securityMock: SecurityApi = {
  mode: 'mock', network: 'HashKey Chain',
  async read(scope) { return toView(read(), scope) },
  setWorkspace(company) { return lock(() => write({ ...read(), company })) },
  setRevocationFailure(failRevocation) { return lock(() => write({ ...read(), failRevocation })) },
  run(scenario) {
    return lock(() => {
      const state = read()
      if (scenario === 'reset') { write(initial()); return }
      if (state.job || !steps[state.phase][2].includes(scenario)) throw new Error('현재 단계에서는 실행할 수 없습니다.')
      if (scenario === 'start') advance(state, 1, newJob('contract', 1900))
      if (scenario === 'detect') reportIncident(state)
      if (scenario === 'attempt') write({ ...state, job: newJob('block', 1100) })
      if (scenario === 'replace') advance(state, 7)
      if (scenario === 'settle') {
        if (state.revoked[replacement]) throw new Error('G2가 폐기되어 결제 요청을 진행할 수 없습니다.')
        write({ ...state, job: newJob('submit', 1100) })
      }
      if (scenario === 'retry') write({ ...state, rejectedAt: now() })
    })
  },
  connect(input) {
    return lock(() => {
      const state = read()
      if (state.company !== 'buyer') throw new Error('기업 관리자 권한이 필요합니다.')
      if ([original, replacement].includes(input.identifier) || state.custom.some((row) => row.identifier === input.identifier)) throw new Error('이미 사용 중인 Agent 식별자입니다.')
      const expiry = Date.parse(input.expires)
      if (!input.identifier.trim() || !input.name.trim() || !input.counterparty.trim() || !Number.isFinite(input.limit) || input.limit <= 0 || !Number.isFinite(expiry) || expiry <= Date.now() || !['API', 'SDK'].includes(input.method) || input.token !== 'USDC') throw new Error('Agent 식별자, 권한 조건과 앞으로의 유효기간을 확인하세요.')
      write({ ...state, custom: [...state.custom, { ...input, at: now() }] })
    })
  },
  report(agentId) {
    return lock(() => {
      const state = read()
      if (state.company !== 'buyer' || agentId !== original || state.phase !== 2 || state.job) throw new Error('현재 신고할 수 있는 데모 사고가 없습니다.')
      reportIncident(state)
    })
  },
  revoke(id) {
    return lock(() => {
      const state = read()
      if (state.company !== 'buyer' || !toView(state, 'workspace').agents.find((row) => row.id === id && row.active)) throw new Error('자사 Agent의 유효한 결제 권한만 폐기할 수 있습니다.')
      if (state.job) throw new Error('다른 Mock 처리 완료 후 다시 시도하세요.')
      const at = now()
      write({ ...state, revocation: { id, status: 'pending', at }, times: id === original ? { ...state.times, 10: state.times[10] ?? at } : state.times, job: newJob('revoke', 1600) })
    })
  },
  review(id) {
    return lock(() => {
      const state = read()
      if (state.company !== 'buyer' || id !== incidentId || state.phase !== 5 || state.job) throw new Error('현재 확인할 수 있는 사고가 없습니다.')
      advance(state, 6)
    })
  },
  subscribe(change) {
    if (!listeners.size) window.addEventListener('storage', onStorage)
    listeners.add(change)
    notify()
    return () => {
      listeners.delete(change)
      if (!listeners.size) { clearTimeout(timer); window.removeEventListener('storage', onStorage) }
    }
  },
}

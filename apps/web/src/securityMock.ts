import type { Activity, Label } from './apiClient'
import { companies, type Agent, type Company, type Incident, type Payment, type Scenario, type SecurityApi, type SecurityView } from './securityApi'

const key = 'offchase.security.demo.v1'
const tradeId = 'TRD-2026-001'
const contractId = 'CTR-001-V1'
const original = 'AGT-BEANLAB-01'
const supplier = 'AGT-SUPPLIER-01'
const replacement = 'AGT-BEANLAB-02'
const originalPayment = 'PAY-001'
const replacementPayment = 'PAY-002'
const incidentId = 'INC-2026-001'

type State = { phase: number; times: Record<number, string>; revoked: Record<string, string>; due?: number }
const initial = (): State => ({ phase: 0, times: {}, revoked: {} })
const steps: [string, string, Scenario[]][] = [
  ['시작 대기', 'Agent 권한 부여 및 협상 시작을 누르세요.', ['start']],
  ['거래 권한 부여', '구매·공급 Agent가 자동으로 계약을 체결합니다.', []],
  ['거래 협의 및 계약 체결', '키 탈취 정황 발생을 눌러 사고를 시뮬레이션하세요.', ['detect']],
  ['Agent 키 탈취 의심', '빈랩 워크스페이스의 Agent 권한 관리에서 구매 Agent 권한을 폐기하세요.', []],
  ['긴급 권한 폐기', '이전 결제 요청 실행 시도를 누르세요.', ['attempt']],
  ['서명 전 결제 차단', '보안 사고 상세에서 피해 범위 확인을 완료하세요.', []],
  ['사고 경위 및 피해 범위 확인', '새로운 Agent 등록 및 권한 부여를 누르세요.', ['replace']],
  ['정상 거래 재개', '정상 결제 실행을 누르세요.', ['settle']],
  ['정상 결제 처리 중', 'Mock 정산 결과를 확인하는 중입니다.', []],
  ['HSP 기반 정상 정산', '기존 요청은 차단 상태로 남고 새 요청만 정산됐습니다.', []],
]

function activity(id: string, title: string, description: string, time: string, tone: Label['tone'] = 'blue'): Activity {
  return { id, title, description, time, tone }
}

function toView(state: State): SecurityView {
  const { phase, times, revoked } = state
  const [title, next, available] = steps[phase]
  const grant = (id: string, company: Company, granted: number, version: string, duty: string): Agent => {
    const compromised = id === original && phase >= 3
    const name = id === supplier ? '공급 Agent' : id === replacement ? '신규 구매 Agent' : '구매 Agent'
    const counterparty = companies[company === 'buyer' ? 'supplier' : 'buyer']
    const revokedAt = revoked[id]
    const history = [activity(`${id}-grant`, `거래 권한 ${version} 부여`, `${companies[company]} · 1,000 USDC · ${counterparty}`, times[granted])]
    if (compromised) history.push(activity(`${id}-suspect`, 'Agent 인증 키 탈취 정황', 'Mock 신고 · 기업 자금 지갑의 마스터 키와 별개의 인증 수단', times[3], 'amber'))
    if (revokedAt) history.push(activity(`${id}-revoke`, `거래 권한 ${version} 폐기`, '기존 권한으로 새로운 결제 서명 요청 제한', revokedAt, 'red'))
    history.sort((a, b) => a.time.localeCompare(b.time))
    const lastActivity = revokedAt || (compromised ? times[3] : (id === replacement ? times[9] || times[8] || times[7] : times[2] || times[1]))
    return { id, company, name, duty, identifier: id, version, status: revokedAt ? { text: '폐기됨', tone: 'red' } : compromised ? { text: '유효 · 탈취 의심', tone: 'amber' } : { text: '유효', tone: 'green' }, active: !revokedAt, limit: 1000, token: 'USDC', counterparty, expires: '2026-12-31T14:59:00Z', lastActivity, history }
  }

  const agents = phase >= 1 ? [grant(original, 'buyer', 1, 'v1', '계약 협의 및 결제 요청'), grant(supplier, 'supplier', 1, 'v1', '공급 계약 협의 및 정산 확인')] : []
  if (phase >= 7) agents.push(grant(replacement, 'buyer', 7, 'v2', '기존 계약의 결제 재개'))
  const payments: Payment[] = []
  if (phase >= 2) payments.push({
    id: originalPayment, tradeId, contractId, agentId: original, agentName: '구매 Agent', amount: 1000, moved: 0,
    requestedVersion: 'v1', currentVersion: revoked[original] ? '없음 · v1 폐기' : 'v1',
    checkedPermission: phase >= 5 ? '폐기됨 · v1' : '검사 전', state: phase >= 5 ? 'blocked' : 'pending',
    reason: phase >= 5 ? '유효하지 않은 Agent 권한 · 결제 서명 전 차단' : undefined,
    signed: '미서명', submitted: '미제출', hsp: '미호출', evidence: phase >= 5 ? 'Mock 권한 검사 기록 · 폐기된 v1 확인 · 실제 지급 0 USDC' : '결제 실행 시 권한 검사를 진행합니다.',
  })
  if (phase >= 7) payments.push({
    id: replacementPayment, tradeId, contractId, agentId: replacement, agentName: '신규 구매 Agent', amount: 1000, moved: 0,
    scenarioAmount: phase >= 9 ? 1000 : undefined,
    requestedVersion: 'v2', currentVersion: revoked[replacement] ? '없음 · v2 폐기' : 'v2',
    checkedPermission: phase >= 8 ? '유효 · v2 (Mock 검사 시점)' : '검사 전',
    state: phase >= 9 ? 'settled' : phase === 8 ? 'submitted' : 'pending',
    signed: phase >= 8 ? '서명 모의 처리' : '미서명', submitted: phase >= 8 ? '제출 모의 처리' : '미제출',
    hsp: phase >= 9 ? '정산 결과 모의 확인' : phase === 8 ? '요청 모의 처리' : '미호출',
    reference: phase >= 9 ? 'MOCK-HSP-PAY-002' : undefined,
    evidence: phase >= 9 ? 'Mock HSP 정산 결과 확인 · 실제 자산 이전 없음' : '기존 유효 계약 CTR-001-V1 참조',
  })

  const isReviewed = phase >= 6
  const timeline: Incident['timeline'] = []
  function log(step: number, id: string, text: string, detail: string, record: Incident['timeline'][number]['record'], recordId: string, tone: Label['tone'] = 'blue', at?: string) {
    if (phase >= step) timeline.push({ ...activity(id, text, detail, at ?? times[step], tone), record, recordId })
  }
  log(1, 'grant', '거래 권한 부여', '빈랩과 생두 공급사가 각 Agent에 권한 v1을 부여했습니다.', 'agent', original)
  log(2, 'negotiate', '기업 간 거래 협의', '콜롬비아 수프리모 100kg · 10 USDC/kg 조건에 합의했습니다.', 'contract', contractId)
  log(2, 'contract', '계약 v1 등록', '계약 금액 1,000 USDC · Mock 등록 기록', 'contract', contractId)
  log(2, 'request', '결제 요청 생성', 'PAY-001 · 1,000 USDC · 구매 Agent 권한 v1', 'payment', originalPayment)
  log(3, 'detect', 'Agent 인증 키 탈취 정황 발견', '구매 Agent 인증 키에 대한 Mock 사고 정황이 기록됐습니다.', 'agent', original, 'amber')
  if (revoked[original]) log(1, 'revoke', '빈랩의 긴급 권한 폐기', '구매 Agent 권한 v1 폐기 · 기업 간 계약 v1 유효', 'agent', original, 'red', revoked[original])
  log(5, 'attempt', '기존 결제 요청 실행 시도', 'PAY-001이 서명 전 권한 검사에 전달됐습니다.', 'payment', originalPayment)
  log(5, 'blocked', '권한 검사 및 결제 차단', '권한 v1 폐기 확인 · 결제 서명 전 차단 · HSP 미호출', 'payment', originalPayment, 'red')
  log(5, 'movement', '자산 이동 확인', 'PAY-001 요청액 1,000 USDC · 실제 지급 0 USDC', 'payment', originalPayment, 'green')
  log(6, 'review', '사고 경위 및 피해 범위 검토 완료', '관련 요청 1건의 검사 기록과 실제 지급액을 확인했습니다.', 'payment', originalPayment, 'green')
  log(7, 'resume', '신규 Agent로 기존 계약 재개', '신규 구매 Agent에 v2 부여 · 계약 v1을 참조해 PAY-002 생성', 'agent', replacement)
  log(8, 'submit', '정상 결제 실행', 'PAY-002 · 유효 권한 v2 · Mock 제출 처리', 'payment', replacementPayment)
  log(9, 'settle', '새 결제 요청 정산 확인', 'PAY-002 · 모의 지급 1,000 USDC · 실제 자산 이동 0 USDC', 'payment', replacementPayment, 'green')
  timeline.sort((a, b) => a.time.localeCompare(b.time))

  return {
    agents, payments,
    demo: { step: Math.min(8, phase), title, next, available: phase === 2 && revoked[original] ? ['detect'] : available },
    trade: {
      id: tradeId, item: '콜롬비아 수프리모', qty: 100, price: 10, amount: 1000,
      contract: phase >= 2 ? { id: contractId, version: 'v1', status: { text: '유효', tone: 'green' }, registration: 'Mock 등록 기록', registeredAt: times[2] } : undefined,
      agents: agents.map(({ id }) => id), activity: [...timeline].reverse(),
      messages: phase >= 2 ? [
        { id: 'buyer', role: 'buyer', text: '콜롬비아 수프리모 100kg을 kg당 10 USDC에 구매하고 싶습니다.' },
        { id: 'supplier', role: 'supplier', text: '해당 조건으로 공급 가능합니다. 계약 금액은 1,000 USDC입니다.' },
        { id: 'contract', role: 'system', text: '계약 v1 등록 · 구매 Agent 권한 v1으로 결제 요청 PAY-001 생성' },
        ...(phase >= 7 ? [{ id: 'resume', role: 'system' as const, text: '신규 구매 Agent가 기존 계약 v1을 참조해 PAY-002를 생성했습니다.' }] : []),
      ] : [],
    },
    incident: phase >= 3 ? {
      id: incidentId, agentId: original, type: 'Agent 인증 키 탈취 의심', detectedAt: times[3], revokedAt: revoked[original], reviewedAt: times[6], payments: [originalPayment],
      status: isReviewed ? { text: '검토 완료', tone: 'green' } : phase >= 5 ? { text: '피해 범위 확인 필요', tone: 'amber' } : phase >= 4 ? { text: '권한 폐기 완료', tone: 'amber' } : { text: '대응 필요', tone: 'red' },
      timeline: timeline.filter((row) => !['resume', 'submit', 'settle'].includes(row.id)),
    } : undefined,
  }
}

let memory = initial()
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

function read(): State {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? memory }
  catch { return memory }
}

function lock<T>(task: () => T): Promise<T> {
  return navigator.locks ? navigator.locks.request(key, task) : Promise.resolve().then(task)
}

function schedule(state: State) {
  clearTimeout(timer)
  if (state.due === undefined || !listeners.size) return
  timer = setTimeout(() => void lock(() => {
    const current = read()
    if (current.due !== undefined && current.due <= Date.now()) advance(current, current.phase + 1)
    else schedule(current)
  }), Math.max(0, state.due - Date.now()))
}

function notify() {
  schedule(read())
  for (const callback of listeners) callback()
}

function write(state: State) {
  memory = state
  try { localStorage.setItem(key, JSON.stringify(state)) } catch { /* This tab retains the snapshot. */ }
  notify()
}

function advance(state: State, phase: number, delay?: number) {
  write({ ...state, phase, times: { ...state.times, [phase]: new Date().toISOString() }, due: delay === undefined ? undefined : Date.now() + delay })
}

function onStorage(event: StorageEvent) { if (event.key === key) notify() }

export const securityMock: SecurityApi = {
  mode: 'mock', network: 'HashKey Chain',
  async read() { return toView(read()) },
  run(scenario) {
    return lock(() => {
      const state = read()
      if (scenario === 'reset') { write(initial()); return }
      if (!steps[state.phase][2].includes(scenario)) throw new Error('현재 단계에서는 실행할 수 없습니다.')
      if (scenario === 'settle' && state.revoked[replacement]) throw new Error('신규 Agent 권한이 폐기되었습니다. 데모를 초기화해 다시 진행하세요.')
      if (scenario === 'start') advance(state, 1, 1800)
      if (scenario === 'detect') {
        if (state.revoked[original]) {
          const now = new Date().toISOString()
          advance({ ...state, times: { ...state.times, 3: now } }, 4)
        } else advance(state, 3)
      }
      if (scenario === 'attempt') advance(state, 5)
      if (scenario === 'replace') advance(state, 7)
      if (scenario === 'settle') advance(state, 8, 1800)
    })
  },
  revoke(actor, id) {
    return lock(() => {
      const state = read()
      const agent = toView(state).agents.find((row) => row.id === id)
      if (!agent || agent.company !== actor) throw new Error('자사 Agent의 거래 권한만 폐기할 수 있습니다.')
      if (!agent.active) throw new Error('이미 폐기된 권한입니다.')
      const updated = { ...state, revoked: { ...state.revoked, [id]: new Date().toISOString() } }
      if (id === original && state.phase === 3) advance(updated, 4)
      else write(updated)
    })
  },
  review(id) {
    return lock(() => {
      const state = read()
      if (id !== incidentId || state.phase !== 5) throw new Error('현재 검토할 수 있는 사고가 없습니다.')
      advance(state, 6)
    })
  },
  subscribe(change) {
    if (!listeners.size) window.addEventListener('storage', onStorage)
    listeners.add(change)
    schedule(read())
    return () => {
      listeners.delete(change)
      if (!listeners.size) { clearTimeout(timer); window.removeEventListener('storage', onStorage) }
    }
  },
}

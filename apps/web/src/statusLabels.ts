import type { Label } from './apiClient'
import type { Agent, DocumentCaseView, Payment } from './securityApi'

const integrationLabels = {
  registered: { text: '등록됨 · 연결 미확인', tone: 'neutral' },
  simulated: { text: '데모 연동', tone: 'blue' },
  verified: { text: '연결 확인됨', tone: 'green' },
  disconnected: { text: '연동 해제', tone: 'neutral' },
} satisfies Record<NonNullable<Agent['integrationStatus']>, Label>

export function agentIntegration(agent: Agent) {
  if (agent.integrationStatus) return integrationLabels[agent.integrationStatus]
  if (/^M\d+$/.test(agent.version)) return integrationLabels.registered
  return agent.connected ? integrationLabels.simulated : integrationLabels.disconnected
}

export function agentPermission(agent: Agent): Label {
  if (agent.integrationStatus === 'registered' || (!agent.mandateId && /^M\d+$/.test(agent.version))) {
    return { text: '권한 미부여', tone: 'neutral' }
  }
  return agent.status
}

const reasons: Record<string, string> = {
  PAYEE_MISMATCH: '수취 주소가 승인 계약과 다릅니다.',
  AMOUNT_MISMATCH: '결제 금액이 승인 계약과 다릅니다.',
  ASSET_MISMATCH: '결제 토큰이 승인 계약과 다릅니다.',
  CHAIN_MISMATCH: '정산 체인이 승인 계약과 다릅니다.',
  LIMIT_EXCEEDED: '요청 금액이 결제 정책의 한도를 넘었습니다.',
  INVALID_SIGNATURE: '계약 또는 요청 서명을 검증하지 못했습니다.',
  DUPLICATE_PAYMENT: '이미 처리된 결제 요청입니다.',
}

export function decisionReason(codes?: string[]) {
  return codes?.map(code => reasons[code]).filter(Boolean).join(' ') || '결제 조건을 충족하지 못했습니다.'
}

const freezeLabels: Record<string, Label> = {
  checking: { text: '동결 확인 중', tone: 'amber' },
  confirmed: { text: '권한 동결 확인', tone: 'amber' },
  unconfirmed: { text: '동결 미확인', tone: 'amber' },
  failed: { text: '동결 실패', tone: 'red' },
  'not-requested': { text: '동결 요청 없음', tone: 'neutral' },
}

export function documentFreezeStatus(record?: DocumentCaseView) {
  return record?.freezeStatus ?? record?.execution?.freeze
}

export function freezeLabel(freeze?: string): Label {
  return (freeze && freezeLabels[freeze]) || { text: '동결 상태 확인 필요', tone: 'neutral' }
}

export function paymentNotSubmitted(row: Payment, data?: DocumentCaseView) {
  if (row.state !== 'blocked') return false
  return data?.execution ? data.execution.hspSubmitted === 'no' : row.submitted === 'HSP 미제출'
}

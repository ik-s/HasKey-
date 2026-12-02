import type { Activity, Label } from './apiClient'

import type { DocumentCaseView, TxLink } from '../../../packages/core/src/security'
export type { DocumentCaseView }
export type Company = 'buyer' | 'supplier'
export const companies = { buyer: '커피의 신', supplier: '원두종결' } as const
export type Scenario = 'reset' | 'start' | 'detect' | 'attempt' | 'replace' | 'settle' | 'retry'
export type PaymentState = 'pending' | 'checking' | 'submitted' | 'settled' | 'blocked' | 'failed' | 'review'
export type IntegrationMethod = 'API' | 'SDK'
export type AgentConnection = { name: string; identifier: string; method: IntegrationMethod; counterparty: string; limit: number; token: string; expires: string }

export type Agent = {
  id: string
  company: Company
  name: string
  duty: string
  identifier: string
  method: IntegrationMethod
  connected: boolean
  version: string
  status: Label
  active: boolean
  limit: number
  token: string
  counterparty: string
  expires: string
  lastActivity: string
  history: Activity[]
  revokeState?: 'pending' | 'failed'
}

export type Payment = {
  hspTx?: TxLink
  txs?: (TxLink & { label: string })[]
  id: string
  tradeId: string
  contractId: string
  agentId: string
  agentName: string
  amount: number
  moved: number | null
  scenarioAmount?: number
  requestedVersion: string
  currentVersion: string
  checkedPermission: string
  checkedAt?: string
  counterparty: string
  contractCheck?: string
  state: PaymentState
  reason?: string
  signed: string
  submitted: string
  hsp: string
  reference?: string
  evidence: string
  incidentId?: string
  history: Activity[]
}

export type Incident = {
  id: string
  agentId: string
  type: string
  reporter: string
  status: Label
  detectedAt: string
  revokedAt?: string
  reviewedAt?: string
  payments: string[]
  timeline: (Activity & { record: 'agent' | 'contract' | 'payment'; recordId: string })[]
}

export type SecurityTrade = {
  id: string
  item: string
  qty: number
  price: number
  amount: number
  contract?: { id: string; version: string; status: Label; registration: string; registeredAt: string }
  agents: string[]
  activity: Activity[]
}

export type SecurityView = {
  mode?: string
  network?: string
  hspMode?: string
  documents?: Record<string,DocumentCaseView>
  company: Company
  trade: SecurityTrade
  agents: Agent[]
  payments: Payment[]
  incident?: Incident
  demo: { step: number; title: string; next: string; available: Scenario[]; failRevocation: boolean; duplicateRejected: boolean }
}

export type SecurityApi = {
  mode: 'mock' | 'api'
  network: string
  read(scope: 'workspace' | 'operator'): Promise<SecurityView>
  run(scenario: Scenario): Promise<void>
  setWorkspace(company: Company): Promise<void>
  setRevocationFailure(enabled: boolean): Promise<void>
  connect(input: AgentConnection): Promise<void>
  report(agentId: string): Promise<void>
  revoke(agentId: string): Promise<void>
  review(incidentId: string): Promise<void>
  subscribe(change: () => void): () => void
}

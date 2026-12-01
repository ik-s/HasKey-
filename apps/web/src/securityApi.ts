import type { Activity, Label, Message } from './apiClient'

export type Company = 'buyer' | 'supplier'
export const companies = { buyer: '빈랩', supplier: '생두 공급사' } as const
export type Scenario = 'reset' | 'start' | 'detect' | 'attempt' | 'replace' | 'settle'
export type PaymentState = 'pending' | 'submitted' | 'settled' | 'blocked' | 'failed' | 'review'

export type Agent = {
  id: string
  company: Company
  name: string
  duty: string
  identifier: string
  version: string
  status: Label
  active: boolean
  limit: number
  token: string
  counterparty: string
  expires: string
  lastActivity: string
  history: Activity[]
}

export type Payment = {
  id: string
  tradeId: string
  contractId: string
  agentId: string
  agentName: string
  amount: number
  moved: number
  scenarioAmount?: number
  requestedVersion: string
  currentVersion: string
  checkedPermission: string
  state: PaymentState
  reason?: string
  signed: string
  submitted: string
  hsp: string
  reference?: string
  evidence: string
}

export type Incident = {
  id: string
  agentId: string
  type: string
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
  messages: Message[]
}

export type SecurityView = {
  trade: SecurityTrade
  agents: Agent[]
  payments: Payment[]
  incident?: Incident
  demo: { step: number; title: string; next: string; available: Scenario[] }
}

export type SecurityApi = {
  mode: 'mock'
  network: string
  read(): Promise<SecurityView>
  run(scenario: Scenario): Promise<void>
  revoke(actor: Company, agentId: string): Promise<void>
  review(incidentId: string): Promise<void>
  subscribe(change: () => void): () => void
}

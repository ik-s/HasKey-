import type {
  AgentConnection, Company, DocumentCaseView, IntegrationMethod, SecurityAgent,
  SecurityIncident, SecurityPayment, SecurityPaymentState, SecurityScenario, SecurityTrade, SecurityView,
} from '../../../packages/core/src/security'
export type { DocumentCaseView }
export type { AgentConnection, Company, IntegrationMethod, SecurityView }
export const companies = { buyer: '커피의 신', supplier: '원두종결' } as const
export type Scenario = SecurityScenario
export type PaymentState = SecurityPaymentState
export type Agent = SecurityAgent
export type Payment = SecurityPayment
export type Incident = SecurityIncident
export { type SecurityTrade }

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

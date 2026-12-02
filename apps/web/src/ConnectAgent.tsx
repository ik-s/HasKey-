import { useState, type FormEvent } from 'react'
import { Fields, Panel } from './components'
import { timestamp } from './SecurityScreens'
import type { AgentConnection } from './securityApi'

export function ConnectAgent({ close, save }: { close: () => void; save: (input: AgentConnection) => Promise<void> }) {
  const [draft, setDraft] = useState<AgentConnection>({ name: '', identifier: '', method: 'API', counterparty: '', limit: 0, token: 'USDC', expires: '' })
  const [review, setReview] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const expires = draft.expires ? `${draft.expires}T23:59:59+09:00` : ''

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    if (!review) {
      if (![draft.name, draft.identifier, draft.counterparty].every((value) => value.trim()) || !Number.isFinite(draft.limit) || draft.limit <= 0 || !(Date.parse(expires) > Date.now())) {
        setError('Agent 정보, 양수 결제 한도와 앞으로의 유효기간을 입력하세요.'); return
      }
      setReview(true)
      return
    }
    if (saving) return
    setSaving(true)
    try { await save({ ...draft, name: draft.name.trim(), identifier: draft.identifier.trim(), counterparty: draft.counterparty.trim(), expires }); close() }
    catch (error) { setError(error instanceof Error ? error.message : '연결하지 못했습니다.'); setSaving(false) }
  }

  return <Panel title={review ? '연동 정보 확인' : '외부 Agent 연결'} kind="drawer" close={() => { if (!saving) close() }}><form className="drawer-form" onSubmit={(event) => void submit(event)}>
    <div className="panel-body security-stack">
      {review ? <Fields items={[
        ['Agent', `${draft.name} · ${draft.identifier}`], ['연동 방식', `${draft.method}`], ['허용 거래 상대방', draft.counterparty], ['최대 결제 금액', `${draft.limit} ${draft.token}`], ['유효기간 · KST', timestamp(expires)],
      ]} /> : <div className="form-grid">
        <label>Agent 이름<input required maxLength={80} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
        <label>Agent 식별자<input required maxLength={64} value={draft.identifier} onChange={(event) => setDraft({ ...draft, identifier: event.target.value })} /></label>
        <label>연동 방식<select value={draft.method} onChange={(event) => setDraft({ ...draft, method: event.target.value === 'SDK' ? 'SDK' : 'API' })}><option>API</option><option>SDK</option></select></label>
        <label>허용된 거래 상대방<input required maxLength={80} value={draft.counterparty} onChange={(event) => setDraft({ ...draft, counterparty: event.target.value })} /></label>
        <label>최대 결제 금액<input type="number" required min="0.01" step="0.01" value={draft.limit || ''} onChange={(event) => setDraft({ ...draft, limit: event.target.valueAsNumber })} /></label>
        <label>결제 토큰<select><option>USDC</option></select></label>
        <label>권한 유효기간 · KST<input type="date" required value={draft.expires} onChange={(event) => setDraft({ ...draft, expires: event.target.value })} /></label>
      </div>}
      <div className="notice blue"><div><strong>기업 결제 서명 시스템 연결</strong><p>기업 개발자는 기존 {draft.method} 결제 요청과 보호된 서명 경로를 연결합니다. 이 화면에서는 연결 정보를 등록합니다. 금고 권한은 관리자가 부여합니다.</p></div></div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </div><div className="panel-actions"><button type="button" className="button" disabled={saving} onClick={review ? () => { setReview(false); setError('') } : close}>{review ? '수정' : '취소'}</button><button className="button primary" disabled={saving}>{review ? 'Mock 연결 저장' : '연동 정보 확인'}</button></div>
  </form></Panel>
}

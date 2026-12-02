import { useState, type FormEvent } from 'react'
import { Fields, Panel } from './components'
import { timestamp } from './SecurityScreens'
import type { AgentConnection } from './securityApi'

type Field = 'name' | 'identifier' | 'counterparty' | 'limit' | 'expires'

export function ConnectAgent({ close, save }: { close: () => void; save: (input: AgentConnection) => Promise<void> }) {
  const [draft, setDraft] = useState<AgentConnection>({ name: '', identifier: '', method: 'API', counterparty: '', limit: 0, token: 'USDC', expires: '' })
  const [review, setReview] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, string>>>({})
  const expires = draft.expires ? `${draft.expires}T23:59:59+09:00` : ''

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    if (!review) {
      const errors: Partial<Record<Field, string>> = {}
      if (!draft.name.trim()) errors.name = 'Agent 이름을 입력하세요.'
      if (!draft.identifier.trim()) errors.identifier = '기존 시스템에서 쓰는 Agent 식별자를 입력하세요.'
      if (!draft.counterparty.trim()) errors.counterparty = '정책 초안에 거래 상대방을 입력하세요.'
      if (!Number.isFinite(draft.limit) || draft.limit < 0.01) errors.limit = '0.01 USDC 이상의 건당 한도를 입력하세요.'
      if (!(Date.parse(expires) > Date.now())) errors.expires = '아직 지나지 않은 날짜를 선택하세요.'
      setFieldErrors(errors)
      const first = Object.keys(errors)[0]
      if (first) { event.currentTarget.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus(); return }
      setReview(true)
      return
    }
    if (saving) return
    setSaving(true)
    try { await save({ ...draft, name: draft.name.trim(), identifier: draft.identifier.trim(), counterparty: draft.counterparty.trim(), expires }); close() }
    catch (error) { setError(error instanceof Error ? error.message : 'Agent 정보를 저장하지 못했습니다.'); setSaving(false) }
  }

  const inputState = (field: Field) => ({ name: field, 'aria-invalid': !!fieldErrors[field], 'aria-describedby': fieldErrors[field] ? `agent-${field}-error` : undefined })
  const fieldError = (field: Field) => fieldErrors[field] && <span id={`agent-${field}-error`} className="form-error">{fieldErrors[field]}</span>

  return <Panel title={review ? '등록할 정보 확인' : '기존 Agent 정보 등록'} kind="drawer" close={() => { if (!saving) close() }}><form noValidate className="drawer-form" onSubmit={(event) => void submit(event)}>
    <div className="panel-body security-stack">
      {review ? <Fields items={[
        ['Agent', `${draft.name} · ${draft.identifier}`], ['예정 연동 방식', draft.method], ['정책 초안 · 거래 상대방', draft.counterparty], ['정책 초안 · 건당 한도', `${draft.limit} ${draft.token}`], ['정책 초안 · 유효기간 (KST)', timestamp(expires)],
      ]} /> : <>
        <fieldset className="registration-group"><legend>Agent 정보</legend><div className="form-grid">
          <label>Agent 이름<input {...inputState('name')} required maxLength={80} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />{fieldError('name')}</label>
          <label>Agent 식별자<input {...inputState('identifier')} required maxLength={64} value={draft.identifier} onChange={(event) => setDraft({ ...draft, identifier: event.target.value })} />{fieldError('identifier')}</label>
          <label>예정 연동 방식<select value={draft.method} onChange={(event) => setDraft({ ...draft, method: event.target.value === 'SDK' ? 'SDK' : 'API' })}><option>API</option><option>SDK</option></select></label>
        </div></fieldset>
        <fieldset className="registration-group"><legend>결제 정책 초안</legend><div className="form-grid">
          <label>거래 상대방<input {...inputState('counterparty')} required maxLength={80} value={draft.counterparty} onChange={(event) => setDraft({ ...draft, counterparty: event.target.value })} />{fieldError('counterparty')}</label>
          <label>건당 한도 (USDC)<input {...inputState('limit')} type="number" required min="0.01" step="any" value={draft.limit || ''} onChange={(event) => setDraft({ ...draft, limit: event.target.valueAsNumber })} />{fieldError('limit')}</label>
          <label>유효기간 · KST<input {...inputState('expires')} type="date" required value={draft.expires} onChange={(event) => setDraft({ ...draft, expires: event.target.value })} />{fieldError('expires')}</label>
        </div></fieldset>
      </>}
      <div className="notice blue"><div><strong>등록 후 필요한 작업</strong><p>등록된 정보와 정책 초안은 연동 준비에 사용할 수 있습니다. 결제 경로는 개발자가 설정하고, 금고 권한은 관리자가 부여합니다.</p></div></div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </div><div className="panel-actions"><button type="button" className="button" disabled={saving} onClick={review ? () => { setReview(false); setError('') } : close}>{review ? '수정' : '취소'}</button><button className="button primary" disabled={saving}>{saving ? '저장 중…' : review ? 'Agent 정보 저장' : '등록 정보 확인'}</button></div>
  </form></Panel>
}

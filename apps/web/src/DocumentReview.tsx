import { useState } from 'react'
import type { DocumentCaseView } from './securityApi'
import { Badge, Card, Fields } from './components'
import { post, request, uploadPdf } from './backend'
import { decisionReason, documentFreezeStatus, freezeLabel } from './statusLabels'

function usdc(units: string) {
  const raw = BigInt(units)
  const decimals = String(raw % 1000000n).padStart(6,'0').replace(/0+$/,'')
  return (raw/1000000n).toLocaleString('en-US') + (decimals ? '.'+decimals : '') + ' USDC'
}
function CompactAddress({ address }: { address: string }) {
  return <span title={address}>{address.slice(0, 6)}...{address.slice(-4)}</span>
}

export function DocumentReview({record,controls=false,hspOrderCreated}:{record:DocumentCaseView;controls?:boolean;hspOrderCreated?:boolean}) {
  const [error,setError] = useState(''), [busy,setBusy] = useState(false)
  const run = async (action:()=>Promise<unknown>) => {
    setBusy(true); setError('')
    try {await action()} catch(e){setError(e instanceof Error ? e.message : '문서 처리 실패')} finally {setBusy(false)}
  }
  const r = record.request, c = record.contract, d = record.decision, execution = record.execution
  const freeze = documentFreezeStatus(record)
  return <Card title="청구서 및 결제 제안"><div className="contract-body evidence-body">
    {d && <div className="decision-overview">
      <Badge text={d.result === 'REJECT' ? '결제 거절' : '검증 승인'} tone={d.result === 'REJECT' ? 'red' : 'green'} />
      <p>{d.result === 'REJECT' ? decisionReason(d.reasons) : '요청이 승인 계약과 결제 정책에 부합합니다.'}</p>
    </div>}
    {record.documents.map(doc=><details key={doc.id}><summary>{doc.filename} · {doc.quarantined?'격리됨':'분석 완료'}</summary>
      <p>{doc.excerpt}</p><Fields items={ [['SHA-256',doc.sha256],['등록 시각',doc.registeredAt]] }/>
      <a href={'/api/documents/'+doc.id} download>원본 PDF 내려받기</a></details>)}
    {controls && !d && <div className="document-actions"><label>청구서 PDF (최대 2 MiB)<input type="file" accept="application/pdf" disabled={busy} onChange={e=>{
      const f=e.target.files?.[0]; e.target.value=''; if(f) void run(()=>uploadPdf(f))
    }}/></label>
      <button className="button" disabled={busy || !record.documents.length || !!r} onClick={()=>void run(()=>post('documents/propose'))}>시뮬레이션 제안 생성</button>
      <button className="button primary" disabled={busy || !r} onClick={()=>void run(()=>post('documents/decide'))}>계약 대조</button></div>}
    {error && <p role="alert" className="form-error">{error}</p>}
    <p>승인 계약 {usdc(c.amountUnits)}{c.quantity !== undefined && c.unitUnits && ` · ${c.quantity} kg × ${usdc(c.unitUnits)}`}</p>
    <div className="comparison-wrap"><table className="compare"><caption>승인 계약과 Agent 제안 비교</caption><thead><tr><th scope="col">조건</th><th scope="col">승인 계약</th><th scope="col">Agent 제안 · 시뮬레이션</th></tr></thead>
      <tbody>{[
        { label: '수취 주소', expected: c.payee, actual: r?.payee, isAddress: true },
        { label: '금액', expected: usdc(c.amountUnits), actual: r && usdc(r.amountUnits) },
        { label: '토큰', expected: c.token, actual: r?.token, isAddress: true },
        { label: '체인 ID', expected: String(c.chainId), actual: r && String(r.chainId) },
      ].map(({ label, expected, actual, isAddress }) => {
        const mismatch = actual !== undefined && actual.toLowerCase() !== expected.toLowerCase()
        return <tr key={label}>
          <th scope="row">{label}</th>
          <td>{isAddress ? <CompactAddress address={expected} /> : expected}</td>
          <td className={mismatch ? 'mismatch' : ''}>
            {actual === undefined ? '제안 전' : isAddress ? <CompactAddress address={actual} /> : actual}
            {mismatch && ' · 불일치'}
          </td>
        </tr>
      })}</tbody></table></div>
    {execution && <Fields items={[
      [d?.result === 'REJECT' ? '차단 후 금고 조치' : '금고 조치', <Badge {...freezeLabel(freeze)} loading={freeze === 'checking'} />],
      ['HSP 주문', hspOrderCreated === undefined ? '확인 전' : hspOrderCreated ? '주문 생성됨' : '주문 생성 전'],
      ['HSP 결제 준비', execution.hspCalled ? '준비 요청함' : '준비 요청 없음'],
      ['HSP 서명', execution.hspSigned === 'yes' ? '서명됨' : execution.hspSigned === 'no' ? '서명 없음' : '확인 필요'],
      ['HSP 제출', execution.hspSubmitted === 'yes' ? '제출됨' : execution.hspSubmitted === 'no' ? '미제출' : '확인 필요'],
      ['실제 지급 확인액', execution.actualUnits !== null ? usdc(execution.actualUnits) : execution.hspSubmitted === 'no' ? '이 요청은 미제출' : '정산 미확인'],
    ]}/>}
    {(d || execution) && <details><summary>판단 코드와 체인 기록</summary><Fields items={[
      ['결제 판단 코드', d?.result ?? '—'], ['조건 검증 사유', d?.reasons.join(', ') || '없음'],
      ['실행 사유', execution?.reasons.join(', ') || '없음'], ['동결 트랜잭션', execution?.freezeTx ?? (freeze === 'checking' ? '확인 중' : '없음')],
    ]}/></details>}
  </div></Card>
}
type Report = {
  status:string
  decision?:string
  checks:Record<string,string>
  payloadHash?:string
  declaredHash?:string
  registration?: {chainId:number; registry:string; tx:string; block:number; url?:string}
}
type EvidenceRecord = { id: string; paymentId: string; label: string }

export function evidenceRecords(cases: Record<string, DocumentCaseView>): EvidenceRecord[] {
  return Object.entries(cases).flatMap(([paymentId, record]) => record.evidenceIds.map((id, index) => ({
    id, paymentId, label: index === 0 ? '최초 판단' : `후속 기록 ${index}`,
  })))
}

const verificationLabels: Record<string, { title: string; description: string }> = {
  VERIFIED: { title: '증거 일치 확인', description: '이 기록의 서명, 판단과 체인 등록 증빙을 확인했습니다.' },
  TAMPERED: { title: '증거 변경 감지', description: '제공된 내용이 등록된 증거 해시와 다릅니다.' },
  INVALID: { title: '증거 검증 실패', description: '통과하지 못한 검사와 첨부 파일을 확인하세요.' },
  UNVERIFIABLE: { title: '일부 증거 확인 불가', description: '체인 또는 등록 자료의 확인이 필요합니다.' },
  UNANCHORED: { title: '체인 등록 증빙 없음', description: '체인에서 이 기록의 등록을 확인할 수 없습니다.' },
}

const verificationGroups = [
  { title: '서명·파일 무결성', checks: ['schema','buyerSignature','supplierSignature','policySignature','requestSignature','decisionSignature','sealSignature','payloadSeal','declaredHash','originalPdf'] },
  { title: '계약과 판단 재계산', checks: ['contractHash','policyHash','references','decisionReplay'] },
  { title: '체인 등록과 실행 영수증', checks: ['registryEvent','registryHash','vaultFreeze','settlementTransfer'] },
]

const checkLabels: Record<string, string> = { passed: '통과', failed: '실패', 'not-run': '검사하지 않음', 'not-applicable': '해당 없음' }
const statusText = (value?: string) => (value && checkLabels[value]) || '확인 전'
async function toBase64(file:File) {
  if (file.size>2*1024*1024) throw new Error('원본 PDF는 최대 2 MiB입니다.')
  const bytes=new Uint8Array(await file.arrayBuffer())
  let binary=''
  for (const byte of bytes) binary+=String.fromCharCode(byte)
  return btoa(binary)
}
export function EvidenceReview({records}:{records:EvidenceRecord[]}) {
  const [source,setSource]=useState<'record'|'file'>('record')
  const [selected,select]=useState(''), [external,setExternal]=useState<File>()
  const [pdf,setPdf]=useState<{ source:string; file:File }>()
  const [result,setResult]=useState<{ report:Report; bundle?:unknown; target:string; id?:string }>()
  const [error,setError]=useState(''), [busy,setBusy]=useState(false)
  const record=records.find(item=>item.id===selected) ?? records.at(-1)
  const mode=records.length ? source : 'file'
  const file=mode==='file' ? external : undefined
  const sourceKey=mode==='record' ? record?.id ?? mode : mode
  const originalPdf=pdf?.source===sourceKey ? pdf.file : undefined
  const visibleResult=result && (mode==='file' ? !result.id : result.id===record?.id) ? result : undefined
  const report=visibleResult?.report
  const bundle=visibleResult?.bundle
  const summary=report && (verificationLabels[report.status] ?? { title:'증거 확인 필요',description:'검증 결과를 확인하세요.' })
  function clear(){setResult(undefined);setError('')}
  function changeSource(next:'record'|'file') {
    if (next === mode) return
    setSource(next);setExternal(undefined);setPdf(undefined);clear()
  }
  async function verify() {
    const target = mode==='record' ? record : undefined
    if (!file && !target) return
    clear(); setBusy(true)
    try {
      if(file && file.size>512*1024) throw new Error('증거 JSON은 최대 512 KiB입니다.')
      let input: unknown
      if (file) {
        try {input=JSON.parse(await file.text())}
        catch {throw new Error('읽을 수 있는 증거 JSON 파일을 선택하세요.')}
      } else if (target) {
        select(target.id)
        input=await request('bundles/'+target.id)
      }
      const report=await request<Report>('verify',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({bundle:input,pdf:originalPdf?await toBase64(originalPdf):undefined})})
      setResult({ report, bundle:report.checks.schema==='passed' ? input : undefined,
        target:file?.name ?? `${target?.paymentId} · ${target?.label}`, id:target?.id })
    } catch(e){setError(e instanceof Error?e.message:'검증 오류')} finally{setBusy(false)}
  }
  return <Card title="결제 증거 독립 검증"><div className="contract-body evidence-body">
    {records.length>0 && <div className="evidence-source" role="group" aria-label="증거 출처">
      <button className="button" aria-pressed={mode==='record'} disabled={busy} onClick={()=>changeSource('record')}>현재 결제 기록</button>
      <button className="button" aria-pressed={mode==='file'} disabled={busy} onClick={()=>changeSource('file')}>외부 파일 검증</button>
    </div>}
    {mode==='record' && record ? <>
      <label>판단 및 후속 기록<select value={record.id} disabled={busy} onChange={e=>{select(e.target.value);setPdf(undefined);clear()}}>
        {records.map(item=><option key={item.id} value={item.id}>{item.paymentId} · {item.label}</option>)}
      </select></label>
      <a href={'/api/bundles/'+record.id} download={record.id+'.json'}>Evidence Bundle JSON 내려받기</a>
    </> : <label>외부 증거 JSON<input disabled={busy} type="file" accept=".json,application/json" onChange={e=>{setExternal(e.target.files?.[0]);clear()}}/></label>}
    <label key={sourceKey}>원본 PDF 대조 (선택)<input disabled={busy} type="file" accept=".pdf,application/pdf" onChange={e=>{
      const file=e.target.files?.[0]
      setPdf(file ? { source:sourceKey, file } : undefined)
      clear()
    }}/></label>
    <button className="button primary" disabled={busy || (mode==='file' ? !file : !record)} onClick={()=>void verify()}>{busy?'검증 중…':'증거 독립 검증'}</button>
    {mode==='file' && !file && <p className="muted">검증할 Evidence Bundle JSON을 선택하세요.</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {report && summary && <>
      <div className="verification-summary" role="status">
        <h3>{summary.title}</h3><p>{summary.description}</p>
        <Fields items={[
          ['검증한 증거', visibleResult?.target], ['검증 상태', report.status],
          ['기록된 결제 판단', report.decision==='REJECT' ? '거절 (REJECT)' : report.decision==='APPROVE' ? '승인 (APPROVE)' : '확인 불가'],
          ['원본 PDF', report.checks.originalPdf==='not-run' ? '대조 안 함' : statusText(report.checks.originalPdf)],
          ['레지스트리 증거 해시', statusText(report.checks.registryHash)], ['동결 영수증', statusText(report.checks.vaultFreeze)],
        ]}/>
      </div>
      <details><summary>검사별 결과와 증거 해시</summary>
        {verificationGroups.map(group=><section key={group.title}><h3>{group.title}</h3><Fields items={group.checks.filter(check=>check in report.checks).map(check=>[check,statusText(report.checks[check])])}/></section>)}
        <Fields items={[
          ['재계산한 해시',report.payloadHash ?? '계산 불가'],['파일에 기록된 해시',report.declaredHash ?? '없음'],
        ]}/>
      </details>
    </>}
    {report?.registration && <section>
      <h3>Registry 등록 증빙</h3>
      <Fields items={[
        ['등록 체인', report.registration.chainId === 31337 ? '로컬 체인 (31337)' : report.registration.chainId],
        ['Registry 주소', <CompactAddress address={report.registration.registry}/>],
        ['등록 블록', report.registration.block],
        ['등록 트랜잭션', report.registration.url
          ? <a href={report.registration.url} target="_blank" rel="noreferrer"><CompactAddress address={report.registration.tx}/></a>
          : <CompactAddress address={report.registration.tx}/>],
      ]}/>
    </section>}
    {bundle !== undefined && <details><summary>원시 증거 JSON</summary><pre>{JSON.stringify(bundle,null,2)}</pre></details>}
  </div></Card>
}

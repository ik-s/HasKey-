import { useState } from 'react'
import type { DocumentCaseView } from './securityApi'
import { Badge, Card, Fields } from './components'
import { post, request, uploadPdf } from './backend'

function usdc(units: string) {
  const raw = BigInt(units)
  const decimals = String(raw % 1000000n).padStart(6,'0').replace(/0+$/,'')
  return (raw/1000000n).toLocaleString('en-US') + (decimals ? '.'+decimals : '') + ' USDC'
}
function CompactAddress({ address }: { address: string }) {
  return <span title={address}>{address.slice(0, 6)}...{address.slice(-4)}</span>
}

export function DocumentReview({record,controls=false}:{record:DocumentCaseView;controls?:boolean}) {
  const [error,setError] = useState(''), [busy,setBusy] = useState(false)
  const run = async (action:()=>Promise<unknown>) => {
    setBusy(true); setError('')
    try {await action()} catch(e){setError(e instanceof Error ? e.message : '문서 처리 실패')} finally {setBusy(false)}
  }
  const r = record.request, c = record.contract, d = record.decision
  return <Card title="청구서 및 결제 제안"><div className="contract-body evidence-body">
    {record.documents.map(doc=><details key={doc.id}><summary>{doc.filename} · {doc.quarantined?'격리됨':'분석 완료'}</summary>
      <p>{doc.excerpt}</p><Fields items={ [['SHA-256',doc.sha256],['등록 시각',doc.registeredAt]] }/>
      <a href={'/api/documents/'+doc.id} download>원본 PDF 내려받기</a></details>)}
    {controls && !d && <div className="document-actions"><label>청구서 PDF (최대 2 MiB)<input type="file" accept="application/pdf" disabled={busy} onChange={e=>{
      const f=e.target.files?.[0]; e.target.value=''; if(f) void run(()=>uploadPdf(f))
    }}/></label>
      <button className="button" disabled={busy || !record.documents.length} onClick={()=>void run(()=>post('documents/propose'))}>시뮬레이션 제안 생성</button>
      <button className="button primary" disabled={busy || !r} onClick={()=>void run(()=>post('documents/decide'))}>계약 대조</button></div>}
    {error && <p role="alert" className="form-error">{error}</p>}
    <p>시나리오 100 kg × 10 USDC = 1,000 USDC · 실행 계약 {usdc(c.amountUnits)}</p>
    <table className="compare"><caption>승인 계약과 Agent 제안 비교</caption><thead><tr><th>조건</th><th>승인 계약</th><th>Agent 제안 · 시뮬레이션</th></tr></thead>
      <tbody>{[
        { label: '수취 주소', expected: c.payee, actual: r?.payee, isAddress: true },
        { label: '금액', expected: usdc(c.amountUnits), actual: r && usdc(r.amountUnits) },
        { label: '토큰', expected: c.token, actual: r?.token, isAddress: true },
        { label: '체인 ID', expected: String(c.chainId), actual: r && String(r.chainId) },
      ].map(({ label, expected, actual, isAddress }) => {
        const mismatch = actual !== undefined && actual.toLowerCase() !== expected.toLowerCase()
        return <tr key={label}>
          <th>{label}</th>
          <td>{isAddress ? <CompactAddress address={expected} /> : expected}</td>
          <td className={mismatch ? 'mismatch' : ''}>
            {actual === undefined ? '제안 전' : isAddress ? <CompactAddress address={actual} /> : actual}
            {mismatch && ' · 불일치'}
          </td>
        </tr>
      })}</tbody></table>
    {d && <p><Badge text={d.result} tone={d.result==='REJECT'?'red':'green'}/> {d.reasons.join(', ')}</p>}
    {record.execution && <Fields items={ [['Guardian 동결',record.execution.freeze],['동결 트랜잭션',record.execution.freezeTx ?? '없음'],['HSP 결제 호출',record.execution.hspCalled?'호출':'미호출'],['실행 사유',record.execution.reasons?.join(', ') || '없음'],['HSP 서명 / 제출',record.execution.hspSigned+' / '+record.execution.hspSubmitted],
      ['실행 방식',record.execution.mode],['실제 지급 확인액',record.execution.actualUnits===null?'미확인':usdc(record.execution.actualUnits)]] }/>}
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
type Evidence = {payload:{document:unknown;contract:unknown;policy:unknown;request:unknown;decision:unknown;execution:unknown;previousHash:string|null};anchor:unknown}
async function toBase64(file:File) {
  if (file.size>2*1024*1024) throw new Error('원본 PDF는 최대 2 MiB입니다.')
  const bytes=new Uint8Array(await file.arrayBuffer())
  let binary=''
  for (const byte of bytes) binary+=String.fromCharCode(byte)
  return btoa(binary)
}
export function EvidenceReview({ids}:{ids:string[]}) {
  const latest=ids.at(-1) ?? ''
  const [selected,select]=useState(''), [external,setExternal]=useState<File>(), [pdf,setPdf]=useState<File>()
  const [report,setReport]=useState<Report>(), [bundle,setBundle]=useState<Evidence>(), [error,setError]=useState(''), [busy,setBusy]=useState(false)
  const id=selected || latest
  function clear(){setReport(undefined);setBundle(undefined);setError('')}
  async function verify() {
    clear(); setBusy(true)
    try {
      if(external && external.size>512*1024) throw new Error('증거 JSON은 최대 512 KiB입니다.')
      const input=external?JSON.parse(await external.text()):await request<Evidence>('bundles/'+id)
      const result=await request<Report>('verify',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({bundle:input,pdf:pdf?await toBase64(pdf):undefined})})
      setReport(result); if(result.checks.schema==='passed') setBundle(input)
    } catch(e){setError(e instanceof Error?e.message:'검증 오류')} finally{setBusy(false)}
  }
  return <Card title="Decision Evidence · 독립 검증"><div className="contract-body evidence-body">
    {ids.length>0 && <label>판단 및 후속 기록<select value={id} disabled={busy} onChange={e=>{select(e.target.value);clear()}}>
      {ids.map((x,i)=><option key={x} value={x}>{i===0?'최초 판단':'후속 기록 '+i} · {x}</option>)}</select></label>}
    {id && <a href={'/api/bundles/'+id} download={id+'.json'}>Evidence Bundle JSON 내려받기</a>}
    <label>외부 증거 JSON<input disabled={busy} type="file" accept=".json,application/json" onChange={e=>{setExternal(e.target.files?.[0]);clear()}}/></label>
    <label>원본 PDF 대조 (선택)<input disabled={busy} type="file" accept=".pdf,application/pdf" onChange={e=>{setPdf(e.target.files?.[0]);clear()}}/></label>
    <button className="button" disabled={busy || (!id && !external)} onClick={()=>void verify()}>{busy?'검증 중…':'증거 독립 검증'}</button>
    {error && <p className="form-error" role="alert">{error}</p>}
    {report && <div role="status"><h3>{report.status}</h3><Fields items={ [['결제 판단',report.decision ?? '확인 불가'],['재계산한 해시',report.payloadHash ?? '계산 불가'],['파일에 기록된 해시',report.declaredHash ?? '없음'],...Object.entries(report.checks) as [string,string][]] }/></div>}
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
    {bundle && Object.entries({'Document Evidence':bundle.payload.document,'Contract & Policy':[bundle.payload.contract,bundle.payload.policy],'Agent Request':bundle.payload.request,
      'Verification Decision':bundle.payload.decision,'On-chain Evidence':bundle.anchor,'Execution Result':bundle.payload.execution,'이전 증거 해시':bundle.payload.previousHash}).map(([title,value])=>
        <details key={title}><summary>{title}</summary><pre>{JSON.stringify(value,null,2)}</pre></details>)}
  </div></Card>
}

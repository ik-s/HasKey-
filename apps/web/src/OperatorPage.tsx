import { useState } from 'react'
import { ChevronRight, Play } from 'lucide-react'
import { Badge, Card, Logo } from './components'
import { PageHeading } from './SecurityScreens'
import { DocumentReview, EvidenceReview } from './DocumentReview'
import { post, uploadPdf } from './backend'
import { companies, type SecurityApi, type SecurityView } from './securityApi'

export function OperatorPage({view,api,error}:{view?:SecurityView;api:SecurityApi;error:string}) {
  const [pending,setPending]=useState(''), [failure,setFailure]=useState('')
  const demo=view?.demo, buyer=view?.company==='buyer'
  const record=Object.values(view?.documents ?? {}).at(-1)
  const step=demo?.step, normal=step===2 || step===7
  const recovered=view?.trade.activity.some(x=>x.id==='recovery-pdf')
  const ids=Object.values(view?.documents ?? {}).flatMap(x=>x.evidenceIds)
  async function run(label:string, action:()=>Promise<void>) {
    if(pending) return
    setPending(label);setFailure('')
    try{await action()}catch(e){setFailure(e instanceof Error?e.message:'명령 실패')}finally{setPending('')}
  }
  function action(label:string,enabled:boolean,fn:()=>Promise<void>) {
    return <button className="button" disabled={!enabled || !!pending || !view || !!error} onClick={()=>void run(label,fn)}>{pending===label?'처리 중…':label}</button>
  }
  return <main className="operator"><div className="operator-top"><Logo/><Badge text={view?.hspMode==='mock'?'Mock HSP · 실결제 없음':view?.network ?? '연결 중'} tone="blue"/></div>
    <PageHeading title="발표자 조작 화면">각 단계의 결과는 발표 화면에 실시간 반영됩니다.</PageHeading>
    {error && <p role="alert" className="form-error">{error}</p>}
    <Card title="발표 워크스페이스"><div className="operator-settings"><label>기업<select value={view?.company ?? 'buyer'} disabled={!view || !!pending} onChange={e=>void run('전환',()=>api.setWorkspace(e.target.value==='supplier'?'supplier':'buyer'))}>
      {Object.entries(companies).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label><a href="/" target="_blank" rel="noreferrer">발표 화면 열기 <ChevronRight size={14}/></a></div></Card>
    <Card title={demo?.title ?? '연결 중'} icon={<Play size={18}/>}><div className="operator-status"><p>{demo?.next}</p></div>
    <div className="document-actions">
      {action('초기화',true,()=>api.run('reset'))}
      {action('Agent 등록 및 계약 체결',buyer && step===0,()=>api.run('start'))}
      {action('정상 PDF 등록',!!buyer && (!!normal || step===6) && (!record?.decision || step===6),()=>post('documents/sample/normal'))}
      {action('수취인 불일치 PDF 등록',!!buyer && !!normal && !record?.decision,()=>post('documents/sample/mismatch'))}
      {action('Agent 결제 제안 생성',!!normal && !!record?.documents.length && !record.decision,()=>post('documents/propose'))}
      {action('결제 조건 검증',!!normal && !!record?.request && !record.decision,()=>post('documents/decide'))}
      {action('사고 검토 및 문서 격리',!!view?.incident && !view.incident.reviewedAt,()=>api.review(view!.incident!.id))}
      {step===6 && <label>복구용 PDF 업로드<input type="file" accept="application/pdf" disabled={!!pending} onChange={e=>{const f=e.target.files?.[0];if(f) void run('복구용 PDF',()=>uploadPdf(f))}}/></label>}
      {action('G2 권한 부여 및 청구서 재발행',step===6 && !!recovered,()=>api.run('replace'))}
      {action('정상 HSP 결제',step===7 && record?.decision?.result==='APPROVE',()=>api.run('settle'))}
      {action('중복 지급 검사',step===9,()=>api.run('retry'))}
    </div>{failure && <p role="alert" className="form-error">{failure}</p>}{demo?.duplicateRejected && <p role="status">동일 결제 ID의 재지급이 차단됐습니다.</p>}</Card>
    {record && <DocumentReview record={record}/>}
    {buyer && <EvidenceReview key={ids.join(",")} ids={ids}/>}
  </main>
}

import { useRef, useState } from 'react'
import { ChevronRight, Play } from 'lucide-react'
import { Badge, Card, Logo } from './components'
import { PageHeading } from './SecurityScreens'
import { DocumentReview, EvidenceReview, evidenceRecords } from './DocumentReview'
import { post, uploadPdf } from './backend'
import { companies, type SecurityApi, type SecurityView } from './securityApi'

export function OperatorPage({view,api,error,retry}:{view?:SecurityView;api:SecurityApi;error:string;retry:()=>void}) {
  const [pending,setPending]=useState(''), [failure,setFailure]=useState('')
  const running = useRef(false)
  const demo=view?.demo, buyer=view?.company==='buyer'
  const cases=view?.documents ?? {}
  const [paymentId, record]=Object.entries(cases).at(-1) ?? []
  const step=demo?.step, normal=step===2 || step===7
  const recovered=view?.trade.activity.some(x=>x.id==='recovery-pdf')
  const records=evidenceRecords(cases)
  const canAct=!!view && buyer && !pending && !error
  async function run(label:string, action:()=>Promise<void>) {
    if(running.current) return
    running.current=true
    setPending(label);setFailure('')
    try{await action()}catch(e){setFailure(e instanceof Error?e.message:'명령 실패')}finally{running.current=false;setPending('')}
  }
  function action(label:string,enabled:boolean,fn:()=>Promise<void>,primary=false) {
    return <button className={`button${primary ? ' primary' : ''}`} disabled={!enabled || !canAct} onClick={()=>void run(label,fn)}>{pending===label?'처리 중…':label}</button>
  }
  async function processRequest(document: 'normal' | 'mismatch') {
    await post(`documents/sample/${document}`)
    await post('documents/propose')
    await post('documents/decide')
  }
  const mock=view?.mode==='mock'
  const nextText = step===0 ? '기업의 기존 Agent와 외부 계약을 데모 데이터로 준비하세요.'
    : step===2 ? record?.documents.length ? '수신된 청구서로 계약과 결제 정책 검사를 이어가세요.'
      : mock ? '기업 시스템이 보낼 결제 요청을 선택하세요. HasKey?가 계약과 결제 정책을 확인합니다.'
        : '단계별 조작에서 외부 청구서와 결제 제안을 준비하세요.'
      : step===6 ? '사고 검토 후 정상 청구서로 거래를 재개할 수 있습니다. 이 시나리오에서는 G2 권한을 사용합니다.'
        : demo?.next
  return <main className="operator"><div className="operator-top"><Logo/><Badge text={error?'연결 실패':view?.hspMode==='mock'?'Mock HSP · 실결제 없음':view?.network ?? '연결 중'} tone={error?'red':'blue'}/></div>
    <PageHeading title="외부 업무 시뮬레이터">기업의 외부 업무와 결제 요청을 재현합니다. 검증 결과는 발표용 Workspace에 반영됩니다.</PageHeading>
    {error && <div className="load-error" role="alert">{error}<button className="button compact" onClick={retry}>다시 시도</button></div>}
    <Card title="발표 워크스페이스"><div className="operator-settings"><label>발표 관점<select value={view?.company ?? 'buyer'} disabled={!view || !!pending || !!error} onChange={e=>void run('전환',()=>api.setWorkspace(e.target.value==='supplier'?'supplier':'buyer'))}>
      {Object.entries(companies).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label><a href="/presentation" target="_blank" rel="noreferrer">발표 화면 열기 <ChevronRight size={14}/></a>
      {!buyer && view && <p>외부 결제 요청 시뮬레이션은 구매기업 관점에서 실행합니다.</p>}
      <button className="button compact" disabled={!view || !!pending || !!error} onClick={()=>void run('초기화',()=>api.run('reset'))}>{pending==='초기화'?'초기화 중…':'데모 초기화'}</button>
    </div></Card>
    <Card title="외부 기업 업무 이벤트" icon={<Play size={18}/>}><div className="operator-status"><p>{nextText ?? (error ? 'API 연결을 다시 시도하세요.' : '데모 상태를 불러오는 중입니다.')}</p></div>
    <div className="document-actions operator-primary-actions">
      {step===0 && action('기존 Agent와 외부 계약 준비',true,()=>api.run('start'),true)}
      {step===2 && mock && !record?.documents.length && <>
        {action('정상 결제 요청 전송',true,()=>processRequest('normal'),true)}
        {action('수취인 불일치 요청 전송',true,()=>processRequest('mismatch'))}
      </>}
      {step===2 && record && record.documents.length>0 && !record.decision && action('보안 검증 이어가기',true,async()=>{
        if (!record.request) await post('documents/propose')
        await post('documents/decide')
      },true)}
      {step===6 && !recovered && action('정상 복구 청구서 준비',true,()=>post('documents/sample/normal'),true)}
      {step===6 && recovered && action('G2 발급 및 정상 요청 재전송',true,async()=>{
        await api.run('replace')
        if (mock) { await post('documents/propose'); await post('documents/decide') }
      },true)}
    </div>
    <details className="operator-manual"><summary>발표자용 단계별 조작</summary><div className="document-actions">
      {action('Agent 등록 및 계약 체결',buyer && step===0,()=>api.run('start'))}
      {action('정상 PDF 등록',!!buyer && (!!normal || step===6) && (!record?.decision || step===6),()=>post('documents/sample/normal'))}
      {action('수취인 불일치 PDF 등록',!!buyer && !!normal && !record?.decision,()=>post('documents/sample/mismatch'))}
      {action('Agent 결제 제안 생성',!!normal && !!record?.documents.length && !record.request && !record.decision,()=>post('documents/propose'))}
      {action('결제 조건 검증',!!normal && !!record?.request && !record.decision,()=>post('documents/decide'))}
      {step===6 && <label>복구용 PDF 업로드<input type="file" accept="application/pdf" disabled={!canAct} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f) void run('복구용 PDF',()=>uploadPdf(f))}}/></label>}
      {action('G2 권한 부여 및 청구서 재발행',step===6 && !!recovered,()=>api.run('replace'))}
    </div></details></Card>
    <Card title="HasKey? 보안 처리"><div className="operator-status"><p role="status">{pending ? '처리 중…' : demo?.title ?? (error ? '연결 실패' : '연결 중')}</p></div><div className="document-actions operator-primary-actions">
      {view?.incident && !view.incident.reviewedAt && action('사고 검토 및 문서 격리',true,()=>api.review(view.incident!.id),true)}
      {step===7 && record && !record.decision && action('정상 요청 검증',true,async()=>{
        if (!record.request) await post('documents/propose')
        await post('documents/decide')
      },true)}
      {step===7 && action(view?.hspMode==='mock'?'Mock HSP 정산 실행':'정상 HSP 결제',record?.decision?.result==='APPROVE',()=>api.run('settle'),true)}
      {step===9 && action('중복 지급 검사',true,()=>api.run('retry'))}
    </div>{failure && <p role="alert" className="form-error operator-error">{failure}</p>}{demo?.duplicateRejected && <p role="status" className="operator-feedback">동일 결제 ID의 재지급이 차단됐습니다.</p>}</Card>
    {record && <DocumentReview record={record} hspOrderCreated={view?.payments.find(row=>row.id===paymentId)?.hspOrderCreated}/>}
    {buyer && <EvidenceReview records={records}/>}
  </main>
}

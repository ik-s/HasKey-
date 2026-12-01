import { useRef, useState } from 'react'
import { ChevronRight, CircleCheck, Coins, KeyRound, LoaderCircle, Play, RotateCcw, ShieldAlert, Wallet } from 'lucide-react'
import { Badge, Card, Logo } from './components'
import { PageHeading } from './SecurityScreens'
import { companies, type Scenario, type SecurityApi, type SecurityView } from './securityApi'

const actions = [
  { key: 'reset', icon: RotateCcw, title: '초기화', detail: '모든 Mock 거래 및 사고를 시작 상태로 복원' },
  { key: 'start', icon: Play, title: '외부 Agent 연동 및 정상 거래 시작', detail: '빈랩의 외부 Agent 및 서명 경로 연동 · 외부 계약의 PAY-001 수신' },
  { key: 'detect', icon: ShieldAlert, title: '키 탈취 정황 발생', detail: '빈랩 보안 담당자의 사고 신고를 모의 처리' },
  { key: 'attempt', icon: Wallet, title: '기존 결제 요청 실행 시도', detail: 'PAY-001의 결제 서명 전 권한 검사' },
  { key: 'replace', icon: KeyRound, title: '신규 Agent 연결', detail: '별도의 외부 Agent와 G2 연결 · 계약 v1의 PAY-002 수신' },
  { key: 'settle', icon: Coins, title: '정상 결제 진행', detail: 'G2 권한 검사 → 기업 서명 → Mock HSP 정산' },
  { key: 'retry', icon: RotateCcw, title: '중복 결제 요청', detail: '기존 정산 결과 반환 · 추가 지급 없음' },
] as const

export function OperatorPage({ view, api, error }: { view?: SecurityView; api: SecurityApi; error: string }) {
  const demo = view?.demo
  const [pending, setPending] = useState<Scenario>()
  const [failure, setFailure] = useState('')
  const busy = useRef(false)
  async function command(key: Scenario) {
    if (busy.current) return
    busy.current = true
    setPending(key)
    setFailure('')
    try { await api.run(key) }
    catch (error) { setFailure(error instanceof Error ? error.message : '명령을 실행하지 못했습니다.') }
    finally { busy.current = false; setPending(undefined) }
  }
  function setting(task: Promise<void>) {
    setFailure('')
    void task.catch((error) => setFailure(error instanceof Error ? error.message : '설정을 저장하지 못했습니다.'))
  }
  return <main className="operator"><div className="operator-top"><Logo /><Badge text="Mock · 실결제 없음" tone="blue" /></div>
    <PageHeading title="발표자 조작 화면">같은 브라우저의 별도 탭에서 발표 화면을 열면 데모가 동기화됩니다.</PageHeading>
    {error && <p className="load-error" role="alert">{error}</p>}
    <Card title="시연용 기업 전환"><div className="operator-settings"><label>발표 화면 워크스페이스<select value={view?.company ?? 'buyer'} disabled={!view} onChange={(event) => setting(api.setWorkspace(event.target.value === 'supplier' ? 'supplier' : 'buyer'))}>{Object.entries(companies).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><p>같은 브라우저의 발표 탭에만 적용되는 Mock 전환입니다.</p><label className="checkbox-label"><input type="checkbox" checked={demo?.failRevocation ?? false} disabled={!demo} onChange={(event) => setting(api.setRevocationFailure(event.target.checked))} /> 다음 권한 폐기 반영 실패 재현</label></div></Card>
    <Card title="현재 단계" icon={<CircleCheck size={18} />}><div className="operator-status" role="status"><strong>{demo ? `${demo.step} / 8 · ${demo.title}` : '상태를 불러오는 중…'}</strong><p>{demo?.next}</p></div>
      <div className="progress" aria-hidden="true">{Array.from({ length: 8 }, (_, index) => <span key={index} className={demo && index < demo.step ? 'complete' : ''} />)}</div>
    </Card>
    <Card title="데모 명령" icon={<Play size={17} />}><div className="operator-actions">{actions.map(({ key, icon: Icon, title, detail }) => <button key={key} className="operator-command" disabled={!demo || !!pending || (key !== 'reset' && !demo.available.includes(key))} onClick={() => void command(key)}>
      <span className="command-icon">{pending === key ? <LoaderCircle size={19} className="spin" /> : <Icon size={19} />}</span><span><strong>{title}</strong><small>{detail}</small></span><ChevronRight size={17} />
    </button>)}</div>{failure && <p className="operator-error form-error" role="alert">{failure}</p>}{demo?.duplicateRejected && <p className="operator-feedback" role="status">중복 결제 요청이 거절됐습니다. 추가 지급이 없었습니다.</p>}</Card>
    <a className="button" href="/" target="_blank" rel="noreferrer">발표 화면 새 탭으로 열기 <ChevronRight size={16} /></a>
  </main>
}

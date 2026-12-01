import { useRef, useState } from 'react'
import { ChevronRight, CircleCheck, Coins, KeyRound, LoaderCircle, Play, RotateCcw, ShieldAlert, Wallet } from 'lucide-react'
import { Badge, Card, Logo } from './components'
import { PageHeading } from './SecurityScreens'
import type { Scenario, SecurityView } from './securityApi'

const actions = [
  { key: 'reset', icon: RotateCcw, title: '초기화', detail: '모든 Mock 거래 및 사고를 시작 상태로 복원' },
  { key: 'start', icon: Play, title: 'Agent 권한 부여 및 협상 시작', detail: '구매·공급 권한 부여 후 계약 v1과 PAY-001 생성' },
  { key: 'detect', icon: ShieldAlert, title: '키 탈취 정황 발생', detail: '구매 Agent 인증 키 탈취 의심 상황 표시' },
  { key: 'attempt', icon: Wallet, title: '이전 결제 요청 실행 시도', detail: 'PAY-001의 결제 서명 전 권한 검사' },
  { key: 'replace', icon: KeyRound, title: '새로운 Agent 등록 및 권한 부여', detail: '신규 구매 Agent와 기존 계약으로 PAY-002 생성' },
  { key: 'settle', icon: Coins, title: '정상 결제 실행', detail: '신규 Agent 권한으로 Mock HSP 정산 실행' },
] as const

export function OperatorPage({ demo, run, error }: { demo?: SecurityView['demo']; run: (scenario: Scenario) => Promise<void>; error: string }) {
  const [pending, setPending] = useState<Scenario>()
  const [failure, setFailure] = useState('')
  const busy = useRef(false)
  async function command(key: Scenario) {
    if (busy.current) return
    busy.current = true
    setPending(key)
    setFailure('')
    try { await run(key) }
    catch (error) { setFailure(error instanceof Error ? error.message : '명령을 실행하지 못했습니다.') }
    finally { busy.current = false; setPending(undefined) }
  }
  return <main className="operator"><div className="operator-top"><Logo /><Badge text="Mock · 실결제 없음" tone="blue" /></div>
    <PageHeading title="발표자 조작 화면">같은 브라우저의 별도 탭에서 발표 화면을 열면 데모가 동기화됩니다.</PageHeading>
    {error && <p className="load-error" role="alert">{error}</p>}
    <Card title="현재 단계" icon={<CircleCheck size={18} />}><div className="operator-status" role="status"><strong>{demo ? `${demo.step} / 8 · ${demo.title}` : '상태를 불러오는 중…'}</strong><p>{demo?.next}</p></div>
      <div className="progress" aria-hidden="true">{Array.from({ length: 8 }, (_, index) => <span key={index} className={demo && index < demo.step ? 'complete' : ''} />)}</div>
    </Card>
    <Card title="데모 명령" icon={<Play size={17} />}><div className="operator-actions">{actions.map(({ key, icon: Icon, title, detail }) => <button key={key} className="operator-command" disabled={!demo || !!pending || (key !== 'reset' && !demo.available.includes(key))} onClick={() => void command(key)}>
      <span className="command-icon">{pending === key ? <LoaderCircle size={19} className="spin" /> : <Icon size={19} />}</span><span><strong>{title}</strong><small>{detail}</small></span><ChevronRight size={17} />
    </button>)}</div>{failure && <p className="operator-error form-error" role="alert">{failure}</p>}</Card>
    <a className="button" href="/" target="_blank" rel="noreferrer">발표 화면 새 탭으로 열기 <ChevronRight size={16} /></a>
  </main>
}

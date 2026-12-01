import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDownUp, ArrowUpRight, Box, ChevronRight, CircleAlert, CircleCheck, CircleMinus, Globe2, KeyRound, LayoutDashboard, LoaderCircle, Menu, ShieldAlert, Wallet, X } from 'lucide-react'
import type { Label, Message } from './apiClient'
import { companies, type Company } from './securityApi'

export const money = (value: number) => `${value.toLocaleString('en-US')} USDC`
export const navItems = [
  { label: '대시보드', path: '/', icon: LayoutDashboard },
  { label: '거래 관리', path: '/trades', icon: ArrowDownUp },
  { label: 'Agent 권한 관리', path: '/agents', icon: KeyRound },
  { label: '결제·정산', path: '/payments', icon: Wallet },
  { label: '보안 사고 관리', path: '/incidents', icon: ShieldAlert },
]

export function Badge({ text, tone, loading = false }: Label & { loading?: boolean }) {
  return <span className={`badge ${tone}`}>{loading ? <LoaderCircle size={12} className="spin" /> : <i />}{text}</span>
}

export function Logo() { return <div className="brand"><span className="brand-mark"><ArrowUpRight size={21} strokeWidth={2.7} /></span>Off-Chase</div> }

export function AppShell({ children, section, network, actor, setActor, go }: {
  children: ReactNode; section: string; network: string; actor: Company; setActor: (actor: Company) => void; go: (path: string) => void
}) {
  const [menu, setMenu] = useState(false)
  return <div className="shell"><aside className={`sidebar ${menu ? 'expanded' : ''}`}>
    <button className="brand-link" onClick={() => { go('/'); setMenu(false) }} aria-label="Off-Chase 홈"><Logo /></button>
    <button className="icon-button menu-toggle" aria-label="메뉴" aria-expanded={menu} onClick={() => setMenu(!menu)}><Menu size={22} /></button>
    <div className="workspace-id"><div className="avatar">{actor === 'buyer' ? 'BL' : 'SP'}</div><label className="workspace-switch">기업 워크스페이스<select value={actor} onChange={(event) => setActor(event.target.value as Company)}>{Object.entries(companies).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label></div>
    <nav aria-label="업무 관리">{navItems.map(({ label, path, icon: Icon }) => <a key={path} href={path} aria-current={section === path ? 'page' : undefined} onClick={(event) => {
      if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) { event.preventDefault(); go(path); setMenu(false) }
    }}><Icon size={18} />{label}</a>)}</nav>
    <footer className="sidebar-footer"><div className="chain-icon"><Globe2 size={17} /></div><div><strong>{network}</strong><small>시뮬레이션 환경</small></div></footer>
  </aside><div className="main-shell">
    <header className="topbar"><span>{companies[actor]} <ChevronRight size={14} /> <strong>{navItems.find((item) => item.path === section)?.label}</strong></span>
      <div className="network"><span className="network-name"><Globe2 size={15} />{network}</span><Badge text="Mock · 실결제 없음" tone="blue" /></div>
    </header><main id="main-content" className="content">{children}</main>
  </div></div>
}

export function Card({ title, icon, action, children, className = '' }: { title: string; icon?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`card ${className}`}><div className="card-header"><h2>{icon}{title}</h2>{action}</div>{children}</section>
}

export function Empty({ children }: { children: ReactNode }) { return <div className="empty"><span><Box size={19} /></span><p>{children}</p></div> }

export function Fields({ items }: { items: [string, ReactNode][] }) {
  return <dl className="fields">{items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
}

export function SettlementAlert({ alert }: { alert: { title: string; description: string; tone: Label['tone'] } }) {
  const Icon = alert.tone === 'red' ? CircleMinus : alert.tone === 'green' ? CircleCheck : CircleAlert
  return <div className={`notice ${alert.tone}`} role="status"><Icon size={20} /><div><strong>{alert.title}</strong><p>{alert.description}</p></div></div>
}

export function Panel({ title, kind, close, children }: { title: string; kind: 'drawer' | 'modal'; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const dialog = ref.current!
    dialog.showModal()
    return () => { dialog.close(); previous?.focus() }
  }, [])
  return <dialog ref={ref} className={`panel ${kind}`} aria-labelledby="panel-title" onCancel={(event) => { event.preventDefault(); close() }} onClick={(event) => { if (event.target === event.currentTarget) close() }}>
    <div className="panel-inner"><header className="panel-header"><h2 id="panel-title">{title}</h2><button className="icon-button" aria-label="닫기" onClick={close}><X size={21} /></button></header>{children}</div>
  </dialog>
}

export function AgentConversation({ messages }: { messages: Message[] }) {
  const ref = useRef<HTMLDivElement>(null)
  const atBottom = useRef(true)
  useLayoutEffect(() => {
    const element = ref.current
    if (element && atBottom.current) element.scrollTop = element.scrollHeight
  }, [messages])
  return <div ref={ref} className="panel-body agent-messages" onScroll={(event) => {
    const el = event.currentTarget
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 36
  }}>{messages.length ? messages.map(({ id, role, text }) => <div key={id} className={`message ${role}`}><small>{{ buyer: '구매 Agent', supplier: '공급 Agent', system: '시스템' }[role]}</small><p>{text}</p></div>) : <Empty>아직 협의 기록이 없습니다.</Empty>}</div>
}

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Box, CircleAlert, CircleCheck, CircleMinus, KeyRound, LayoutDashboard, LoaderCircle, Menu, ShieldAlert, Vault, Wallet, X } from 'lucide-react'
import type { Label } from './apiClient'
import { companies, type Company } from './securityApi'

export const formatAmount = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 6 })
export const money = (value: number) => `${formatAmount(value)} USDC`
export const navItems = [
  { label: '대시보드', path: '/workspace', icon: LayoutDashboard },
  { label: 'Agent 연동', path: '/agents', icon: KeyRound },
  { label: '결제·정산', path: '/payments', icon: Wallet },
  { label: '보안 사고 관리', path: '/incidents', icon: ShieldAlert },
  { label: 'Vault 관리', path: '/developers', icon: Vault },
]

export function Badge({ text, tone, loading = false }: Label & { loading?: boolean }) {
  return <span className={`badge ${tone}`}>{loading ? <LoaderCircle size={12} className="spin" /> : <i />}{text}</span>
}

export function Logo() { return <div className="brand" role="img" aria-label="HasKey?">Has<span className="brand-key">K</span>ey?</div> }

export function AppShell({ children, section, actor, go, resolveHref, logout }: {
  children: ReactNode; section: string; actor: Company; go: (path: string) => void; resolveHref?: (path: string) => string; logout?: () => void
}) {
  const [menu, setMenu] = useState(false)
  const menus = actor === 'buyer' ? navItems : navItems.filter((item) => item.path === '/workspace' || item.path === '/payments')
  return <div className="shell"><aside className={`sidebar ${menu ? 'expanded' : ''}`}>
    <button className="brand-link" onClick={() => { go('/workspace'); setMenu(false) }} aria-label="HasKey? 워크스페이스"><Logo /></button>
    <button className="icon-button menu-toggle" aria-label="메뉴" aria-expanded={menu} onClick={() => setMenu(!menu)}><Menu size={22} /></button>
    <div className="workspace-id"><div className="avatar">{actor === 'buyer' ? 'BL' : 'SP'}</div><div><strong>{companies[actor]} 워크스페이스</strong><small>{actor === 'buyer' ? '구매기업 · 기업 관리자' : '공급기업 · 정산 조회'}</small></div></div>
    <nav aria-label="업무 관리">{menus.map(({ label, path, icon: Icon }) => <a key={path} href={resolveHref?.(path) ?? path} aria-current={section === path ? 'page' : undefined} onClick={(event) => {
      if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) { event.preventDefault(); go(path); setMenu(false) }
    }}><Icon size={18} />{label}</a>)}</nav>
  </aside><div className="main-shell">
    {logout && <header className="workspace-actions"><button className="button compact" onClick={logout}>로그아웃</button></header>}
    <main id="main-content" className="content">{children}</main>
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

export function Panel({ title, kind, close, children, className = '' }: { title: string; kind: 'drawer' | 'modal'; close: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const dialog = ref.current!
    dialog.showModal()
    return () => { dialog.close(); previous?.focus() }
  }, [])
  return <dialog ref={ref} className={`panel ${kind} ${className}`} aria-labelledby="panel-title" onCancel={(event) => { event.preventDefault(); close() }} onClick={(event) => { if (event.target === event.currentTarget) close() }}>
    <div className="panel-inner"><header className="panel-header"><h2 id="panel-title">{title}</h2><button className="icon-button" aria-label="닫기" onClick={close}><X size={21} /></button></header>{children}</div>
  </dialog>
}

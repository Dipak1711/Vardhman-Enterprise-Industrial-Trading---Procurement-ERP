import { useContext, createContext, useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowRight, CheckCircle2, ChevronDown, X } from 'lucide-react'
import { useApp } from '../app/store'

export function Button({ variant = '', icon, children, small, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: '' | 'primary' | 'danger' | 'ghost'; icon?: ReactNode; small?: boolean }) {
  return <button type="button" {...p} className={`btn ${variant} ${small ? 'sm' : ''} ${p.className || ''}`}>{icon}{children}</button>
}

const TONES: [RegExp, string][] = [
  [/overdue|missed|expired|cancel|reject|lost|inactive|high|low stock|short/i, 'red'],
  [/partial|pending|negotiation|processing|due|medium|prepared|draft|open|progress|unpaid|review|transit/i, 'amber'],
  [/paid|accept|approved|complete|deliver|received|converted|active|done|available|ok/i, 'green'],
  [/new|submitted|issued|dispatch|ready|sent|order|quotation|enquiry|qualified|contacted|po created/i, 'blue'],
]
export function Badge({ status }: { status: string }) {
  const tone = TONES.find(([r]) => r.test(status))?.[1] || 'grey'
  return <span className={`badge ${tone}`}>{status}</span>
}

export function Card({ title, action, children, flush, className = '' }: { title?: ReactNode; action?: ReactNode; children: ReactNode; flush?: boolean; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {(title || action) && <header className="card-head"><h3>{title}</h3>{action}</header>}
      <div className={flush ? '' : 'card-body'}>{children}</div>
    </section>
  )
}

/** The icon of the current menu item, shown beside the page title. */
export const PageIcon = createContext<ReactNode>(null)

export function PageHeader({ title, subtitle, actions, status }: { title: string; subtitle?: ReactNode; actions?: ReactNode; status?: string }) {
  const icon = useContext(PageIcon)
  return (
    <div className="page-head">
      {icon && <i className="page-icon">{icon}</i>}
      <div className="page-title">
        <h1>{title} {status && <Badge status={status} />}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      <div className="actions"><div id="page-exports" className="actions" data-title={title} />{actions}</div>
    </div>
  )
}

export function Modal({ title, onClose, children, footer, size = '' }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; size?: '' | 'small' | 'wide' }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])
  return (
    <div className="overlay">
      <div className={`modal ${size}`} role="dialog" aria-label={title}>
        <div className="modal-head"><h3>{title}</h3><button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  )
}

export interface TabDef { key: string; label: string; count?: number; content: () => ReactNode; hidden?: boolean }
/** The open tab is kept in the address (?tab=) so it survives refresh and can be linked to. */
/** True inside a record tab, where a table keeps its export buttons beside itself. */
export const InTab = createContext(false)

export function Tabs({ tabs, pick }: { tabs: TabDef[]; pick?: (asked: string | null) => string }) {
  const shown = tabs.filter((t) => !t.hidden)
  const [params, setParams] = useSearchParams()
  const asked = pick ? pick(params.get('tab')) : params.get('tab')
  const tab = shown.find((t) => t.key === asked) || shown[0]
  return (
    <>
      <div className="tabs" role="tablist">
        {shown.map((t) => (
          <button key={t.key} role="tab" aria-selected={t === tab} className={t === tab ? 'on' : ''} onClick={() => setParams({ tab: t.key }, { replace: true })}>
            {t.label}{!!t.count && <span className="count">{t.count}</span>}
          </button>
        ))}
      </div>
      <div key={tab?.key} role="tabpanel"><InTab.Provider value>{tab?.content()}</InTab.Provider></div>
    </>
  )
}

/** The one thing to do next on a record. */
export function NextStep({ title, text, children, done }: { title: string; text: ReactNode; children?: ReactNode; done?: boolean }) {
  return (
    <div className={`next-step ${done ? 'done' : ''}`}>
      <i>{done ? <CheckCircle2 size={20} /> : <ArrowRight size={20} />}</i>
      <div><b>{title}</b><span>{text}</span></div>
      <div className="actions">{children}</div>
    </div>
  )
}

export function Info({ items }: { items: [string, ReactNode][] }) {
  return <dl className="info">{items.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || v === 0 ? v : '—'}</dd></div>)}</dl>
}

export const Empty = ({ text }: { text: string }) => <div className="empty">{text}</div>

/** A link that becomes plain text when the signed-in role cannot open the target. */
export function RLink({ to, children }: { to: string; children: ReactNode }) {
  const { can } = useApp()
  const key = to.split(/[/?]/)[1] || 'dashboard'
  return can(key) ? <Link to={to} onClick={(e) => e.stopPropagation()}>{children}</Link> : <span>{children}</span>
}

export interface Option { value: string; label: string; sub?: string }

export function SearchSelect({ value, options, onChange, placeholder = 'Select…', disabled, invalid }: { value: string; options: Option[]; onChange: (v: string) => void; placeholder?: string; disabled?: boolean; invalid?: boolean }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [hi, setHi] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const current = options.find((o) => o.value === value)
  const found = options.filter((o) => `${o.label} ${o.sub || ''}`.toLowerCase().includes(q.toLowerCase())).slice(0, 60)
  const pick = (v: string) => { onChange(v); setOpen(false); setQ('') }

  useEffect(() => {
    const out = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', out)
    return () => document.removeEventListener('mousedown', out)
  }, [])

  return (
    <div className="combo" ref={box}>
      <input
        className={invalid ? 'invalid' : ''} disabled={disabled} value={open ? q : current?.label || ''}
        placeholder={open && current ? current.label : placeholder} role="combobox" aria-expanded={open}
        onFocus={() => { setOpen(true); setQ(''); setHi(0) }} onClick={() => setOpen(true)}
        onChange={(e) => { setQ(e.target.value); setHi(0); setOpen(true) }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setHi((h) => Math.min(h + 1, found.length - 1)) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)) }
          else if (e.key === 'Enter' && open) { e.preventDefault(); if (found[hi]) pick(found[hi].value) }
          else if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false) }
          else if (e.key === 'Tab') setOpen(false)
        }}
      />
      <ChevronDown size={15} className="chev" />
      {open && !disabled && (
        <ul className="menu">
          {found.map((o, i) => (
            <li key={o.value} className={i === hi ? 'hi' : ''} onMouseEnter={() => setHi(i)} onMouseDown={(e) => { e.preventDefault(); pick(o.value) }}>
              {o.label}{o.sub && <small>{o.sub}</small>}
            </li>
          ))}
          {!found.length && <li className="none">No matches</li>}
        </ul>
      )}
    </div>
  )
}

export function MultiSelect({ value, options, onChange }: { value: string[]; options: Option[]; onChange: (v: string[]) => void }) {
  const [q, setQ] = useState('')
  const found = options.filter((o) => `${o.label} ${o.sub || ''}`.toLowerCase().includes(q.toLowerCase()))
  return (
    <div className="multi">
      <input placeholder={`Search… (${value.length} selected)`} value={q} onChange={(e) => setQ(e.target.value)} />
      <div>
        {found.map((o) => (
          <label key={o.value}>
            <input type="checkbox" checked={value.includes(o.value)} onChange={(e) => onChange(e.target.checked ? [...value, o.value] : value.filter((x) => x !== o.value))} />
            <span>{o.label}{o.sub && <small>{o.sub}</small>}</span>
          </label>
        ))}
      </div>
    </div>
  )
}

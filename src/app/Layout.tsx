/** Sidebar, top bar (global search, notifications, user) and breadcrumbs. */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowLeftRight, BarChart3, Bell, BellRing, BookOpen, Boxes, Briefcase, Building2, CalendarClock, ChevronRight, ClipboardList, Cog, CreditCard,
  DatabaseBackup, FileCog, FileOutput, FileSpreadsheet, FileText, Hammer, HandCoins, History, Landmark, LayoutGrid, ListOrdered, LogOut, Menu, Package,
  PackageCheck, PhoneCall, Receipt, ReceiptText, Route, Search, Settings, ShieldCheck, ShoppingBag, ShoppingCart,
  SlidersHorizontal, Tags, Truck, UserCog, UserPlus, Users, Wallet, Warehouse, Workflow,
} from 'lucide-react'
import type { DB } from '../data/types'
import * as A from '../domain/actions'
import { billInfo, fmtDate, inr, invoiceInfo, orderStatus, poStatus, stockSummary, today } from '../domain/calc'
import { NAV } from '../domain/permissions'
import { cname, sname } from '../pages/common'
import { PageIcon } from '../ui/ui'
import { useApp } from './store'

const ICONS: Record<string, ReactNode> = Object.fromEntries(Object.entries({
  'Dashboard': LayoutGrid, 'Sales & CRM': Briefcase, 'Procurement': ShoppingBag, 'Products & Inventory': Boxes,
  'Operations & Delivery': Workflow, 'Finance': BookOpen, 'Reports': BarChart3, 'Settings': Settings,
}).map(([k, Icon]) => [k, <Icon size={19} />]))

/** One colour per menu section, used by its icons and page titles. */
const COLORS: Record<string, string> = {
  'Dashboard': '#2563eb', 'Sales & CRM': '#d9531e', 'Procurement': '#7c3aed', 'Products & Inventory': '#0f8a5f',
  'Operations & Delivery': '#0782a3', 'Finance': '#b06a00', 'Reports': '#d02670', 'Settings': '#4f46e5',
}
const tint = (group = 'Dashboard') => ({ '--side': COLORS[group], '--side-soft': `color-mix(in srgb, ${COLORS[group]} 12%, white)` }) as CSSProperties

const ITEM_ICONS: Record<string, ReactNode> = Object.fromEntries(Object.entries({
  leads: UserPlus, customers: Users, quotations: FileText, orders: ClipboardList, invoices: ReceiptText, followups: BellRing,
  suppliers: Building2, 'supplier-quotes': FileSpreadsheet, 'purchase-orders': ShoppingCart, grn: PackageCheck, bills: Receipt, 'supplier-payments': CreditCard,
  products: Package, categories: Tags, specifications: SlidersHorizontal, history: History, inventory: Warehouse, movements: ArrowLeftRight,
  jobwork: Cog, machining: Hammer, tracking: Route, dispatch: Truck, challans: FileOutput,
  receivables: HandCoins, payables: Landmark, receipts: Wallet, 'payment-followups': PhoneCall, 'due-dates': CalendarClock, expenses: CreditCard,
  employees: UserCog, access: ShieldCheck, lists: ListOrdered, settings: Building2, 'document-settings': FileCog, backup: DatabaseBackup,
}).map(([k, Icon]) => [k, <Icon size={16} />]))

function searchIndex(db: DB) {
  const out: { type: string; key: string; title: string; sub: string; to: string; text: string }[] = []
  const add = (type: string, key: string, id: string, title: string, sub: string, to: string, extra = '') => out.push({ type, key, title, sub, to, text: `${title} ${sub} ${extra} ${id}`.toLowerCase() })
  db.leads.forEach((x) => add('Lead', 'leads', x.code, x.company, `${x.code} · ${x.contact} · ${x.mobile}`, `/leads/${x.id}`, x.email))
  db.customers.forEach((x) => add('Customer', 'customers', x.code, x.company, `${x.code} · ${x.contact} · ${x.mobile}`, `/customers/${x.id}`, `${x.gstin} ${x.email}`))
  db.suppliers.forEach((x) => add('Supplier', 'suppliers', x.code, x.company, `${x.code} · ${x.contact} · ${x.mobile}`, `/suppliers/${x.id}`, x.gstin))
  db.products.forEach((x) => add('Product', 'products', x.code, x.name, `${x.code} · ${x.brand} · ${x.partNo}`, `/products/${x.id}`, `${x.manufacturer} ${x.model} ${x.specs} ${x.grade} ${x.dimensions}`))
  db.quotations.forEach((x) => add('Quotation', 'quotations', x.code, x.code, `${cname(db, x.customerId)} · ${x.status}`, `/quotations/${x.id}`))
  db.orders.forEach((x) => add('Sales order', 'orders', x.code, x.code, `${cname(db, x.customerId)} · ${x.customerPO}`, `/orders/${x.id}`))
  db.purchaseOrders.forEach((x) => add('Purchase order', 'purchase-orders', x.code, x.code, sname(db, x.supplierId), `/purchase-orders/${x.id}`))
  db.invoices.forEach((x) => add('Invoice', 'invoices', x.code, x.code, cname(db, x.customerId), `/invoices/${x.id}`))
  db.bills.forEach((x) => add('Purchase bill', 'bills', x.code, x.code, `${sname(db, x.supplierId)} · ${x.supplierInvoiceNo}`, `/bills/${x.id}`))
  db.dispatches.forEach((x) => add('Delivery challan', 'challans', x.code, x.code, `${cname(db, x.customerId)} · ${x.lrNo}`, `/challans/${x.id}`, x.vehicle))
  return out
}

function GlobalSearch() {
  const { db, can } = useApp()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [hi, setHi] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const results = q.trim().length >= 2 ? searchIndex(db).filter((r) => can(r.key) && words.every((w) => r.text.includes(w))).slice(0, 14) : []
  const open = (to: string) => { setQ(''); input.current?.blur(); nav(to) }
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); input.current?.focus() } }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  return (
    <div className="global-search">
      <Search size={16} />
      <input ref={input} value={q} placeholder="Search customers, products, part numbers, documents…  (Ctrl+K)" aria-label="Global search"
        onChange={(e) => { setQ(e.target.value); setHi(0) }} onBlur={() => setTimeout(() => setQ(''), 200)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(h + 1, results.length - 1)) }
          if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)) }
          if (e.key === 'Enter' && results[hi]) open(results[hi].to)
          if (e.key === 'Escape') setQ('')
        }} />
      {q.trim().length >= 2 && <ul className="menu">
        {results.map((r, i) => <li key={r.to} className={i === hi ? 'hi' : ''} onMouseDown={(e) => { e.preventDefault(); open(r.to) }}><span className="tag">{r.type}</span><div>{r.title}<small>{r.sub}</small></div></li>)}
        {!results.length && <li className="none">Nothing found for “{q}”</li>}
      </ul>}
    </div>
  )
}

function notifications(db: DB) {
  const t = today()
  const out: { key: string; id: string; text: string; sub: string; to: string; urgent?: boolean }[] = []
  db.invoices.forEach((i) => { const x = invoiceInfo(db, i); if (x.overdueDays) out.push({ key: 'invoices', id: 'i' + i.id, text: `${cname(db, i.customerId)} is ${x.overdueDays} days overdue`, sub: `${i.code} · ${inr(x.outstanding)}`, to: `/invoices/${i.id}`, urgent: true }) })
  db.followUps.forEach((f) => { if (f.status === 'Open' && f.nextDate && f.nextDate <= t) out.push({ key: f.kind === 'Payment' ? 'payment-followups' : 'followups', id: f.id, text: `${f.kind} follow-up ${f.nextDate === t ? 'due today' : 'missed'}`, sub: f.customerId ? cname(db, f.customerId) : A.byId(db.leads, f.leadId)?.company || '', to: f.kind === 'Payment' ? '/payment-followups' : '/followups' }) })
  db.bills.forEach((b) => { const x = billInfo(db, b); if (x.outstanding && b.dueDate <= t) out.push({ key: 'bills', id: 'b' + b.id, text: `Supplier bill ${x.overdueDays ? 'overdue' : 'due today'}`, sub: `${sname(db, b.supplierId)} · ${inr(x.outstanding)}`, to: `/bills/${b.id}` }) })
  db.purchaseOrders.forEach((p) => { if (['Issued', 'Partially Received'].includes(poStatus(db, p)) && p.expectedDate < t) out.push({ key: 'purchase-orders', id: p.id, text: 'Supplier delivery is late', sub: `${p.code} · ${sname(db, p.supplierId)}`, to: `/purchase-orders/${p.id}` }) })
  db.orders.forEach((o) => { if (!o.cancelled && o.deliveryDate <= t && !['Delivered', 'Completed'].includes(orderStatus(db, o))) out.push({ key: 'orders', id: o.id, text: 'Customer delivery is due', sub: `${o.code} · ${fmtDate(o.deliveryDate)}`, to: `/orders/${o.id}`, urgent: true }) })
  stockSummary(db).forEach((s) => { if (s.low) out.push({ key: 'inventory', id: 's' + s.product.id, text: 'Stock below reorder level', sub: `${s.product.name} · ${s.available} ${s.product.unit} available`, to: `/products/${s.product.id}` }) })
  return out.sort((a, b) => Number(!!b.urgent) - Number(!!a.urgent))
}

export function Layout({ children }: { children: ReactNode }) {
  const { db, user, can, canEdit, login } = useApp()
  const { pathname } = useLocation()
  const [mobile, setMobile] = useState(false)
  const [bell, setBell] = useState(false)
  const bellRef = useRef<HTMLDivElement>(null)
  const notes = notifications(db).filter((n) => can(n.key))
  const items = NAV.flatMap((g) => g.items.map((i) => ({ ...i, group: g.group })))
  const [, first, second, third] = pathname.split('/')
  const current = items.find((i) => i.key === (first || 'dashboard'))
  const groups = NAV.map((g) => ({ name: g.group, items: g.items.filter((i) => can(i.key)) })).filter((g) => g.items.length)
  const single = (g: (typeof groups)[number]) => g.name === 'Dashboard' || g.name === 'Reports'
  // One group is open at a time: the one holding the current page, unless another is clicked.
  const [opened, setOpened] = useState<string | null>(null)
  const openGroup = opened ?? current?.group ?? ''
  const record = second && second !== 'new' ? [...db.quotations, ...db.orders, ...db.purchaseOrders, ...db.grns, ...db.bills, ...db.invoices, ...db.dispatches, ...db.leads, ...db.customers, ...db.suppliers, ...db.products].find((x) => x.id === second) : null
  const recordName = record ? ('company' in record ? record.company : 'name' in record ? record.name : record.code) : second === 'new' ? 'New' : second?.replace(/-/g, ' ')

  useEffect(() => { setMobile(false); setBell(false); setOpened(null); window.scrollTo(0, 0) }, [pathname])
  useEffect(() => {
    const out = (e: MouseEvent) => { if (!bellRef.current?.contains(e.target as Node)) setBell(false) }
    document.addEventListener('mousedown', out)
    return () => document.removeEventListener('mousedown', out)
  }, [])

  return (
    <div className={`shell ${mobile ? 'mobile-open' : ''} ${canEdit(first || 'dashboard') ? '' : 'view-only'}`}>
      <aside>
        <Link to="/" className="brand"><i>VE</i><div><b>{db.settings.companyName}</b><small>{db.settings.tagline}</small></div></Link>
        <nav>
          {groups.map((g) => single(g)
            ? <NavLink key={g.name} to={g.items[0].path} end={g.items[0].path === '/'} className="nav-head" title={g.name}><i>{ICONS[g.name]}</i><span>{g.name}</span></NavLink>
            : <div key={g.name} className={`nav-group ${openGroup === g.name ? 'open' : ''}`}>
              <button className={`nav-head ${current?.group === g.name ? 'current' : ''}`} aria-expanded={openGroup === g.name} title={g.name}
                onClick={() => setOpened(openGroup === g.name ? '' : g.name)}>
                <i>{ICONS[g.name]}</i><span>{g.name}</span><ChevronRight size={16} className="chev" />
              </button>
              <div className="nav-items"><div><div className="nav-tree">{g.items.map((i) => <NavLink key={i.key} to={i.path}>{ITEM_ICONS[i.key]}<span>{i.label}</span></NavLink>)}</div></div></div>
            </div>)}
        </nav>
      </aside>
      {mobile && <div className="scrim" onClick={() => setMobile(false)} />}
      <div className="main">
        <header className="topbar">
          <button className="icon-btn burger" aria-label="Open menu" onClick={() => { setMobile(true) }}><Menu size={20} /></button>
          <GlobalSearch />
          <div className="bell" ref={bellRef}>
            <button className="icon-btn" aria-label={`Notifications: ${notes.length}`} onClick={() => setBell(!bell)}><Bell size={19} />{notes.length > 0 && <em>{notes.length > 99 ? '99+' : notes.length}</em>}</button>
            {bell && <div className="popover">
              <h4>Reminders ({notes.length})</h4>
              <ul>{notes.slice(0, 20).map((n) => <li key={n.id}><Link to={n.to} onClick={() => setBell(false)}><b className={n.urgent ? 'bad' : ''}>{n.text}</b><small>{n.sub}</small></Link></li>)}{!notes.length && <li className="none">You are all caught up.</li>}</ul>
              <small>In-app reminders only; nothing is emailed or messaged.</small>
            </div>}
          </div>
          <div className="user"><i>{user!.name.split(' ').map((w) => w[0]).join('').slice(0, 2)}</i><div><b>{user!.name}</b><small>{user!.role}</small></div></div>
          <button className="icon-btn" aria-label="Sign out" title="Sign out / switch role" onClick={() => login(null)}><LogOut size={18} /></button>
        </header>
        <main style={tint(current?.group)}>
          <div className="crumbs">
            <Link to="/">Home</Link>
            {current && first && <>{current.group !== current.label && <><ChevronRight size={12} /><span>{current.group}</span></>}<ChevronRight size={12} />{second ? <Link to={current.path}>{current.label}</Link> : <span>{current.label}</span>}</>}
            {second && <><ChevronRight size={12} /><span className="cap">{recordName}</span></>}
            {third && <><ChevronRight size={12} /><span className="cap">{third}</span></>}
          </div>
          {!canEdit(first || 'dashboard') && <div className="note">View only</div>}
          <PageIcon.Provider value={ITEM_ICONS[current?.key ?? ''] ?? ICONS[current?.group ?? 'Dashboard']}>{children}</PageIcon.Provider>
        </main>
      </div>
    </div>
  )
}

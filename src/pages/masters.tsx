/** Leads, customers, suppliers, products, categories and employees. */
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowRightLeft, FilePlus, Pencil, Plus, Trash2, ShoppingCart } from 'lucide-react'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Customer, DB, Lead, Product, Supplier } from '../data/types'
import * as A from '../domain/actions'
import { acceptedFor, billInfo, costingCalc, docTotals, fmtDate, inr, invoiceInfo, orderStatus, PAYMENT_TERMS, poStatus, poTotals, quoteCalc, stockSummary, sum, today } from '../domain/calc'
import { useApp } from '../app/store'
import { Badge, Button, Card, Empty, Info, PageHeader, RLink, Tabs } from '../ui/ui'
import { DataTable, type Column } from '../ui/table'
import { FileInput, FormModal, type Field, type Values } from '../ui/form'
import { GST_RATES, productOptions } from '../ui/lines'
import { CITIES, cname, COUNTRIES, ename, FollowUpModal, INDUSTRIES, LEAD_SOURCES, LEAD_STATUSES, MasterPage, pname, PRIORITIES, salesOptions, saveMaster, sname, STATES, UNITS, useRemove, ReceiptModal, PayModal } from './common'
import { blankQuote, SupplierQuoteModal } from './compare'

export const NotFound = () => <Card><Empty text="This record was not found. It may have been deleted or demo data was reset." /></Card>

const addressFields = (section: string): Field[] => [
  { key: 'city', label: 'City', type: 'search', options: (v) => [...new Set([...CITIES, v.city].filter(Boolean))].map(String), section },
  { key: 'state', label: 'State', type: 'search', options: STATES, section },
  { key: 'country', label: 'Country', type: 'search', options: COUNTRIES, section },
]

/* ---------- leads ---------- */
const leadFields = (db: DB): Field[] => [
  { key: 'company', label: 'Company name', required: true, section: 'Company' },
  { key: 'contact', label: 'Contact person', required: true, section: 'Company' },
  { key: 'mobile', label: 'Mobile number', type: 'tel', required: true, section: 'Company' },
  { key: 'email', label: 'Email', type: 'email', section: 'Company' },
  { key: 'industry', label: 'Industry', type: 'select', options: INDUSTRIES, section: 'Company' },
  { key: 'address', label: 'Address', section: 'Address' }, ...addressFields('Address'),
  { key: 'source', label: 'Lead source', type: 'select', options: LEAD_SOURCES, required: true, section: 'Sales' },
  { key: 'salesId', label: 'Assigned salesperson', type: 'select', options: salesOptions(db), required: true, section: 'Sales' },
  { key: 'priority', label: 'Priority', type: 'select', options: PRIORITIES, required: true, section: 'Sales' },
  { key: 'status', label: 'Status', type: 'select', options: LEAD_STATUSES, required: true, section: 'Sales' },
  { key: 'nextFollowUp', label: 'Next follow-up date', type: 'date', section: 'Sales' },
  { key: 'notes', label: 'Notes', type: 'textarea', section: 'Sales' },
]

export function Leads() {
  const { db, user } = useApp()
  return <MasterPage<Lead> title="Leads" subtitle="Prospects and their follow-ups" collection="leads" noun="lead" prefix="LD" dupKey="company" rows={db.leads}
    link={(r) => `/leads/${r.id}`} fields={leadFields(db)} searchText={(r) => `${r.email} ${r.mobile} ${r.city}`} date={(r) => r.createdAt}
    blank={() => ({ company: '', contact: '', mobile: '', email: '', address: '', city: '', state: 'Maharashtra', country: 'India', industry: '', source: 'Website', salesId: user?.role === 'Sales' ? user.id : '', priority: 'Medium', status: 'New', nextFollowUp: '', notes: '', createdAt: today() })}
    columns={[
      { label: 'Lead', get: (r) => r.code }, { label: 'Company', get: (r) => r.company }, { label: 'Contact', get: (r) => r.contact }, { label: 'Mobile', hide: true, get: (r) => r.mobile },
      { label: 'Source', hide: true, get: (r) => r.source }, { label: 'Salesperson', get: (r) => ename(db, r.salesId) }, { label: 'Priority', get: (r) => r.priority, type: 'status' },
      { label: 'Status', get: (r) => r.status, type: 'status' }, { label: 'Next follow-up', get: (r) => r.nextFollowUp, type: 'date' },
    ]}
    filters={[{ key: 'status', label: 'Status', get: (r) => r.status, options: LEAD_STATUSES }, { key: 'priority', label: 'Priority', get: (r) => r.priority }, { key: 'salesperson', label: 'Salesperson', get: (r) => ename(db, r.salesId) }]} />
}

export function LeadDetail() {
  const { db, run } = useApp()
  const { id } = useParams()
  const nav = useNavigate()
  const remove = useRemove()
  const [edit, setEdit] = useState(false)
  const [follow, setFollow] = useState(false)
  const lead = A.byId(db.leads, id)
  if (!lead) return <NotFound />
  const history = db.followUps.filter((f) => f.leadId === lead.id)
  const customer = A.byId(db.customers, lead.customerId)
  const convert = () => { const r = run((d) => A.convertLead(d, lead.id), 'Lead converted to customer'); if (r) nav(`/customers/${r.value}`) }
  const inquiry = () => { const r = run((d) => A.convertLead(d, lead.id)); if (r) nav(`/inquiries/new?customer=${r.value}&lead=${lead.id}`) }
  return (
    <>
      <PageHeader title={lead.company} status={lead.status} subtitle={`${lead.code} · created ${fmtDate(lead.createdAt)}`} actions={<>
        <Button icon={<Plus size={14} />} onClick={() => setFollow(true)}>Add follow-up</Button>
        {!customer && <Button icon={<ArrowRightLeft size={14} />} onClick={convert}>Convert to customer</Button>}
        <Button variant="primary" icon={<FilePlus size={14} />} onClick={inquiry}>Create inquiry</Button>
        <Button icon={<Pencil size={14} />} onClick={() => setEdit(true)}>Edit</Button>
        <Button variant="ghost" icon={<Trash2 size={14} />} onClick={() => remove('leads', lead.id, 'lead', () => nav('/leads'))}>Delete</Button>
      </>} />
      <Card title="Lead details">
        <Info items={[['Contact person', lead.contact], ['Mobile', lead.mobile], ['Email', lead.email], ['Address', [lead.address, lead.city, lead.state, lead.country].filter(Boolean).join(', ')],
          ['Industry', lead.industry], ['Source', lead.source], ['Salesperson', ename(db, lead.salesId)], ['Priority', lead.priority], ['Next follow-up', fmtDate(lead.nextFollowUp)],
          ['Customer record', customer && <RLink to={`/customers/${customer.id}`}>{customer.code}</RLink>], ['Notes', lead.notes]]} />
      </Card>
      <Card title="Communication history" flush>
        {history.length ? <ul className="feed">{history.map((f) => <li key={f.id}><div><b>{f.mode}</b> · {fmtDate(f.date)} · {ename(db, f.assignedId)} <Badge status={f.status} /></div><p>{f.notes}</p>{f.nextDate && <small>Next follow-up: {fmtDate(f.nextDate)}</small>}</li>)}</ul> : <Empty text="No communication recorded yet." />}
      </Card>
      {edit && <FormModal title="Edit lead" fields={leadFields(db)} initial={{ ...lead }} onClose={() => setEdit(false)} onSubmit={(v) => !!run((d) => saveMaster(d, 'leads', v, 'LD', 'company'), 'Lead saved')} />}
      {follow && <FollowUpModal preset={{ kind: 'Sales', leadId: lead.id }} onClose={() => setFollow(false)} />}
    </>
  )
}

/* ---------- customers ---------- */
export const customerFields = (db: DB): Field[] => [
  { key: 'company', label: 'Company name', required: true, section: 'Company' },
  { key: 'contact', label: 'Contact person', required: true, section: 'Company' },
  { key: 'mobile', label: 'Mobile', type: 'tel', required: true, section: 'Company' },
  { key: 'email', label: 'Email', type: 'email', section: 'Company' },
  { key: 'gstin', label: 'GSTIN', type: 'gstin', section: 'Company' },
  { key: 'industry', label: 'Industry category', type: 'select', options: INDUSTRIES, section: 'Company' },
  { key: 'billingAddress', label: 'Billing address', type: 'textarea', required: true, section: 'Addresses', fill: (x, v) => !v.shippingAddress || v.shippingAddress === v.billingAddress ? { shippingAddress: x } : {} },
  { key: 'shippingAddress', label: 'Shipping address', type: 'textarea', section: 'Addresses' }, ...addressFields('Addresses'),
  { key: 'paymentTerms', label: 'Payment terms', type: 'select', options: PAYMENT_TERMS, required: true, section: 'Commercial' },
  { key: 'creditLimit', label: 'Credit limit (₹)', type: 'number', section: 'Commercial' },
  { key: 'salesId', label: 'Assigned salesperson', type: 'select', options: salesOptions(db), section: 'Commercial' },
  { key: 'status', label: 'Customer status', type: 'select', options: ['Active', 'Inactive'], required: true, section: 'Commercial' },
  { key: 'notes', label: 'Notes', type: 'textarea', section: 'Commercial' },
]
const outstandingOf = (db: DB, id: string) => sum(db.invoices.filter((i) => i.customerId === id), (i) => invoiceInfo(db, i).outstanding)

export function Customers() {
  const { db, user, can } = useApp()
  const columns: Column<Customer>[] = [
    { label: 'Code', get: (r) => r.code }, { label: 'Company', get: (r) => r.company }, { label: 'Contact', hide: true, get: (r) => r.contact }, { label: 'Mobile', hide: true, get: (r) => r.mobile },
    { label: 'City', get: (r) => r.city }, { label: 'Industry', hide: true, get: (r) => r.industry }, { label: 'Terms', hide: true, get: (r) => r.paymentTerms },
    { label: 'Outstanding', get: (r) => outstandingOf(db, r.id), type: 'money', total: true }, { label: 'Status', get: (r) => r.status, type: 'status' },
  ]
  return <MasterPage<Customer> title="Customers" subtitle="Central customer database" collection="customers" noun="customer" prefix="CUS" dupKey="company" rows={db.customers}
    columns={columns} link={(r) => `/customers/${r.id}`} fields={customerFields(db)} searchText={(r) => `${r.gstin} ${r.email}`}
    filters={[{ key: 'industry', label: 'Industry', get: (r) => r.industry }, { key: 'state', label: 'State', get: (r) => r.state }, { key: 'status', label: 'Status', get: (r) => r.status }]}
    blank={() => ({ company: '', contact: '', mobile: '', email: '', gstin: '', billingAddress: '', shippingAddress: '', city: '', state: 'Maharashtra', country: 'India', industry: '', paymentTerms: '30 Days', creditLimit: 500000, salesId: user && can('leads') ? user.id : '', status: 'Active', notes: '', documents: [] })} />
}

export function CustomerDetail() {
  const { db, run, can } = useApp()
  const { id } = useParams()
  const nav = useNavigate()
  const remove = useRemove()
  const [edit, setEdit] = useState(false)
  const [follow, setFollow] = useState(false)
  const [pay, setPay] = useState<string | null>(null)
  const c = A.byId(db.customers, id)
  if (!c) return <NotFound />
  const mine = <T extends { customerId?: string }>(l: T[]) => l.filter((x) => x.customerId === c.id)
  const inquiries = mine(db.inquiries), quotes = mine(db.quotations), orders = mine(db.orders), invoices = mine(db.invoices), receipts = mine(db.receipts), follows = mine(db.followUps)
  const due = outstandingOf(db, c.id)
  const unpaid = invoices.filter((i) => !i.cancelled && invoiceInfo(db, i).outstanding > 0)
  return (
    <>
      <PageHeader title={c.company} status={c.status} subtitle={`${c.code} · ${c.city}, ${c.state}`} actions={<>
        {can('inquiries') && <Link className="btn primary" to={`/inquiries/new?customer=${c.id}`}><FilePlus size={14} />New inquiry</Link>}
        <Button icon={<Plus size={14} />} onClick={() => setFollow(true)}>Follow-up</Button>
        <Button icon={<Pencil size={14} />} onClick={() => setEdit(true)}>Edit</Button>
        <Button variant="ghost" icon={<Trash2 size={14} />} onClick={() => remove('customers', c.id, 'customer', () => nav('/customers'))}>Delete</Button>
      </>} />
      <div className="stats">
        <div><span>Total orders</span><b>{inr(sum(orders.filter((o) => !o.cancelled), (o) => docTotals(o).grand))}</b></div>
        <div><span>Invoiced</span><b>{inr(sum(invoices.filter((i) => !i.cancelled), (i) => docTotals(i).grand))}</b></div>
        <div><span>Outstanding</span><b className={due ? 'bad' : ''}>{inr(due)}</b></div>
        <div><span>Credit limit</span><b>{inr(c.creditLimit)}</b>{due > c.creditLimit && <small className="bad">Limit exceeded</small>}</div>
      </div>
      <Tabs tabs={[
        { key: 'overview', label: 'Overview', content: () => <Card><Info items={[['Contact person', c.contact], ['Mobile', c.mobile], ['Email', c.email], ['GSTIN', c.gstin], ['Industry', c.industry], ['Payment terms', c.paymentTerms], ['Salesperson', ename(db, c.salesId)], ['Billing address', c.billingAddress], ['Shipping address', c.shippingAddress], ['Notes', c.notes]]} /></Card> },
        { key: 'inquiries', label: 'Inquiries', count: inquiries.length, content: () => <DataTable name="customer-inquiries" rows={inquiries} link={(r) => `/inquiries/${r.id}`} columns={[{ label: 'Inquiry', get: (r) => r.code }, { label: 'Date', get: (r) => r.date, type: 'date' }, { label: 'Products', get: (r) => r.items.map((i) => pname(db, i.productId)).join(', ') }, { label: 'Status', get: (r) => r.status, type: 'status' }]} /> },
        { key: 'quotations', label: 'Quotations', count: quotes.length, content: () => <DataTable name="customer-quotations" rows={quotes} link={(r) => `/quotations/${r.id}`} columns={[{ label: 'Quotation', get: (r) => r.code }, { label: 'Date', get: (r) => r.date, type: 'date' }, { label: 'Value', get: (r) => docTotals(r).grand, type: 'money' }, { label: 'Status', get: (r) => r.status, type: 'status' }]} /> },
        { key: 'orders', label: 'Sales orders', count: orders.length, content: () => <DataTable name="customer-orders" rows={orders} link={(r) => `/orders/${r.id}`} columns={[{ label: 'Order', get: (r) => r.code }, { label: 'Date', get: (r) => r.date, type: 'date' }, { label: 'Value', get: (r) => docTotals(r).grand, type: 'money' }, { label: 'Status', get: (r) => orderStatus(db, r), type: 'status' }]} /> },
        { key: 'invoices', label: 'Invoices', count: invoices.length, content: () => <DataTable name="customer-invoices" rows={invoices} link={(r) => `/invoices/${r.id}`} columns={[{ label: 'Invoice', get: (r) => r.code }, { label: 'Date', get: (r) => r.date, type: 'date' }, { label: 'Due', get: (r) => r.dueDate, type: 'date' }, { label: 'Amount', get: (r) => invoiceInfo(db, r).total, type: 'money', total: true }, { label: 'Outstanding', get: (r) => invoiceInfo(db, r).outstanding, type: 'money', total: true }, { label: 'Status', get: (r) => invoiceInfo(db, r).status, type: 'status' }]} /> },
        { key: 'payments', label: 'Payments & Outstanding', count: receipts.length, content: () => <>
          <Card title="Outstanding invoices" flush>{unpaid.length ? <div className="table-scroll"><table><thead><tr><th>Invoice</th><th>Due</th><th className="num">Outstanding</th><th>Status</th><th /></tr></thead><tbody>{unpaid.map((i) => { const x = invoiceInfo(db, i); return <tr key={i.id}><td><RLink to={`/invoices/${i.id}`}>{i.code}</RLink></td><td>{fmtDate(i.dueDate)}</td><td className="num">{inr(x.outstanding)}</td><td><Badge status={x.status} /></td><td className="num">{can('receipts') && <Button small onClick={() => setPay(i.id)}>Record payment</Button>}</td></tr> })}</tbody></table></div> : <Empty text="Nothing outstanding." />}</Card>
          <DataTable name="customer-payments" rows={receipts} empty="No payments received yet." link={(r) => `/invoices/${r.invoiceId}`} columns={[{ label: 'Receipt', get: (r) => r.code }, { label: 'Date', get: (r) => r.date, type: 'date' }, { label: 'Invoice', get: (r) => A.byId(db.invoices, r.invoiceId)?.code || '' }, { label: 'Mode', get: (r) => r.mode }, { label: 'Reference', get: (r) => r.reference }, { label: 'Amount', get: (r) => r.amount, type: 'money', total: true }]} />
        </> },
        { key: 'follow', label: 'Follow-ups', count: follows.length, content: () => <DataTable name="customer-followups" rows={follows} columns={[{ label: 'Date', get: (r) => r.date, type: 'date' }, { label: 'Type', get: (r) => r.kind }, { label: 'Notes', get: (r) => r.notes }, { label: 'Next', get: (r) => r.nextDate, type: 'date' }, { label: 'Status', get: (r) => r.status, type: 'status' }]} /> },
        { key: 'docs', label: 'Documents', count: c.documents.length, content: () => <Card title="Customer documents (up to 300 KB each)"><FileInput value={c.documents} onChange={(docs) => run((d) => { A.byId(d.customers, c.id)!.documents = docs }, 'Documents updated')} /></Card> },
      ]} />
      {edit && <FormModal title="Edit customer" fields={customerFields(db)} initial={{ ...c }} onClose={() => setEdit(false)} onSubmit={(v) => !!run((d) => saveMaster(d, 'customers', v, 'CUS', 'company'), 'Customer saved')} />}
      {follow && <FollowUpModal preset={{ kind: 'Sales', customerId: c.id }} onClose={() => setFollow(false)} />}
      {pay && <ReceiptModal invoiceId={pay} onClose={() => setPay(null)} />}
    </>
  )
}

/* ---------- suppliers ---------- */
const SUPPLIER_CATEGORIES = ['Mechanical', 'Electrical', 'Automation', 'Civil', 'Consumables', 'Safety', 'Tools', 'Machinery', 'General', 'Job Work']
const supplierFields = (db: DB): Field[] => [
  { key: 'company', label: 'Company name', required: true, section: 'Company' },
  { key: 'contact', label: 'Contact person', required: true, section: 'Company' },
  { key: 'mobile', label: 'Mobile', type: 'tel', required: true, section: 'Company' },
  { key: 'email', label: 'Email', type: 'email', section: 'Company' },
  { key: 'gstin', label: 'GSTIN', type: 'gstin', section: 'Company' },
  { key: 'category', label: 'Supplier category', type: 'select', options: SUPPLIER_CATEGORIES, required: true, section: 'Company' },
  { key: 'address', label: 'Address', section: 'Address' }, ...addressFields('Address'),
  { key: 'productIds', label: 'Products supplied', type: 'multi', options: productOptions(db), section: 'Supply' },
  { key: 'paymentTerms', label: 'Payment terms', type: 'select', options: PAYMENT_TERMS, required: true, section: 'Supply' },
  { key: 'rating', label: 'Rating (1–5)', type: 'select', options: ['5', '4.5', '4', '3.5', '3', '2.5', '2', '1'], section: 'Supply' },
  { key: 'status', label: 'Status', type: 'select', options: ['Active', 'Inactive'], required: true, section: 'Supply' },
  { key: 'bankName', label: 'Bank name', section: 'Bank details (optional, demo only)' },
  { key: 'accountNo', label: 'Account number', section: 'Bank details (optional, demo only)' },
  { key: 'ifsc', label: 'IFSC', section: 'Bank details (optional, demo only)' },
  { key: 'notes', label: 'Notes', type: 'textarea', section: 'Bank details (optional, demo only)' },
]

export function supplierStats(db: DB, id: string) {
  const pos = db.purchaseOrders.filter((p) => p.supplierId === id && p.status === 'Issued')
  const grns = db.grns.filter((g) => g.supplierId === id)
  const onTime = grns.filter((g) => g.date <= (A.byId(db.purchaseOrders, g.poId)?.expectedDate || '')).length
  const received = sum(grns.flatMap((g) => g.items), (i) => i.received)
  const rejected = sum(grns.flatMap((g) => g.items), (i) => i.rejected)
  return {
    orders: pos.length, value: sum(pos, (p) => poTotals(p).grand), onTimePct: grns.length ? Math.round(onTime / grns.length * 100) : null,
    rejectPct: received ? Math.round(rejected / received * 1000) / 10 : null, quotes: db.supplierQuotes.filter((q) => q.supplierId === id).length,
    outstanding: sum(db.bills.filter((b) => b.supplierId === id), (b) => billInfo(db, b).outstanding),
  }
}
const supplierValues = (v: Values) => ({ ...v, rating: Number(v.rating) || 0 })

export function Suppliers() {
  const { db, cost } = useApp()
  const columns: Column<Supplier>[] = [
    { label: 'Code', get: (r) => r.code }, { label: 'Company', get: (r) => r.company }, { label: 'Contact', hide: true, get: (r) => r.contact }, { label: 'Mobile', hide: true, get: (r) => r.mobile },
    { label: 'City', get: (r) => r.city }, { label: 'Category', get: (r) => r.category }, { label: 'Terms', hide: true, get: (r) => r.paymentTerms },
    { label: 'Rating', get: (r) => r.rating, render: (r) => <span className="stars">★ {r.rating}</span>, type: 'number' },
    ...(cost ? [{ label: 'Payable', get: (r: Supplier) => supplierStats(db, r.id).outstanding, type: 'money', total: true } as Column<Supplier>] : []),
    { label: 'Status', get: (r) => r.status, type: 'status' },
  ]
  return <MasterPage<Supplier> title="Suppliers" subtitle="Manufacturers, stockists, distributors and job-work vendors" collection="suppliers" noun="supplier" prefix="SUP" dupKey="company" rows={db.suppliers}
    columns={columns} link={(r) => `/suppliers/${r.id}`} fields={supplierFields(db)} searchText={(r) => `${r.gstin} ${r.productIds.map((p) => pname(db, p)).join(' ')}`}
    filters={[{ key: 'category', label: 'Category', get: (r) => r.category }, { key: 'status', label: 'Status', get: (r) => r.status }]}
    blank={() => ({ company: '', contact: '', mobile: '', email: '', address: '', city: '', state: 'Maharashtra', country: 'India', gstin: '', category: '', productIds: [], paymentTerms: '30 Days', bankName: '', accountNo: '', ifsc: '', rating: 4, status: 'Active', notes: '' })} />
}

export function SupplierDetail() {
  const { db, run, cost, can } = useApp()
  const { id } = useParams()
  const nav = useNavigate()
  const remove = useRemove()
  const [edit, setEdit] = useState(false)
  const [quote, setQuote] = useState<Values | null>(null)
  const [pay, setPay] = useState<string | null>(null)
  const s = A.byId(db.suppliers, id)
  if (!s) return <NotFound />
  const stats = supplierStats(db, s.id)
  const mine = <T extends { supplierId: string }>(l: T[]) => l.filter((x) => x.supplierId === s.id)
  const quotes = mine(db.supplierQuotes), pos = mine(db.purchaseOrders), grns = mine(db.grns), bills = mine(db.bills), pays = mine(db.supplierPayments)
  const supplied = db.products.filter((p) => s.productIds.includes(p.id) || quotes.some((q) => q.productId === p.id))
  return (
    <>
      <PageHeader title={s.company} status={s.status} subtitle={`${s.code} · ${s.category} · ${s.city}`} actions={<>
        {can('supplier-quotes') && <Button variant="primary" icon={<Plus size={14} />} onClick={() => setQuote(blankQuote({ supplierId: s.id, paymentTerms: s.paymentTerms }))}>Add quotation</Button>}
        {can('purchase-orders') && <Link className="btn" to={`/purchase-orders/new?supplier=${s.id}`}><ShoppingCart size={14} />New PO</Link>}
        <Button icon={<Pencil size={14} />} onClick={() => setEdit(true)}>Edit</Button>
        <Button variant="ghost" icon={<Trash2 size={14} />} onClick={() => remove('suppliers', s.id, 'supplier', () => nav('/suppliers'))}>Delete</Button>
      </>} />
      <div className="stats">
        <div><span>Purchase orders</span><b>{stats.orders}</b></div>
        <div><span>Order value</span><b>{inr(stats.value)}</b></div>
        <div><span>On-time receipts</span><b>{stats.onTimePct === null ? '—' : `${stats.onTimePct}%`}</b></div>
        <div><span>Rejection rate</span><b>{stats.rejectPct === null ? '—' : `${stats.rejectPct}%`}</b></div>
        {cost && <div><span>Outstanding payable</span><b>{inr(stats.outstanding)}</b></div>}
      </div>
      <Tabs tabs={[
        { key: 'overview', label: 'Overview', content: () => <Card><Info items={[['Contact person', s.contact], ['Mobile', s.mobile], ['Email', s.email], ['Address', [s.address, s.city, s.state, s.country].filter(Boolean).join(', ')], ['GSTIN', s.gstin], ['Payment terms', s.paymentTerms], ['Rating', `★ ${s.rating}`], ['Bank', [s.bankName, s.accountNo, s.ifsc].filter(Boolean).join(' · ')], ['Notes', s.notes]]} /></Card> },
        { key: 'products', label: 'Products Supplied', count: supplied.length, content: () => <DataTable name="supplier-products" rows={supplied} link={(p) => `/products/${p.id}`} columns={[{ label: 'Product', get: (p) => p.name }, { label: 'Code', get: (p) => p.code }, { label: 'Brand', get: (p) => p.brand }, { label: 'Unit', get: (p) => p.unit }]} /> },
        { key: 'quotes', label: 'Quotations', count: quotes.length, hidden: !cost, content: () => <DataTable name="supplier-quotations" rows={quotes} date={(q) => q.date} link={(q) => q.inquiryId ? `/inquiries/${q.inquiryId}?tab=quotes` : `/products/${q.productId}`} columns={[{ label: 'Quotation', get: (q) => q.code }, { label: 'Supplier ref', get: (q) => q.ref, hide: true }, { label: 'Date', get: (q) => q.date, type: 'date' }, { label: 'Product', get: (q) => pname(db, q.productId) }, { label: 'Qty', get: (q) => q.qty, type: 'number' }, { label: 'Rate', get: (q) => q.unitRate, type: 'money' }, { label: 'Valid until', get: (q) => q.validUntil, type: 'date' }]} actions={(q) => can('supplier-quotes') ? <button className="icon-btn" aria-label="Edit" title="Edit" onClick={() => setQuote({ ...q, inquiryId: q.inquiryId || '', inquiryItemId: q.inquiryItemId || '', gstRate: String(q.gstRate) })}><Pencil size={15} /></button> : null} /> },
        { key: 'rates', label: 'Rate History', hidden: !cost, content: () => <DataTable name="supplier-rates" rows={[...quotes].sort((a, b) => b.date.localeCompare(a.date))} filters={[{ key: 'product', label: 'Product', get: (q) => pname(db, q.productId) }]} link={(q) => `/products/${q.productId}?tab=quotes`} columns={[{ label: 'Product', get: (q) => pname(db, q.productId) }, { label: 'Date', get: (q) => q.date, type: 'date' }, { label: 'Rate', get: (q) => q.unitRate, type: 'money' }, { label: 'Discount %', get: (q) => q.discountPct, type: 'number' }, { label: 'Landed / unit', get: (q) => quoteCalc(q).unitLanded, type: 'money' }, { label: 'Days', get: (q) => q.deliveryDays, type: 'number' }, { label: 'Price', get: (q) => q.validUntil >= today() ? 'Valid' : 'Historical', type: 'status' }]} /> },
        { key: 'pos', label: 'Purchase Orders', count: pos.length, content: () => <DataTable name="supplier-pos" rows={pos} link={(p) => `/purchase-orders/${p.id}`} columns={[{ label: 'PO', get: (p) => p.code }, { label: 'Date', get: (p) => p.date, type: 'date' }, { label: 'Value', get: (p) => poTotals(p).grand, type: 'money', total: true }, { label: 'Status', get: (p) => poStatus(db, p), type: 'status' }]} /> },
        { key: 'grn', label: 'Goods Receipts', count: grns.length, content: () => <DataTable name="supplier-grns" rows={grns} link={(g) => `/grn/${g.id}`} columns={[{ label: 'GRN', get: (g) => g.code }, { label: 'Date', get: (g) => g.date, type: 'date' }, { label: 'PO', get: (g) => A.byId(db.purchaseOrders, g.poId)?.code || '' }, { label: 'Accepted qty', get: (g) => sum(g.items, (i) => i.accepted), type: 'number' }]} /> },
        { key: 'bills', label: 'Purchase Bills', count: bills.length, hidden: !cost, content: () => <DataTable name="supplier-bills" rows={bills} link={(b) => `/bills/${b.id}`} columns={[{ label: 'Bill', get: (b) => b.code }, { label: 'Supplier invoice', get: (b) => b.supplierInvoiceNo }, { label: 'Due', get: (b) => b.dueDate, type: 'date' }, { label: 'Total', get: (b) => billInfo(db, b).total, type: 'money', total: true }, { label: 'Outstanding', get: (b) => billInfo(db, b).outstanding, type: 'money', total: true }, { label: 'Status', get: (b) => billInfo(db, b).status, type: 'status' }]} actions={(b) => can('supplier-payments') && billInfo(db, b).outstanding > 0 ? <Button small onClick={() => setPay(b.id)}>Pay</Button> : null} /> },
        { key: 'pay', label: 'Payments', count: pays.length, hidden: !cost, content: () => <DataTable name="supplier-payments" rows={pays} link={(p) => `/bills/${p.billId}`} columns={[{ label: 'Payment', get: (p) => p.code }, { label: 'Date', get: (p) => p.date, type: 'date' }, { label: 'Mode', get: (p) => p.mode }, { label: 'Reference', get: (p) => p.reference }, { label: 'Amount', get: (p) => p.amount, type: 'money', total: true }]} /> },
      ]} />
      {edit && <FormModal title="Edit supplier" fields={supplierFields(db)} initial={{ ...s, rating: String(s.rating) }} onClose={() => setEdit(false)} onSubmit={(v) => !!run((d) => saveMaster(d, 'suppliers', supplierValues(v), 'SUP', 'company'), 'Supplier saved')} />}
      {quote && <SupplierQuoteModal initial={quote} onClose={() => setQuote(null)} />}
      {pay && <PayModal billId={pay} onClose={() => setPay(null)} />}
    </>
  )
}

/* ---------- products ---------- */
export const productFields = (db: DB): Field[] => [
  { key: 'name', label: 'Product name', required: true, section: 'Identification', span: true },
  { key: 'categoryId', label: 'Category', type: 'select', required: true, section: 'Identification', options: db.categories.map((c) => ({ value: c.id, label: c.name })), fill: () => ({ subcategory: '' }) },
  { key: 'subcategory', label: 'Subcategory', type: 'select', section: 'Identification', options: (v) => (A.byId(db.categories, v.categoryId)?.subcategories || '').split(',').map((x) => x.trim()).filter(Boolean) },
  { key: 'brand', label: 'Brand', section: 'Identification' },
  { key: 'manufacturer', label: 'Manufacturer', section: 'Identification' },
  { key: 'model', label: 'Model number', section: 'Identification' },
  { key: 'partNo', label: 'Part number', section: 'Identification' },
  { key: 'specs', label: 'Technical specifications', type: 'textarea', section: 'Technical' },
  { key: 'grade', label: 'Material grade', section: 'Technical' },
  { key: 'dimensions', label: 'Size / dimensions', section: 'Technical' },
  { key: 'unit', label: 'Unit of measurement', type: 'select', options: UNITS, required: true, section: 'Commercial' },
  { key: 'hsn', label: 'HSN code', section: 'Commercial' },
  { key: 'gstRate', label: 'GST rate (%)', type: 'select', options: GST_RATES.map(String), required: true, section: 'Commercial' },
  { key: 'reorderLevel', label: 'Reorder level', type: 'number', hint: '0 = not stocked', section: 'Commercial' },
  { key: 'status', label: 'Status', type: 'select', options: ['Active', 'Inactive'], required: true, section: 'Commercial' },
  { key: 'preferredSupplierIds', label: 'Preferred suppliers', type: 'multi', options: db.suppliers.map((s) => ({ value: s.id, label: s.company, sub: s.category })), section: 'Commercial' },
  { key: 'description', label: 'Description', type: 'textarea', section: 'Commercial' },
]
export const blankProduct = (): Values => ({ name: '', categoryId: '', subcategory: '', brand: '', manufacturer: '', model: '', partNo: '', specs: '', grade: '', dimensions: '', unit: 'Nos', hsn: '', gstRate: '18', reorderLevel: 0, status: 'Active', preferredSupplierIds: [], description: '' })
export const productValues = (v: Values) => ({ ...v, gstRate: Number(v.gstRate), reorderLevel: Number(v.reorderLevel) || 0 })

/** Existing products that look like the one being typed, to avoid re-researching it. */
export function similarProducts(db: DB, v: Values) {
  const words = `${v.name} ${v.partNo} ${v.model}`.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2)
  if (!words.length) return []
  return db.products.filter((p) => p.id !== v.id).map((p) => {
    const hay = `${p.name} ${p.partNo} ${p.model} ${p.brand} ${p.specs}`.toLowerCase()
    return { p, score: words.filter((w) => hay.includes(w)).length / words.length }
  }).filter((x) => x.score >= 0.5).sort((a, b) => b.score - a.score).slice(0, 4).map((x) => x.p)
}
export const Similar = ({ db, v }: { db: DB; v: Values }) => {
  const found = similarProducts(db, v)
  return found.length ? <div className="note warn">Similar products already exist: {found.map((p) => <a key={p.id} href={`#/products/${p.id}`} target="_blank" rel="noreferrer">{p.code} {p.name}</a>)}</div> : null
}

function ProductModal({ initial, onClose }: { initial: Values; onClose: () => void }) {
  const { db, run } = useApp()
  const nav = useNavigate()
  return <FormModal title={initial.id ? 'Edit product' : 'Add product'} wide fields={productFields(db)} initial={initial} onClose={onClose} intro={(v) => <Similar db={db} v={v} />}
    onSubmit={(v) => {
      const r = run((d) => saveMaster(d, 'products', productValues(v), 'PRD', 'name'), 'Product saved')
      if (r && !v.id) nav(`/products/${r.value}`)
      return !!r
    }} />
}

export function Products({ mode = 'master' }: { mode?: 'master' | 'specifications' | 'history' }) {
  const { db } = useApp()
  const [edit, setEdit] = useState<Values | null>(() => window.location.hash.includes('new=1') ? blankProduct() : null)
  const remove = useRemove()
  const cat = (p: Product) => A.byId(db.categories, p.categoryId)?.name || '—'
  const stock = mode === 'master' ? stockSummary(db) : []
  const columns: Column<Product>[] = mode === 'specifications' ? [
    { label: 'Product', get: (p) => p.name }, { label: 'Model', get: (p) => p.model }, { label: 'Part no.', get: (p) => p.partNo }, { label: 'Specifications', get: (p) => p.specs },
    { label: 'Grade', get: (p) => p.grade }, { label: 'Size', get: (p) => p.dimensions }, { label: 'Unit', get: (p) => p.unit },
  ] : mode === 'history' ? [
    { label: 'Product', get: (p) => p.name }, { label: 'Code', get: (p) => p.code },
    { label: 'Inquiries', get: (p) => db.inquiries.filter((i) => i.items.some((x) => x.productId === p.id)).length, type: 'number' },
    { label: 'Supplier quotes', get: (p) => db.supplierQuotes.filter((q) => q.productId === p.id).length, type: 'number' },
    { label: 'Customer quotes', get: (p) => db.quotations.filter((q) => q.items.some((x) => x.productId === p.id)).length, type: 'number' },
    { label: 'Sales orders', get: (p) => db.orders.filter((o) => o.items.some((x) => x.productId === p.id)).length, type: 'number' },
    { label: 'Purchase orders', get: (p) => db.purchaseOrders.filter((o) => o.items.some((x) => x.productId === p.id)).length, type: 'number' },
  ] : [
    { label: 'Product', get: (p) => p.name }, { label: 'Code', get: (p) => p.code }, { label: 'Category', get: cat }, { label: 'Brand', get: (p) => p.brand }, { label: 'Part no.', get: (p) => p.partNo },
    { label: 'Unit', get: (p) => p.unit }, { label: 'GST %', get: (p) => p.gstRate, type: 'number' }, { label: 'Stock', get: (p) => stock.find((s) => s.product.id === p.id)?.onHand || 0, type: 'number' },
    { label: 'Status', get: (p) => p.status, type: 'status' },
  ]
  const title = { master: 'Product Master', specifications: 'Product Specifications', history: 'Product History' }[mode]
  const subtitle = { master: 'Every product researched or traded, searchable by name, code, part number or specification', specifications: 'Technical data for quick reference', history: 'Open a product to see past inquiries, rates, quotations and orders' }[mode]
  return (
    <>
      <PageHeader title={title} subtitle={subtitle} actions={<Button variant="primary" icon={<Plus size={15} />} onClick={() => setEdit(blankProduct())}>Add product</Button>} />
      <DataTable name={`products-${mode}`} rows={db.products} columns={columns} link={(p) => `/products/${p.id}`} searchText={(p) => `${p.code} ${p.partNo} ${p.model} ${p.brand} ${p.manufacturer} ${p.specs} ${p.hsn}`}
        filters={[{ key: 'category', label: 'Category', get: cat }, { key: 'brand', label: 'Brand', get: (p) => p.brand }, { key: 'status', label: 'Status', get: (p) => p.status }]}
        actions={mode === 'history' ? undefined : (p) => <>
          <button className="icon-btn" aria-label="Edit" title="Edit" onClick={() => setEdit({ ...p, gstRate: String(p.gstRate) })}><Pencil size={15} /></button>
          {mode === 'master' && <button className="icon-btn" aria-label="Delete" title="Delete" onClick={() => remove('products', p.id, 'product')}><Trash2 size={15} /></button>}
        </>} />
      {edit && <ProductModal initial={edit} onClose={() => setEdit(null)} />}
    </>
  )
}

export function ProductDetail() {
  const { db, cost, can, run } = useApp()
  const { id } = useParams()
  const nav = useNavigate()
  const remove = useRemove()
  const [edit, setEdit] = useState(false)
  const p = A.byId(db.products, id)
  if (!p) return <NotFound />
  const has = (l: { productId: string }[]) => l.some((x) => x.productId === p.id)
  const inquiries = db.inquiries.filter((i) => has(i.items))
  const quotes = db.supplierQuotes.filter((q) => q.productId === p.id).sort((a, b) => b.date.localeCompare(a.date))
  const sheets = db.costings.filter((c) => c.productId === p.id)
  const lineRows = <T extends { id: string; items: import('../data/types').Line[] }>(docs: T[]) => docs.flatMap((doc) => doc.items.filter((l) => l.productId === p.id).map((line) => ({ id: doc.id + line.id, doc, line })))
  const cq = lineRows(db.quotations), pos = lineRows(db.purchaseOrders), sos = lineRows(db.orders), inv = lineRows(db.invoices.filter((i) => !i.cancelled))
  const jobs = db.jobWorks.filter((j) => j.productId === p.id)
  const stock = stockSummary(db).find((s) => s.product.id === p.id)!
  const trend = [...quotes].reverse().reduce<{ date: string; supplier?: number; selling?: number }[]>((acc, q) => {
    let row = acc.find((r) => r.date === q.date)
    if (!row) acc.push(row = { date: q.date, supplier: quoteCalc(q).unitLanded })
    else row.supplier = Math.min(row.supplier!, quoteCalc(q).unitLanded)
    return acc
  }, [])
  for (const x of cq) {
    let row = trend.find((r) => r.date === x.doc.date)
    if (!row) trend.push(row = { date: x.doc.date })
    row.selling = x.line.rate
  }
  trend.sort((a, b) => a.date.localeCompare(b.date))
  return (
    <>
      <PageHeader title={p.name} status={p.status} subtitle={`${p.code} · ${p.brand} · ${p.partNo}`} actions={<>
        <Button icon={<Pencil size={14} />} onClick={() => setEdit(true)}>Edit</Button>
        <Button variant="ghost" icon={<Trash2 size={14} />} onClick={() => remove('products', p.id, 'product', () => nav('/products'))}>Delete</Button>
      </>} />
      <div className="stats">
        <div><span>In stock</span><b>{stock.onHand} {p.unit}</b><small>{stock.reserved} reserved</small></div>
        {cost && <div><span>Last landed rate</span><b>{quotes[0] ? inr(quoteCalc(quotes[0]).unitLanded) : '—'}</b><small>{quotes[0] && `${fmtDate(quotes[0].date)} · confirm before reuse`}</small></div>}
        <div><span>Last quoted price</span><b>{cq.length ? inr([...cq].sort((a, b) => b.doc.date.localeCompare(a.doc.date))[0].line.rate) : '—'}</b></div>
        <div><span>Times inquired</span><b>{inquiries.length}</b></div>
      </div>
      <Tabs tabs={[
        { key: 'overview', label: 'Overview', content: () => <Card><Info items={[['Category', A.byId(db.categories, p.categoryId)?.name], ['Subcategory', p.subcategory], ['Manufacturer', p.manufacturer], ['Brand', p.brand], ['Unit', p.unit], ['HSN', p.hsn], ['GST', `${p.gstRate}%`], ['Reorder level', p.reorderLevel || 'Not stocked'], ['Preferred suppliers', p.preferredSupplierIds.map((s) => sname(db, s)).join(', ')], ['Description', p.description]]} /></Card> },
        { key: 'specs', label: 'Specifications', content: () => <Card><Info items={[['Technical specifications', p.specs], ['Material grade', p.grade], ['Size / dimensions', p.dimensions], ['Model number', p.model], ['Part number', p.partNo]]} /></Card> },
        { key: 'inquiries', label: 'Historical Inquiries', count: inquiries.length, content: () => <DataTable name="product-inquiries" rows={inquiries} link={(r) => `/inquiries/${r.id}`} columns={[{ label: 'Inquiry', get: (r) => r.code }, { label: 'Date', get: (r) => r.date, type: 'date' }, { label: 'RFQ ref', get: (r) => r.rfqRef }, { label: 'Customer', get: (r) => cname(db, r.customerId) }, { label: 'Qty', get: (r) => sum(r.items.filter((i) => i.productId === p.id), (i) => i.qty), type: 'number' }, { label: 'Status', get: (r) => r.status, type: 'status' }]} /> },
        { key: 'quotes', label: 'Supplier Quotations', count: quotes.length, hidden: !cost, content: () => <>
          {trend.length > 1 && <Card title="Rate history (per unit)">
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={trend}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e6e9f0" />
                <XAxis dataKey="date" tickFormatter={(d) => fmtDate(d).slice(0, 6)} fontSize={12} /><YAxis fontSize={12} width={70} />
                <Tooltip formatter={(v) => inr(Number(v))} labelFormatter={(d) => fmtDate(String(d))} /><Legend />
                <Line connectNulls name="Best supplier landed" dataKey="supplier" stroke="#1f4e9c" strokeWidth={2} />
                <Line connectNulls name="Quoted selling price" dataKey="selling" stroke="#0f9d74" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </Card>}
          <DataTable name="product-supplier-rates" rows={quotes} link={(q) => q.inquiryId ? `/inquiries/${q.inquiryId}?tab=comparison&item=${q.inquiryItemId}` : `/suppliers/${q.supplierId}?tab=quotes`} columns={[{ label: 'Quotation', get: (q) => q.code }, { label: 'Date', get: (q) => q.date, type: 'date' }, { label: 'Supplier', get: (q) => sname(db, q.supplierId) }, { label: 'Qty', get: (q) => q.qty, type: 'number' }, { label: 'Rate', get: (q) => q.unitRate, type: 'money' }, { label: 'Landed / unit', get: (q) => quoteCalc(q).unitLanded, type: 'money' }, { label: 'Days', get: (q) => q.deliveryDays, type: 'number' }, { label: 'Price', get: (q) => q.validUntil >= today() ? 'Valid' : 'Historical', type: 'status' }]} />
        </> },
        { key: 'comparisons', label: 'Rate Comparison History', count: sheets.length, hidden: !cost, content: () => <DataTable name="product-comparisons" rows={sheets} link={(c) => `/inquiries/${c.inquiryId}?tab=comparison&item=${c.inquiryItemId}`} columns={[{ label: 'Sheet', get: (c) => c.code }, { label: 'Date', get: (c) => c.date, type: 'date' }, { label: 'Selected supplier', get: (c) => sname(db, c.supplierId) }, { label: 'Qty', get: (c) => c.qty, type: 'number' }, { label: 'Processing cost', get: (c) => c.processingCost, type: 'money', hide: true }, { label: 'Landed cost', get: (c) => costingCalc(c).landed, type: 'money' }, { label: 'Margin %', get: (c) => c.marginPct, type: 'number' }, { label: 'Selling / unit', get: (c) => costingCalc(c).unitSelling, type: 'money' }]} /> },
        { key: 'purchases', label: 'Purchase History', count: pos.length, hidden: !cost, content: () => <>
          <DataTable name="product-purchases" rows={pos} empty="Not purchased yet." link={(r) => `/purchase-orders/${r.doc.id}`} columns={[{ label: 'PO', get: (r) => r.doc.code }, { label: 'Date', get: (r) => r.doc.date, type: 'date' }, { label: 'Supplier', get: (r) => sname(db, r.doc.supplierId) }, { label: 'Qty', get: (r) => r.line.qty, type: 'number' }, { label: 'Accepted', get: (r) => acceptedFor(db, r.line.id), type: 'number' }, { label: 'Rate', get: (r) => r.line.rate, type: 'money' }]} />
          {jobs.length > 0 && <Card title="Processing costs" flush><div className="table-scroll"><table><thead><tr><th>Job work</th><th>Process</th><th>Vendor</th><th className="num">Qty</th><th className="num">Processing</th><th className="num">Transport</th></tr></thead>
            <tbody>{jobs.map((j) => <tr key={j.id}><td>{j.code}</td><td>{j.process}</td><td>{sname(db, j.vendorId)}</td><td className="num">{j.qty}</td><td className="num">{inr(j.processCost)}</td><td className="num">{inr(j.transportCost)}</td></tr>)}</tbody></table></div></Card>}
        </> },
        { key: 'sales', label: 'Sales History', count: inv.length, content: () => <>
          {can('quotations') && <Card title="Quoted to customers" flush><HistoryRows rows={cq.map((r) => ({ id: r.id, to: `/quotations/${r.doc.id}`, code: r.doc.code, date: r.doc.date, party: cname(db, r.doc.customerId), qty: r.line.qty, rate: r.line.rate, status: r.doc.status }))} /></Card>}
          {can('orders') && <Card title="Sales orders" flush><HistoryRows rows={sos.map((r) => ({ id: r.id, to: `/orders/${r.doc.id}`, code: r.doc.code, date: r.doc.date, party: cname(db, r.doc.customerId), qty: r.line.qty, rate: r.line.rate, status: orderStatus(db, r.doc) }))} /></Card>}
          {can('invoices') && <Card title="Invoiced sales" flush><HistoryRows rows={inv.map((r) => ({ id: r.id, to: `/invoices/${r.doc.id}`, code: r.doc.code, date: r.doc.date, party: cname(db, r.doc.customerId), qty: r.line.qty, rate: r.line.rate, status: invoiceInfo(db, r.doc).status }))} /></Card>}
        </> },
        { key: 'documents', label: 'Documents', count: p.documents?.length, content: () => <Card title="Datasheets and drawings (up to 300 KB each)"><FileInput value={p.documents || []} onChange={(docs) => run((d) => { A.byId(d.products, p.id)!.documents = docs }, 'Documents updated')} /></Card> },
      ]} />
      {edit && <ProductModal initial={{ ...p, gstRate: String(p.gstRate) }} onClose={() => setEdit(false)} />}
    </>
  )
}

function HistoryRows({ rows }: { rows: { id: string; to: string; code: string; date: string; party: string; qty: number; rate: number; status: string }[] }) {
  if (!rows.length) return <Empty text="No records yet." />
  return <div className="table-scroll"><table><thead><tr><th>Number</th><th>Date</th><th>Customer</th><th className="num">Qty</th><th className="num">Rate</th><th>Status</th></tr></thead>
    <tbody>{[...rows].sort((a, b) => b.date.localeCompare(a.date)).map((r) => <tr key={r.id}><td><RLink to={r.to}>{r.code}</RLink></td><td>{fmtDate(r.date)}</td><td>{r.party}</td><td className="num">{r.qty}</td><td className="num">{inr(r.rate)}</td><td><Badge status={r.status} /></td></tr>)}</tbody></table></div>
}

export function Categories() {
  const { db } = useApp()
  return <MasterPage title="Product Categories" subtitle="Editable categories and their subcategories" collection="categories" noun="category" dupKey="name" rows={db.categories}
    fields={[{ key: 'name', label: 'Category name', required: true }, { key: 'subcategories', label: 'Subcategories', type: 'textarea', hint: 'Separate with commas' }]} blank={() => ({ name: '', subcategories: '' })}
    columns={[{ label: 'Category', get: (c) => c.name }, { label: 'Subcategories', get: (c) => c.subcategories }, { label: 'Products', get: (c) => db.products.filter((p) => p.categoryId === c.id).length, type: 'number' }]} />
}

export function Employees() {
  const { db } = useApp()
  return <MasterPage title="Employees" subtitle="People and their roles. Each active employee signs in with their email and the demo password for their role." collection="employees" noun="employee" prefix="EMP" dupKey="email" rows={db.employees}
    fields={[{ key: 'name', label: 'Name', required: true }, { key: 'role', label: 'Role', type: 'select', options: ['Owner', 'Sales', 'Purchase', 'Accounts', 'Operations'], required: true }, { key: 'email', label: 'Email', type: 'email', required: true }, { key: 'mobile', label: 'Mobile', type: 'tel' }, { key: 'active', label: 'Active', type: 'checkbox' }]}
    blank={() => ({ name: '', role: 'Sales', email: '', mobile: '', active: true })}
    columns={[{ label: 'Code', get: (e) => e.code }, { label: 'Name', get: (e) => e.name }, { label: 'Role', get: (e) => e.role }, { label: 'Email', get: (e) => e.email }, { label: 'Mobile', get: (e) => e.mobile }, { label: 'Status', get: (e) => e.active ? 'Active' : 'Inactive', type: 'status' }]}
    filters={[{ key: 'role', label: 'Role', get: (e) => e.role }]} />
}

/** Customer quotations, sales orders, sales invoices and follow-ups. */
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Ban, Check, IndianRupee, Pencil, Plus, Send, ShoppingCart, Trash2, X } from 'lucide-react'
import type { DB, FollowUp, Line, Quotation, SalesOrder } from '../data/types'
import * as A from '../domain/actions'
import { addDays, docTotals, fmtDate, inr, invoiceInfo, lineAmounts, ORDER_STATUSES, orderProgress, orderStatus, PAYMENT_TERMS, today } from '../domain/calc'
import { useApp } from '../app/store'
import { Badge, Button, Card, Empty, PageHeader, RLink } from '../ui/ui'
import { DataTable } from '../ui/table'
import { FormFields, FormModal, useForm, type Field } from '../ui/form'
import { DocButton } from '../ui/documents'
import { QuotationSheet } from '../ui/quotation-sheet'
import { LineEditor, Totals } from '../ui/lines'
import { offersFor, priceFrom, SupplierOffers } from './supplier-quotes'
import { cname, customerOptions, ename, FollowUpModal, pname, ReceiptModal, useRemove } from './common'
import { NotFound } from './masters'

export function LineTable({ items }: { items: Line[] }) {
  const { db } = useApp()
  return <div className="table-scroll"><table>
    <thead><tr><th>Product</th><th className="num">Qty</th><th className="num">Rate</th><th className="num">Disc %</th><th className="num">GST %</th><th className="num">Amount</th></tr></thead>
    <tbody>{items.map((l) => <tr key={l.id}><td><RLink to={`/products/${l.productId}`}>{pname(db, l.productId)}</RLink><small>{l.description.replace(`${pname(db, l.productId)} — `, '').replace(pname(db, l.productId), '')}</small></td><td className="num">{l.qty} {l.unit}</td><td className="num">{inr(l.rate)}</td><td className="num">{l.discountPct || 0}</td><td className="num">{l.gstRate}</td><td className="num">{inr(lineAmounts(l).taxable)}</td></tr>)}</tbody>
  </table></div>
}

/* ---------- quotations ---------- */
/** A product added to a quotation starts from the best supplier price plus the usual profit, else the last price quoted. */
function startingPrice(db: DB, productId: string): Partial<Line> {
  const newest = <T extends { date: string }>(l: T[]) => [...l].sort((a, b) => b.date.localeCompare(a.date))[0]
  const best = offersFor(db, productId)[0]
  if (best) return priceFrom(db, best)
  const sold = newest(db.quotations.filter((q) => q.items.some((l) => l.productId === productId)))?.items.find((l) => l.productId === productId)
  return { rate: sold?.rate || 0, costRate: sold?.costRate || 0, supplierId: undefined }
}

export function Quotations() {
  const { db } = useApp()
  return (
    <>
      <PageHeader title="Customer Quotations" subtitle="Draft, submit, revise and convert" actions={<Link className="btn primary" to="/quotations/new"><Plus size={15} />New quotation</Link>} />
      <DataTable name="quotations" rows={db.quotations} link={(q) => `/quotations/${q.id}`} date={(q) => q.date} searchText={(q) => q.items.map((l) => l.description).join(' ')}
        columns={[
          { label: 'Quotation', get: (q) => q.code }, { label: 'Date', get: (q) => q.date, type: 'date' }, { label: 'Customer', get: (q) => cname(db, q.customerId) },
          { label: 'Value', get: (q) => docTotals(q).grand, type: 'money', total: true }, { label: 'Status', get: (q) => q.status, type: 'status' },
        ]}
        filters={[{ key: 'status', label: 'Status', get: (q) => q.status }, { key: 'stage', label: 'Stage', get: (q) => ['Draft', 'Submitted'].includes(q.status) ? 'Open' : 'Closed' }, { key: 'customer', label: 'Customer', get: (q) => cname(db, q.customerId) }]} />
    </>
  )
}

/** What a lead asked for, as quotation lines priced from the best supplier. A customer who came from a lead and has no quotation yet gets the same. */
function wantedLines(db: DB, customerId: string, leadId?: string | null): Line[] {
  const lead = A.byId(db.leads, leadId || '') || (db.quotations.some((q) => q.customerId === customerId) ? undefined
    : db.leads.find((l) => l.customerId === customerId && l.items?.some((i) => i.productId)))
  return (lead?.items || []).filter((i) => i.productId && i.qty > 0).map((i) => ({ ...i, id: A.uid(), ...startingPrice(db, i.productId) }))
}

export function QuotationEditor() {
  const { db, run, toast, cost } = useApp()
  const { id } = useParams()
  const [params] = useSearchParams()
  const nav = useNavigate()
  const existing = A.byId(db.quotations, id)
  const startCustomer = params.get('customer') || ''
  const terms = (cid?: string) => A.byId(db.customers, cid)?.paymentTerms || '30 Days'
  const [lines, setLines] = useState<Line[]>(() => existing ? structuredClone(existing.items) : wantedLines(db, startCustomer, params.get('lead')))
  // Only one product's suppliers are compared at a time.
  const [open, setOpen] = useState('')
  const comparing = cost ? lines.find((l) => l.id === open && l.productId) : undefined
  const fields: Field[] = [
    { key: 'customerId', label: 'Customer', type: 'search', required: true, options: customerOptions(db), fill: (v) => { if (!existing) setLines((now) => now.length ? now : wantedLines(db, v)); return { paymentTerms: terms(v), inquiryId: '' } } },
    { key: 'date', label: 'Date', type: 'date', required: true },
    { key: 'validUntil', label: 'Valid until', type: 'date', required: true },
    { key: 'paymentTerms', label: 'Payment terms', type: 'select', options: PAYMENT_TERMS, required: true },
    { key: 'deliveryTerms', label: 'Delivery terms' },
    { key: 'currency', label: 'Currency', type: 'select', options: ['INR'], required: true, hint: 'This version prices in Indian rupees' },
  ]
  const extra: Field[] = [
    { key: 'overallDiscountPct', label: 'Overall discount (%)', type: 'number' },
    { key: 'otherCharges', label: 'Other charges (₹)', type: 'number', hint: 'Transport, packing etc. 18% GST is added' },
    { key: 'notes', label: 'Notes', type: 'textarea' },
    { key: 'terms', label: 'Terms & conditions', type: 'textarea' },
  ]
  const form = useForm([...fields, ...extra], existing ? { ...existing } : {
    customerId: startCustomer, date: today(), validUntil: addDays(today(), db.settings.quoteValidDays), paymentTerms: terms(startCustomer),
    deliveryTerms: db.settings.deliveryTerms, currency: 'INR', overallDiscountPct: 0, otherCharges: 0, notes: '', terms: db.settings.quoteTerms,
  })
  if (id && !existing) return <NotFound />
  if (existing && existing.status !== 'Draft') return <Card><Empty text={`${existing.code} has been sent, so it cannot be edited. Make a new quotation instead.`} /></Card>
  const doc = { items: lines, overallDiscountPct: Number(form.values.overallDiscountPct) || 0, otherCharges: Number(form.values.otherCharges) || 0 }
  const save = (submit: boolean) => {
    if (!form.check()) return toast('Please correct the highlighted fields.', true)
    const rec = { code: '', baseCode: '', revision: 0, status: 'Draft', ...form.values, ...doc, id: existing?.id || A.uid() } as unknown as Quotation
    const r = run((d) => { const qid = A.saveQuotation(d, rec); if (submit) A.setQuotationStatus(d, qid, 'Submitted'); return qid }, submit ? 'Quotation saved and marked as submitted' : 'Draft saved')
    if (r) nav(`/quotations/${r.value}`, { replace: true })
  }
  return (
    <>
      <PageHeader title={existing ? `Edit ${existing.code}` : 'New quotation'} subtitle="Choose the customer, add products, then save" />
      <Card><FormFields fields={fields} values={form.values} errors={form.errors} set={form.set} /></Card>
      <Card title="Products"><LineEditor db={db} lines={lines} onChange={setLines} price={(productId) => startingPrice(db, productId)} hidePrice rowAction={cost ? (l) => <div className="compare-cell">
        <Button small variant={l.id === open ? 'primary' : undefined} onClick={() => setOpen(l.id === open ? '' : l.id)}>{l.id === open ? 'Close' : 'Compare'}</Button>
        <small>{A.byId(db.suppliers, l.supplierId)?.company}</small>
      </div> : undefined} /></Card>
      {comparing && <SupplierOffers key={comparing.id + comparing.productId} line={comparing} onClose={() => setOpen('')} onChoose={(patch) => setLines((all) => all.map((o) => o.id === comparing.id ? { ...o, ...patch } : o))} />}
      <div className="split">
        <Card><FormFields fields={extra} values={form.values} errors={form.errors} set={form.set} /></Card>
        <Card title="Summary"><Totals doc={doc} showProfit={cost} /></Card>
      </div>
      <div className="sticky-actions">
        <Button onClick={() => nav(-1)}>Cancel</Button>
        <Button onClick={() => save(false)}>Save draft</Button>
        <Button variant="primary" onClick={() => save(true)}>Save & submit</Button>
      </div>
    </>
  )
}

export function QuotationDetail() {
  const { db, run, confirm, cost } = useApp()
  const { id } = useParams()
  const nav = useNavigate()
  const remove = useRemove()
  const [convert, setConvert] = useState(false)
  const q = A.byId(db.quotations, id)
  if (!q) return <NotFound />
  const order = db.orders.find((o) => o.quotationId === q.id && !o.cancelled)
  const revisions = db.quotations.filter((x) => x.baseCode === q.baseCode).sort((a, b) => a.revision - b.revision)
  const sums = docTotals(q)
  const mark = (s: 'Submitted' | 'Accepted' | 'Rejected') => confirm({ title: `Mark ${q.code} as ${s}?`, message: s === 'Submitted' ? 'Use this once you have sent the quotation to the customer. It can then no longer be changed.' : `This records the customer's decision.`, label: `Mark ${s}`, onYes: () => run((d) => A.setQuotationStatus(d, q.id, s), `Quotation ${s.toLowerCase()}`) })
  return (
    <>
      <PageHeader title={q.code} status={q.status} actions={<>
        <DocButton kind="quotation" id={q.id} />
        {q.status === 'Draft' && <><Button icon={<Pencil size={14} />} onClick={() => nav(`/quotations/${q.id}/edit`)}>Edit</Button><Button variant="primary" icon={<Send size={14} />} onClick={() => mark('Submitted')}>Submit</Button></>}
        {q.status === 'Submitted' && <><Button variant="primary" icon={<Check size={14} />} onClick={() => mark('Accepted')}>Accepted</Button><Button icon={<X size={14} />} onClick={() => mark('Rejected')}>Rejected</Button></>}
        {q.status === 'Accepted' && !order && <Button variant="primary" icon={<ShoppingCart size={14} />} onClick={() => setConvert(true)}>Convert to sales order</Button>}
        {q.status === 'Draft' && <Button variant="ghost" icon={<Trash2 size={14} />} onClick={() => remove('quotations', q.id, 'quotation', () => nav('/quotations'))}>Delete</Button>}
      </>} />
      {order && <div className="note">Converted to sales order <RLink to={`/orders/${order.id}`}>{order.code}</RLink>.</div>}
      <QuotationSheet q={q} />
      {cost && sums.cost > 0 && <p className="private-note">Only you see this — estimated margin <b>{inr(sums.profit)}</b> ({sums.taxable ? (sums.profit / sums.taxable * 100).toFixed(1) : 0}%). It is not on the customer's copy.</p>}
      {revisions.length > 1 && <p className="private-note">Other versions: {revisions.filter((r) => r.id !== q.id).map((r) => <span key={r.id}><RLink to={`/quotations/${r.id}`}>{r.code}</RLink> ({r.status}) </span>)}</p>}
      {convert && <FormModal title="Convert to sales order" submitLabel="Create sales order" onClose={() => setConvert(false)}
        fields={[{ key: 'customerPO', label: 'Customer PO number', required: true }, { key: 'deliveryDate', label: 'Delivery date', type: 'date', required: true }]}
        initial={{ customerPO: `TEST-PO-${q.code.slice(-4)}`, deliveryDate: addDays(today(), 21) }}
        onSubmit={(v) => { const r = run((d) => A.convertQuotation(d, q.id, v as { customerPO: string; deliveryDate: string }), 'Sales order created'); if (r) nav(`/orders/${r.value}`); return !!r }} />}
    </>
  )
}

/* ---------- sales orders ---------- */
export const orderTags = (status: string) => {
  const t = [status]
  if (!['Completed', 'Delivered', 'Cancelled', 'Pending Approval'].includes(status)) t.push('Pending delivery')
  if (['Approved', 'Purchase Pending', 'Partially Purchased'].includes(status)) t.push('In procurement')
  if (['Material Received', 'Processing'].includes(status)) t.push('In processing')
  if (!['Cancelled', 'Pending Approval'].includes(status)) t.push('Confirmed')
  return t
}

export function Orders() {
  const { db, can } = useApp()
  return (
    <>
      <PageHeader title="Sales Orders" subtitle="Confirmed customer orders and their live progress" actions={can('quotations') && <Link className="btn primary" to="/orders/new"><Plus size={15} />New sales order</Link>} />
      <DataTable name="sales-orders" rows={db.orders} link={(o) => `/orders/${o.id}`} date={(o) => o.date} searchText={(o) => o.items.map((l) => l.description).join(' ')}
        columns={[
          { label: 'Order', get: (o) => o.code }, { label: 'Date', get: (o) => o.date, type: 'date' }, { label: 'Customer', get: (o) => cname(db, o.customerId) }, { label: 'Customer PO', hide: true, get: (o) => o.customerPO },
          { label: 'Products', get: (o) => `${o.items[0]?.qty} ${o.items[0]?.unit} ${pname(db, o.items[0]?.productId)}${o.items.length > 1 ? ` + ${o.items.length - 1} more` : ''}` },
          { label: 'Delivery by', get: (o) => o.deliveryDate, type: 'date' }, { label: 'Value', get: (o) => docTotals(o).grand, type: 'money', total: true }, { label: 'Status', get: (o) => orderStatus(db, o), type: 'status' },
        ]}
        filters={[{ key: 'status', label: 'Status', get: (o) => orderStatus(db, o), options: ORDER_STATUSES }, { key: 'stage', label: 'Stage', get: (o) => orderTags(orderStatus(db, o)).slice(1) }, { key: 'customer', label: 'Customer', get: (o) => cname(db, o.customerId) }]} />
    </>
  )
}

export function OrderEditor() {
  const { db, run, toast, cost } = useApp()
  const { id } = useParams()
  const nav = useNavigate()
  const existing = A.byId(db.orders, id)
  const [lines, setLines] = useState<Line[]>(() => existing ? structuredClone(existing.items) : [])
  const fields: Field[] = [
    { key: 'customerId', label: 'Customer', type: 'search', required: true, readOnly: !!existing, options: customerOptions(db), fill: (v) => { const c = A.byId(db.customers, v); return { shippingAddress: c?.shippingAddress, paymentTerms: c?.paymentTerms, quotationId: '' } } },
    { key: 'quotationId', label: 'Quotation reference', type: 'search', readOnly: !!existing, options: (v) => db.quotations.filter((q) => q.customerId === v.customerId && q.status === 'Accepted').map((q) => ({ value: q.id, label: q.code })),
      fill: (v) => { const q = A.byId(db.quotations, v); if (!q) return {}; setLines(q.items.map((l) => ({ ...l, id: A.uid() }))); return { inquiryId: q.inquiryId, overallDiscountPct: q.overallDiscountPct, otherCharges: q.otherCharges, paymentTerms: q.paymentTerms } } },
    { key: 'date', label: 'Order date', type: 'date', required: true },
    { key: 'customerPO', label: 'Customer PO number', required: true },
    { key: 'deliveryDate', label: 'Delivery date', type: 'date', required: true },
    { key: 'paymentTerms', label: 'Payment terms', type: 'select', options: PAYMENT_TERMS, required: true },
    { key: 'shippingAddress', label: 'Shipping address', type: 'textarea', required: true },
    { key: 'instructions', label: 'Delivery instructions', type: 'textarea' },
  ]
  const extra: Field[] = [{ key: 'overallDiscountPct', label: 'Overall discount (%)', type: 'number' }, { key: 'otherCharges', label: 'Other charges (₹)', type: 'number' }]
  const form = useForm(fields, existing ? { ...existing } : { customerId: '', quotationId: '', date: today(), customerPO: '', deliveryDate: addDays(today(), 21), paymentTerms: '30 Days', shippingAddress: '', instructions: '', overallDiscountPct: 0, otherCharges: 0 })
  if (id && !existing) return <NotFound />
  const doc = { items: lines, overallDiscountPct: Number(form.values.overallDiscountPct) || 0, otherCharges: Number(form.values.otherCharges) || 0 }
  const save = () => {
    if (!form.check()) return toast('Please correct the highlighted fields.', true)
    const rec = { code: '', approved: false, cancelled: false, ...form.values, ...doc, id: existing?.id || A.uid() } as unknown as SalesOrder
    const r = run((d) => A.saveOrder(d, rec), 'Sales order saved')
    if (r) nav(`/orders/${r.value}`, { replace: true })
  }
  return (
    <>
      <PageHeader title={existing ? `Edit ${existing.code}` : 'New sales order'} />
      <Card><FormFields fields={fields} values={form.values} errors={form.errors} set={form.set} /></Card>
      <Card title="Products"><LineEditor db={db} lines={lines} onChange={setLines} /></Card>
      <div className="split"><Card><FormFields fields={extra} values={form.values} errors={form.errors} set={form.set} /></Card><Card title="Summary"><Totals doc={doc} showProfit={cost} /></Card></div>
      <div className="sticky-actions"><Button onClick={() => nav(-1)}>Cancel</Button><Button variant="primary" onClick={save}>Save order</Button></div>
    </>
  )
}

/* ---------- invoices ---------- */
export function Invoices() {
  const { db, run } = useApp()
  const nav = useNavigate()
  const [creating, setCreating] = useState(false)
  const billable = db.orders.filter((o) => !o.cancelled && orderProgress(db, o).some((p) => p.toInvoice > 0))
  return (
    <>
      <PageHeader title="Sales Invoices" subtitle="Raised from dispatched material. Demo records, not statutory e-invoices." actions={<Button variant="primary" icon={<Plus size={15} />} onClick={() => setCreating(true)}>New invoice</Button>} />
      <DataTable name="sales-invoices" rows={db.invoices} link={(i) => `/invoices/${i.id}`} date={(i) => i.date}
        columns={[
          { label: 'Invoice', get: (i) => i.code }, { label: 'Date', hide: true, get: (i) => i.date, type: 'date' }, { label: 'Customer', get: (i) => cname(db, i.customerId) }, { label: 'Order', hide: true, get: (i) => A.byId(db.orders, i.salesOrderId)?.code || '' },
          { label: 'Due date', get: (i) => i.dueDate, type: 'date' }, { label: 'Amount', get: (i) => invoiceInfo(db, i).total, type: 'money', total: true },
          { label: 'Outstanding', get: (i) => invoiceInfo(db, i).outstanding, type: 'money', total: true }, { label: 'Status', get: (i) => invoiceInfo(db, i).status, type: 'status' },
        ]}
        filters={[{ key: 'status', label: 'Status', get: (i) => invoiceInfo(db, i).status }, { key: 'customer', label: 'Customer', get: (i) => cname(db, i.customerId) }]} />
      {creating && <FormModal title="New sales invoice" submitLabel="Generate invoice" onClose={() => setCreating(false)} initial={{ orderId: '' }}
        intro={<div className="note">{billable.length ? 'The invoice covers everything dispatched and not yet invoiced.' : 'There is nothing to invoice. Dispatch material against a sales order first.'}</div>}
        fields={[{ key: 'orderId', label: 'Sales order', type: 'search', required: true, span: true, options: billable.map((o) => ({ value: o.id, label: `${o.code} — ${cname(db, o.customerId)}` })) }]}
        onSubmit={(v) => { const r = run((d) => A.createInvoice(d, v.orderId), 'Invoice created'); if (r) nav(`/invoices/${r.value}`); return !!r }} />}
    </>
  )
}

export function InvoiceDetail() {
  const { db, run, can, confirm } = useApp()
  const { id } = useParams()
  const [pay, setPay] = useState(false)
  const [follow, setFollow] = useState(false)
  const inv = A.byId(db.invoices, id)
  if (!inv) return <NotFound />
  const x = invoiceInfo(db, inv)
  const receipts = db.receipts.filter((r) => r.invoiceId === inv.id)
  const follows = db.followUps.filter((f) => f.invoiceId === inv.id)
  return (
    <>
      <PageHeader title={inv.code} status={x.status} subtitle={<><RLink to={`/customers/${inv.customerId}`}>{cname(db, inv.customerId)}</RLink> · against <RLink to={`/orders/${inv.salesOrderId}`}>{A.byId(db.orders, inv.salesOrderId)?.code}</RLink></>} actions={<>
        <DocButton kind="invoice" id={inv.id} />
        {x.outstanding > 0 && can('receipts') && <Button variant="primary" icon={<IndianRupee size={14} />} onClick={() => setPay(true)}>Record payment</Button>}
        {x.outstanding > 0 && can('payment-followups') && <Button icon={<Plus size={14} />} onClick={() => setFollow(true)}>Payment follow-up</Button>}
        {!inv.cancelled && !receipts.length && can('receipts') && <Button variant="ghost" icon={<Ban size={14} />} onClick={() => confirm({ title: `Cancel ${inv.code}?`, message: 'The invoice stays on record as cancelled.', label: 'Cancel invoice', danger: true, onYes: () => run((d) => A.cancelInvoice(d, inv.id), 'Invoice cancelled') })}>Cancel invoice</Button>}
      </>} />
      <div className="stats">
        <div><span>Invoice amount</span><b>{inr(x.total)}</b></div><div><span>Received</span><b className="good">{inr(x.received)}</b></div>
        <div><span>Outstanding</span><b className={x.outstanding ? 'bad' : ''}>{inr(x.outstanding)}</b></div>
        <div><span>Due date</span><b>{fmtDate(inv.dueDate)}</b><small>{inv.paymentTerms}{x.overdueDays ? ` · ${x.overdueDays} days overdue` : ''}</small></div>
      </div>
      <Card title="Items" flush><LineTable items={inv.items} /></Card>
      <div className="split">
        <Card title="Payments received" flush>{receipts.length ? <table><tbody>{receipts.map((r) => <tr key={r.id}><td>{r.code}<small>{fmtDate(r.date)} · {r.mode} {r.reference}</small></td><td className="num">{inr(r.amount)}</td><td className="num"><DocButton kind="receipt" id={r.id} small label="Receipt" /></td></tr>)}</tbody></table> : <Empty text="No payment received yet." />}</Card>
        <Card title="Summary"><Totals doc={inv} /></Card>
      </div>
      {follows.length > 0 && <Card title="Follow-ups" flush><ul className="feed">{follows.map((f) => <li key={f.id}><div>{f.notes} <Badge status={f.status} /></div><small>{fmtDate(f.date)} · {ename(db, f.assignedId)}{f.nextDate && ` · next ${fmtDate(f.nextDate)}`}</small></li>)}</ul></Card>}
      {pay && <ReceiptModal invoiceId={inv.id} onClose={() => setPay(false)} />}
      {follow && <FollowUpModal preset={{ kind: 'Payment', invoiceId: inv.id, priority: x.overdueDays ? 'High' : 'Medium', nextDate: addDays(today(), 2) }} onClose={() => setFollow(false)} />}
    </>
  )
}

/* ---------- follow-ups ---------- */
export function FollowUps({ kind }: { kind: 'Sales' | 'Payment' }) {
  const { db, run } = useApp()
  const remove = useRemove()
  const [params] = useSearchParams()
  const [edit, setEdit] = useState<FollowUp | 'new' | null>(params.get('new') ? 'new' : null)
  const t = today()
  const due = (f: FollowUp) => f.status !== 'Open' || !f.nextDate ? 'Closed' : f.nextDate < t ? 'Missed' : f.nextDate === t ? 'Due today' : 'Upcoming'
  const rows = db.followUps.filter((f) => f.kind === kind).sort((a, b) => (a.status === 'Open' ? 0 : 1) - (b.status === 'Open' ? 0 : 1) || (a.nextDate || '9').localeCompare(b.nextDate || '9'))
  const who = (f: FollowUp) => f.customerId ? cname(db, f.customerId) : A.byId(db.leads, f.leadId)?.company || '—'
  const inv = (f: FollowUp) => A.byId(db.invoices, f.invoiceId)
  const actions = (f: FollowUp) => <>
    {f.status === 'Open' && <button className="icon-btn" title="Mark done" aria-label="Mark done" onClick={() => run((d) => { A.byId(d.followUps, f.id)!.status = 'Done' }, 'Follow-up marked done')}><Check size={15} /></button>}
    <button className="icon-btn" title="Update" aria-label="Update" onClick={() => setEdit(f)}><Pencil size={15} /></button>
    <button className="icon-btn" title="Delete" aria-label="Delete" onClick={() => remove('followUps', f.id, 'follow-up')}><Trash2 size={15} /></button>
  </>
  return (
    <>
      <PageHeader title={kind === 'Payment' ? 'Payment Follow-ups' : 'Customer Follow-ups'} subtitle="In-app reminders only. No email or WhatsApp messages are sent." actions={<Button variant="primary" icon={<Plus size={15} />} onClick={() => setEdit('new')}>Add follow-up</Button>} />
      <DataTable name={`${kind.toLowerCase()}-followups`} rows={rows} actions={actions}
        link={kind === 'Payment' ? (f) => `/invoices/${f.invoiceId}` : (f) => f.leadId ? `/leads/${f.leadId}` : `/customers/${f.customerId}`}
        columns={[
          { label: 'Customer / lead', get: who },
          ...(kind === 'Payment' ? [
            { label: 'Invoice', get: (f: FollowUp) => inv(f)?.code || '' },
            { label: 'Outstanding', get: (f: FollowUp) => inv(f) ? invoiceInfo(db, inv(f)!).outstanding : 0, type: 'money' as const },
            { label: 'Due date', hide: true, get: (f: FollowUp) => inv(f)?.dueDate || '', type: 'date' as const },
          ] : [{ label: 'Mode', get: (f: FollowUp) => f.mode }]),
          { label: 'Next follow-up', get: (f) => f.nextDate, type: 'date' }, { label: 'Reminder', get: due, type: 'status' }, { label: 'Assigned to', hide: true, get: (f) => ename(db, f.assignedId) },
          { label: 'Priority', get: (f) => f.priority, type: 'status' }, { label: 'Status', hide: true, get: (f) => f.status, type: 'status' }, { label: 'Notes', hide: true, get: (f) => f.notes },
        ]}
        filters={[{ key: 'reminder', label: 'Reminder', get: due }, { key: 'status', label: 'Status', get: (f) => f.status }, { key: 'assigned', label: 'Assigned', get: (f) => ename(db, f.assignedId) }]} />
      {edit && <FollowUpModal record={edit === 'new' ? undefined : edit} preset={{ kind }} onClose={() => setEdit(null)} />}
    </>
  )
}

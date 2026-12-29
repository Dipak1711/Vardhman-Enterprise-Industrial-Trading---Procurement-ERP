/** Requisitions, purchase orders, goods receipts, purchase bills and supplier payments. */
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Ban, IndianRupee, PackageCheck, Pencil, Plus, Send, ShoppingCart, Trash2 } from 'lucide-react'
import type { Line, PurchaseOrder, Requisition } from '../data/types'
import * as A from '../domain/actions'
import { acceptedFor, addDays, billInfo, fmtDate, inr, lineAmounts, orderProgress, PAYMENT_TERMS, poStatus, poTotals, prStatus, round, TERM_DAYS, today } from '../domain/calc'
import { useApp } from '../app/store'
import { Button, Card, Empty, Info, Modal, PageHeader, RLink, SearchSelect } from '../ui/ui'
import { DataTable } from '../ui/table'
import { FormFields, FormModal, useForm, type Field } from '../ui/form'
import { DocButton } from '../ui/documents'
import { LineEditor, Totals } from '../ui/lines'
import { LOCATIONS, orderOptions, PayModal, pname, PRIORITIES, sname, supplierOptions, useRemove } from './common'
import { NotFound } from './masters'

/* ---------- requisitions ---------- */
export function Requisitions() {
  const { db, run, toast } = useApp()
  const remove = useRemove()
  const nav = useNavigate()
  const [edit, setEdit] = useState<Requisition | null>(null)
  const [raise, setRaise] = useState(false)
  const order = (r: Requisition) => A.byId(db.orders, r.salesOrderId)?.code || ''
  const open = db.requisitions.filter((r) => prStatus(db, r) === 'Open')
  const makePOs = (ids: string[]) => { const x = run((d) => A.generatePOs(d, ids), 'Draft purchase orders created'); if (x) nav('/purchase-orders?status=Draft') }
  const needing = db.orders.filter((o) => o.approved && !o.cancelled && orderProgress(db, o).some((p) => p.onPO < p.ordered && !db.requisitions.some((r) => r.soItemId === p.item.id && !r.cancelled)))
  return (
    <>
      <PageHeader title="Purchase Requisitions" subtitle="What needs to be bought for confirmed orders" actions={<>
        <Button icon={<Plus size={15} />} onClick={() => setRaise(true)}>Raise from sales order</Button>
        <Button variant="primary" icon={<ShoppingCart size={15} />} onClick={() => open.length ? makePOs(open.map((r) => r.id)) : toast('There are no open requisitions.', true)}>Create POs for all open ({open.length})</Button>
      </>} />
      <DataTable name="purchase-requisitions" rows={db.requisitions} date={(r) => r.date}
        columns={[
          { label: 'PR', get: (r) => r.code }, { label: 'Sales order', get: order, render: (r) => <RLink to={`/orders/${r.salesOrderId}`}>{order(r)}</RLink> }, { label: 'Product', get: (r) => pname(db, r.productId) },
          { label: 'Quantity', get: (r) => r.qty, type: 'number' }, { label: 'Preferred supplier', get: (r) => sname(db, r.supplierId) }, { label: 'Required by', get: (r) => r.requiredDate, type: 'date' },
          { label: 'Priority', get: (r) => r.priority, type: 'status' }, { label: 'Status', get: (r) => prStatus(db, r), type: 'status' },
        ]}
        filters={[{ key: 'status', label: 'Status', get: (r) => prStatus(db, r) }, { key: 'supplier', label: 'Supplier', get: (r) => sname(db, r.supplierId) }]}
        actions={(r) => prStatus(db, r) === 'Open' ? <>
          <Button small onClick={() => makePOs([r.id])}>Create PO</Button>
          <button className="icon-btn" title="Edit" aria-label="Edit" onClick={() => setEdit(r)}><Pencil size={15} /></button>
          <button className="icon-btn" title="Delete" aria-label="Delete" onClick={() => remove('requisitions', r.id, 'requisition')}><Trash2 size={15} /></button>
        </> : null} />
      {edit && <FormModal title={`Edit ${edit.code}`} onClose={() => setEdit(null)} initial={{ ...edit }}
        fields={[{ key: 'qty', label: 'Required quantity', type: 'number', required: true }, { key: 'supplierId', label: 'Preferred supplier', type: 'search', required: true, options: supplierOptions(db) }, { key: 'requiredDate', label: 'Required date', type: 'date', required: true }, { key: 'priority', label: 'Priority', type: 'select', options: PRIORITIES, required: true }]}
        onSubmit={(v) => !!run((d) => { if (!(v.qty > 0)) throw new Error('Quantity must be greater than zero.'); A.upsert(d.requisitions, v as Requisition) }, 'Requisition saved')} />}
      {raise && <FormModal title="Raise requisitions" submitLabel="Raise" onClose={() => setRaise(false)} initial={{ orderId: '' }}
        intro={!needing.length && <div className="note">Every approved order already has requisitions or purchase orders.</div>}
        fields={[{ key: 'orderId', label: 'Sales order', type: 'search', required: true, span: true, options: orderOptions(db).filter((o) => needing.some((x) => x.id === o.value)) }]}
        onSubmit={(v) => !!run((d) => A.generateRequisitions(d, v.orderId), 'Requisitions raised')} />}
    </>
  )
}

/* ---------- purchase orders ---------- */
export function PurchaseOrders() {
  const { db } = useApp()
  const so = (p: PurchaseOrder) => A.byId(db.orders, p.salesOrderId)?.code || ''
  const delivery = (p: PurchaseOrder) => ['Issued', 'Partially Received'].includes(poStatus(db, p)) ? ['Pending receipt', p.expectedDate < today() ? 'Supplier overdue' : 'Awaiting material'] : ['Other']
  return (
    <>
      <PageHeader title="Purchase Orders" subtitle="Supplier-wise orders and what is still to be received" actions={<Link className="btn primary" to="/purchase-orders/new"><Plus size={15} />New purchase order</Link>} />
      <DataTable name="purchase-orders" rows={db.purchaseOrders} link={(p) => `/purchase-orders/${p.id}`} date={(p) => p.date} searchText={(p) => p.items.map((l) => l.description).join(' ')}
        columns={[
          { label: 'PO', get: (p) => p.code }, { label: 'Date', hide: true, get: (p) => p.date, type: 'date' }, { label: 'Supplier', get: (p) => sname(db, p.supplierId) }, { label: 'Sales order', hide: true, get: so },
          { label: 'Expected', get: (p) => p.expectedDate, type: 'date' }, { label: 'Amount', get: (p) => poTotals(p).grand, type: 'money', total: true }, { label: 'Status', get: (p) => poStatus(db, p), type: 'status' },
        ]}
        filters={[{ key: 'status', label: 'Status', get: (p) => poStatus(db, p) }, { key: 'delivery', label: 'Delivery', get: delivery }, { key: 'supplier', label: 'Supplier', get: (p) => sname(db, p.supplierId) }]} />
    </>
  )
}

export function POEditor() {
  const { db, run, toast } = useApp()
  const { id } = useParams()
  const nav = useNavigate()
  const existing = A.byId(db.purchaseOrders, id)
  const [params] = useSearchParams()
  const from = A.byId(db.suppliers, params.get('supplier') || '')
  const [lines, setLines] = useState<Line[]>(() => existing ? structuredClone(existing.items) : [])
  const fields: Field[] = [
    { key: 'supplierId', label: 'Supplier', type: 'search', required: true, options: supplierOptions(db), fill: (v) => { const s = A.byId(db.suppliers, v); return s ? { paymentTerms: s.paymentTerms } : {} } },
    { key: 'salesOrderId', label: 'Sales order reference', type: 'search', options: orderOptions(db), hint: 'Picks up products still to be ordered',
      fill: (v) => {
        const so = A.byId(db.orders, v)
        if (so) setLines(orderProgress(db, so).filter((p) => p.onPO < p.ordered).map((p) => ({ ...p.item, id: A.uid(), soItemId: p.item.id, qty: round(p.ordered - p.onPO), rate: p.item.costRate, discountPct: 0, prId: db.requisitions.find((r) => r.soItemId === p.item.id && !r.cancelled)?.id })))
        return {}
      } },
    { key: 'date', label: 'Order date', type: 'date', required: true },
    { key: 'expectedDate', label: 'Expected delivery', type: 'date', required: true },
    { key: 'paymentTerms', label: 'Payment terms', type: 'select', options: PAYMENT_TERMS, required: true },
    { key: 'deliveryAddress', label: 'Delivery address', type: 'textarea', required: true },
    { key: 'notes', label: 'Notes', type: 'textarea' },
  ]
  const extra: Field[] = [{ key: 'freight', label: 'Freight (₹)', type: 'number', hint: '18% GST is added' }]
  const form = useForm(fields, existing ? { ...existing } : { supplierId: from?.id || '', salesOrderId: '', date: today(), expectedDate: addDays(today(), 10), paymentTerms: from?.paymentTerms || '30 Days', deliveryAddress: db.settings.address, notes: '', freight: 0 })
  if (id && !existing) return <NotFound />
  if (existing && db.grns.some((g) => g.poId === existing.id)) return <Card><Empty text="Material has been received against this order, so it can no longer be edited." /></Card>
  const freight = Number(form.values.freight) || 0
  const save = () => {
    if (!form.check()) return toast('Please correct the highlighted fields.', true)
    const rec = { code: '', status: 'Draft', ...form.values, freight, items: lines.map((l) => ({ ...l, costRate: l.rate })), id: existing?.id || A.uid(), salesOrderId: form.values.salesOrderId || undefined } as unknown as PurchaseOrder
    const r = run((d) => A.savePO(d, rec), 'Purchase order saved')
    if (r) nav(`/purchase-orders/${r.value}`, { replace: true })
  }
  return (
    <>
      <PageHeader title={existing ? `Edit ${existing.code}` : 'New purchase order'} />
      <Card><FormFields fields={fields} values={form.values} errors={form.errors} set={form.set} /></Card>
      <Card title="Items"><LineEditor db={db} lines={lines} onChange={setLines} buying /></Card>
      <div className="split"><Card><FormFields fields={extra} values={form.values} errors={form.errors} set={form.set} /></Card><Card title="Summary"><Totals doc={{ items: lines, otherCharges: freight }} otherLabel="Freight" /></Card></div>
      <div className="sticky-actions"><Button onClick={() => nav(-1)}>Cancel</Button><Button variant="primary" onClick={save}>Save purchase order</Button></div>
    </>
  )
}

export function PODetail() {
  const { db, run, confirm, can } = useApp()
  const { id } = useParams()
  const nav = useNavigate()
  const remove = useRemove()
  const [receive, setReceive] = useState(false)
  const po = A.byId(db.purchaseOrders, id)
  if (!po) return <NotFound />
  const status = poStatus(db, po)
  const grns = db.grns.filter((g) => g.poId === po.id)
  const bills = db.bills.filter((b) => b.poId === po.id)
  return (
    <>
      <PageHeader title={po.code} status={status} subtitle={<><RLink to={`/suppliers/${po.supplierId}`}>{sname(db, po.supplierId)}</RLink> · {fmtDate(po.date)}</>} actions={<>
        <DocButton kind="po" id={po.id} />
        {po.status === 'Draft' && <Button variant="primary" icon={<Send size={14} />} onClick={() => run((d) => A.setPOStatus(d, po.id, 'Issued'), 'Purchase order marked as issued')}>Mark as issued</Button>}
        {po.status === 'Issued' && status !== 'Received' && can('grn') && <Button variant="primary" icon={<PackageCheck size={14} />} onClick={() => setReceive(true)}>Receive material</Button>}
        {!grns.length && po.status !== 'Cancelled' && <><Link className="btn" to={`/purchase-orders/${po.id}/edit`}><Pencil size={14} />Edit</Link>
          <Button variant="ghost" icon={<Ban size={14} />} onClick={() => confirm({ title: `Cancel ${po.code}?`, message: 'The order stays on record as cancelled.', label: 'Cancel PO', danger: true, onYes: () => run((d) => A.setPOStatus(d, po.id, 'Cancelled'), 'Purchase order cancelled') })}>Cancel PO</Button></>}
        {po.status === 'Draft' && <Button variant="ghost" icon={<Trash2 size={14} />} onClick={() => remove('purchaseOrders', po.id, 'purchase order', () => nav('/purchase-orders'))}>Delete</Button>}
      </>} />
      <Card><Info items={[['Sales order', po.salesOrderId && <RLink to={`/orders/${po.salesOrderId}`}>{A.byId(db.orders, po.salesOrderId)?.code}</RLink>], ['Requisitions', po.items.map((l) => A.byId(db.requisitions, l.prId)?.code).filter(Boolean).join(', ')], ['Expected delivery', fmtDate(po.expectedDate)], ['Payment terms', po.paymentTerms], ['Delivery address', po.deliveryAddress], ['Notes', po.notes]]} /></Card>
      <Card title="Items — ordered vs received" flush><div className="table-scroll"><table>
        <thead><tr><th>Product</th><th className="num">Ordered</th><th className="num">Received</th><th className="num">Pending</th><th className="num">Rate</th><th className="num">GST %</th><th className="num">Amount</th></tr></thead>
        <tbody>{po.items.map((l) => { const got = acceptedFor(db, l.id); return <tr key={l.id}><td><RLink to={`/products/${l.productId}`}>{pname(db, l.productId)}</RLink></td><td className="num">{l.qty} {l.unit}</td><td className="num">{got}</td><td className="num">{Math.max(0, round(l.qty - got))}</td><td className="num">{inr(l.rate)}</td><td className="num">{l.gstRate}</td><td className="num">{inr(lineAmounts(l).taxable)}</td></tr> })}</tbody>
      </table></div></Card>
      <div className="split">
        <Card title="Receipts & bills" flush>{grns.length + bills.length ? <table><tbody>
          {grns.map((g) => <tr key={g.id}><td><RLink to={`/grn/${g.id}`}>{g.code}</RLink></td><td>Goods receipt · {fmtDate(g.date)}</td></tr>)}
          {bills.map((b) => <tr key={b.id}><td><RLink to={`/bills/${b.id}`}>{b.code}</RLink></td><td>Purchase bill · {inr(billInfo(db, b).total)}</td></tr>)}
        </tbody></table> : <Empty text="Nothing received yet." />}</Card>
        <Card title="Summary"><Totals doc={{ items: po.items, otherCharges: po.freight }} otherLabel="Freight" /></Card>
      </div>
      {receive && <GrnModal poId={po.id} onClose={() => setReceive(false)} />}
    </>
  )
}

/* ---------- goods receipt ---------- */
export function GrnModal({ poId: start, stay, onClose }: { poId?: string; stay?: boolean; onClose: () => void }) {
  const { db, run } = useApp()
  const nav = useNavigate()
  const [poId, setPoId] = useState(start || '')
  const [date, setDate] = useState(today())
  const [location, setLocation] = useState('Main Store')
  const [remarks, setRemarks] = useState('')
  const [qty, setQty] = useState<Record<string, { received: string; rejected: string }>>({})
  const po = A.byId(db.purchaseOrders, poId)
  const open = db.purchaseOrders.filter((p) => ['Issued', 'Partially Received'].includes(poStatus(db, p)))
  const pending = (l: Line) => Math.max(0, round(l.qty - acceptedFor(db, l.id)))
  const val = (l: Line) => qty[l.id] || { received: String(pending(l)), rejected: '0' }
  const save = () => {
    const r = run((d) => A.createGRN(d, { poId, date, location, remarks, items: (po?.items || []).map((l) => ({ poItemId: l.id, received: Number(val(l).received) || 0, rejected: Number(val(l).rejected) || 0 })) }), 'Goods receipt recorded; stock updated')
    if (r) { onClose(); if (!stay) nav(`/grn/${r.value}`) }
  }
  return (
    <Modal title="Receive material" size="wide" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Record receipt</Button></>}>
      <div className="form-grid">
        <div className="field span"><label>Purchase order <b>*</b></label><SearchSelect value={poId} onChange={(v) => { setPoId(v); setQty({}) }} options={open.map((p) => ({ value: p.id, label: `${p.code} — ${sname(db, p.supplierId)}`, sub: p.items.map((l) => pname(db, l.productId)).join(', ') }))} /></div>
        <div className="field"><label>Receipt date <b>*</b></label><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <div className="field"><label>Store location <b>*</b></label><select value={location} onChange={(e) => setLocation(e.target.value)}>{LOCATIONS.map((l) => <option key={l}>{l}</option>)}</select></div>
        <div className="field span"><label>Remarks</label><input value={remarks} onChange={(e) => setRemarks(e.target.value)} /></div>
      </div>
      {po && <div className="table-scroll"><table>
        <thead><tr><th>Product</th><th className="num">Ordered</th><th className="num">Pending</th><th>Received</th><th>Rejected</th><th className="num">Accepted</th></tr></thead>
        <tbody>{po.items.map((l) => { const v = val(l); return <tr key={l.id}><td>{pname(db, l.productId)}</td><td className="num">{l.qty}</td><td className="num">{pending(l)}</td>
          {(['received', 'rejected'] as const).map((k) => <td key={k}><input className="num qty" type="number" min={0} step="any" aria-label={k} value={v[k]} onChange={(e) => setQty({ ...qty, [l.id]: { ...v, [k]: e.target.value } })} /></td>)}
          <td className="num">{round((Number(v.received) || 0) - (Number(v.rejected) || 0))}</td></tr> })}</tbody>
      </table></div>}
    </Modal>
  )
}

export function Grns() {
  const { db } = useApp()
  const [params] = useSearchParams()
  const [open, setOpen] = useState(!!params.get('new'))
  return (
    <>
      <PageHeader title="Goods Receipt" subtitle="Material received from suppliers" actions={<Button variant="primary" icon={<Plus size={15} />} onClick={() => setOpen(true)}>Receive material</Button>} />
      <DataTable name="goods-receipts" rows={db.grns} link={(g) => `/grn/${g.id}`} date={(g) => g.date}
        columns={[
          { label: 'GRN', get: (g) => g.code }, { label: 'Date', get: (g) => g.date, type: 'date' }, { label: 'Supplier', get: (g) => sname(db, g.supplierId) }, { label: 'PO', get: (g) => A.byId(db.purchaseOrders, g.poId)?.code || '' },
          { label: 'Location', get: (g) => g.location }, { label: 'Accepted qty', get: (g) => g.items.reduce((a, i) => a + i.accepted, 0), type: 'number' }, { label: 'Rejected qty', get: (g) => g.items.reduce((a, i) => a + i.rejected, 0), type: 'number' },
          { label: 'Bill', get: (g) => db.bills.some((b) => b.grnId === g.id) ? 'Received' : 'Pending', type: 'status' },
        ]}
        filters={[{ key: 'supplier', label: 'Supplier', get: (g) => sname(db, g.supplierId) }]} />
      {open && <GrnModal onClose={() => setOpen(false)} />}
    </>
  )
}

export function GrnDetail() {
  const { db, can, run, confirm } = useApp()
  const nav = useNavigate()
  const { id } = useParams()
  const [bill, setBill] = useState(false)
  const g = A.byId(db.grns, id)
  if (!g) return <NotFound />
  const po = A.byId(db.purchaseOrders, g.poId)!
  const existing = db.bills.find((b) => b.grnId === g.id && !b.cancelled)
  return (
    <>
      <PageHeader title={g.code} subtitle={<><RLink to={`/suppliers/${g.supplierId}`}>{sname(db, g.supplierId)}</RLink> · <RLink to={`/purchase-orders/${po.id}`}>{po.code}</RLink></>} actions={<>
        <DocButton kind="grn" id={g.id} />
        {!existing && <Button variant="ghost" icon={<Ban size={14} />} onClick={() => confirm({ title: `Reverse ${g.code}?`, message: 'The received quantity is removed from stock and becomes pending on the purchase order again.', label: 'Reverse receipt', danger: true, onYes: () => { if (run((d) => A.reverseGRN(d, g.id), 'Goods receipt reversed')) nav(`/purchase-orders/${po.id}`) } })}>Reverse receipt</Button>}
        {!existing && can('bills') && <Button variant="primary" icon={<Plus size={14} />} onClick={() => setBill(true)}>Record purchase bill</Button>}
      </>} />
      <Card><Info items={[['Receipt date', fmtDate(g.date)], ['Location', g.location], ['Sales order', po.salesOrderId && <RLink to={`/orders/${po.salesOrderId}`}>{A.byId(db.orders, po.salesOrderId)?.code}</RLink>], ['Purchase bill', existing && <RLink to={`/bills/${existing.id}`}>{existing.code}</RLink>], ['Remarks', g.remarks]]} /></Card>
      <Card flush><table><thead><tr><th>Product</th><th className="num">Ordered</th><th className="num">Received</th><th className="num">Accepted</th><th className="num">Rejected</th><th className="num">Pending on PO</th></tr></thead>
        <tbody>{g.items.map((i) => { const l = po.items.find((x) => x.id === i.poItemId)!; return <tr key={i.poItemId}><td><RLink to={`/products/${i.productId}`}>{pname(db, i.productId)}</RLink></td><td className="num">{l.qty}</td><td className="num">{i.received}</td><td className="num">{i.accepted}</td><td className="num">{i.rejected}</td><td className="num">{Math.max(0, round(l.qty - acceptedFor(db, l.id)))}</td></tr> })}</tbody></table></Card>
      {bill && <BillModal grnId={g.id} onClose={() => setBill(false)} />}
    </>
  )
}

/* ---------- purchase bills ---------- */
function BillModal({ grnId, onClose }: { grnId?: string; onClose: () => void }) {
  const { db, run } = useApp()
  const nav = useNavigate()
  const unbilled = db.grns.filter((g) => !db.bills.some((b) => b.grnId === g.id && !b.cancelled))
  const suggest = (id: string, date = today()) => {
    if (!id) return { taxable: '', tax: '', dueDate: addDays(date, 30) }
    const x = A.billFromGRN(db, id)
    return { taxable: x.taxable, tax: x.tax, dueDate: addDays(date, TERM_DAYS[x.po.paymentTerms] ?? 30) }
  }
  return <FormModal title="Record purchase bill" onClose={onClose} initial={{ grnId: grnId || '', supplierInvoiceNo: '', date: today(), ...suggest(grnId || '') }}
    intro={(v) => v.grnId && <div className="note">Bill total <b>{inr((Number(v.taxable) || 0) + (Number(v.tax) || 0))}</b> · suggested from accepted quantity at PO rates</div>}
    fields={[
      { key: 'grnId', label: 'Goods receipt', type: 'search', required: true, span: true, options: unbilled.map((g) => ({ value: g.id, label: `${g.code} — ${sname(db, g.supplierId)}`, sub: A.byId(db.purchaseOrders, g.poId)?.code })), fill: (id, v) => suggest(id, v.date) },
      { key: 'supplierInvoiceNo', label: 'Supplier invoice number', required: true },
      { key: 'date', label: 'Invoice date', type: 'date', required: true },
      { key: 'dueDate', label: 'Due date', type: 'date', required: true },
      { key: 'taxable', label: 'Taxable amount (₹)', type: 'number', required: true },
      { key: 'tax', label: 'Tax (₹)', type: 'number', required: true },
    ]}
    onSubmit={(v) => { const r = run((d) => A.saveBill(d, v as never), 'Purchase bill recorded'); if (r) nav(`/bills/${r.value}`); return !!r }} />
}

export function Bills() {
  const { db } = useApp()
  const [params] = useSearchParams()
  const [open, setOpen] = useState(!!params.get('new'))
  return (
    <>
      <PageHeader title="Purchase Bills" subtitle="Supplier invoices and what is still to be paid" actions={<Button variant="primary" icon={<Plus size={15} />} onClick={() => setOpen(true)}>Record bill</Button>} />
      <DataTable name="purchase-bills" rows={db.bills} link={(b) => `/bills/${b.id}`} date={(b) => b.date}
        columns={[
          { label: 'Bill', get: (b) => b.code }, { label: 'Supplier invoice', hide: true, get: (b) => b.supplierInvoiceNo }, { label: 'Supplier', get: (b) => sname(db, b.supplierId) }, { label: 'PO', hide: true, get: (b) => A.byId(db.purchaseOrders, b.poId)?.code || '' },
          { label: 'Date', hide: true, get: (b) => b.date, type: 'date' }, { label: 'Due', get: (b) => b.dueDate, type: 'date' }, { label: 'Total', get: (b) => billInfo(db, b).total, type: 'money', total: true },
          { label: 'Paid', hide: true, get: (b) => billInfo(db, b).paid, type: 'money', total: true }, { label: 'Outstanding', get: (b) => billInfo(db, b).outstanding, type: 'money', total: true }, { label: 'Status', get: (b) => billInfo(db, b).status, type: 'status' },
        ]}
        filters={[{ key: 'status', label: 'Status', get: (b) => billInfo(db, b).status }, { key: 'supplier', label: 'Supplier', get: (b) => sname(db, b.supplierId) }]} />
      {open && <BillModal onClose={() => setOpen(false)} />}
    </>
  )
}

export function BillDetail() {
  const { db, can, run, confirm } = useApp()
  const { id } = useParams()
  const [pay, setPay] = useState(false)
  const b = A.byId(db.bills, id)
  if (!b) return <NotFound />
  const x = billInfo(db, b)
  const pays = db.supplierPayments.filter((p) => p.billId === b.id)
  return (
    <>
      <PageHeader title={b.code} status={x.status} subtitle={<><RLink to={`/suppliers/${b.supplierId}`}>{sname(db, b.supplierId)}</RLink> · {b.supplierInvoiceNo}</>} actions={<>
        <DocButton kind="bill" id={b.id} />
        {x.outstanding > 0 && can('supplier-payments') && <Button variant="primary" icon={<IndianRupee size={14} />} onClick={() => setPay(true)}>Record payment</Button>}
        {!b.cancelled && !pays.length && <Button variant="ghost" icon={<Ban size={14} />} onClick={() => confirm({ title: `Cancel ${b.code}?`, message: 'The bill stays on record as cancelled.', label: 'Cancel bill', danger: true, onYes: () => run((d) => { A.byId(d.bills, b.id)!.cancelled = true; A.log(d, `Purchase bill ${b.code} cancelled`, `/bills/${b.id}`) }, 'Bill cancelled') })}>Cancel bill</Button>}
      </>} />
      <div className="stats"><div><span>Bill total</span><b>{inr(x.total)}</b><small>Tax {inr(b.tax)}</small></div><div><span>Paid</span><b className="good">{inr(x.paid)}</b></div><div><span>Outstanding</span><b className={x.outstanding ? 'bad' : ''}>{inr(x.outstanding)}</b></div><div><span>Due date</span><b>{fmtDate(b.dueDate)}</b><small>{x.overdueDays ? `${x.overdueDays} days overdue` : ''}</small></div></div>
      <Card><Info items={[['Invoice date', fmtDate(b.date)], ['Purchase order', <RLink to={`/purchase-orders/${b.poId}`}>{A.byId(db.purchaseOrders, b.poId)?.code}</RLink>], ['Goods receipt', <RLink to={`/grn/${b.grnId}`}>{A.byId(db.grns, b.grnId)?.code}</RLink>], ['Taxable', inr(b.taxable)]]} /></Card>
      <Card title="Payments made" flush>{pays.length ? <table><tbody>{pays.map((p) => <tr key={p.id}><td>{p.code}<small>{fmtDate(p.date)} · {p.mode} {p.reference}</small></td><td className="num">{inr(p.amount)}</td></tr>)}</tbody></table> : <Empty text="No payment made yet." />}</Card>
      {pay && <PayModal billId={b.id} onClose={() => setPay(false)} />}
    </>
  )
}

export function SupplierPayments() {
  const { db, run, confirm } = useApp()
  const [params] = useSearchParams()
  const [open, setOpen] = useState(!!params.get('new'))
  return (
    <>
      <PageHeader title="Supplier Payments" actions={<Button variant="primary" icon={<Plus size={15} />} onClick={() => setOpen(true)}>Record payment</Button>} />
      <DataTable name="supplier-payments" rows={db.supplierPayments} link={(p) => `/bills/${p.billId}`} date={(p) => p.date}
        columns={[
          { label: 'Payment', get: (p) => p.code }, { label: 'Date', get: (p) => p.date, type: 'date' }, { label: 'Supplier', get: (p) => sname(db, p.supplierId) }, { label: 'Bill', get: (p) => A.byId(db.bills, p.billId)?.code || '' },
          { label: 'Mode', get: (p) => p.mode }, { label: 'Reference', get: (p) => p.reference }, { label: 'Amount', get: (p) => p.amount, type: 'money', total: true },
        ]}
        filters={[{ key: 'mode', label: 'Mode', get: (p) => p.mode }, { key: 'supplier', label: 'Supplier', get: (p) => sname(db, p.supplierId) }]}
        actions={(p) => <Button small variant="ghost" onClick={() => confirm({ title: `Reverse ${p.code}?`, message: `${inr(p.amount)} will be added back to the bill outstanding. Use this only for a wrong entry.`, label: 'Reverse', danger: true, onYes: () => run((d) => A.reverseSupplierPayment(d, p.id), 'Payment reversed') })}>Reverse</Button>} />
      {open && <PayModal onClose={() => setOpen(false)} />}
    </>
  )
}

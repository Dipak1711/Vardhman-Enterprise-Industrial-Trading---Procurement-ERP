/** Inventory, job work, material tracking, dispatch and delivery challans. */
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Ban, CheckCircle2, Pencil, Plus, Trash2, Truck } from 'lucide-react'
import type { DB, JobWork, StockEntry } from '../data/types'
import * as A from '../domain/actions'
import { addDays, fmtDate, movements, orderProgress, orderStatus, stockAt, stockSummary, today } from '../domain/calc'
import { useApp } from '../app/store'
import { Button, Card, Empty, Info, Modal, PageHeader, RLink, SearchSelect, Tabs } from '../ui/ui'
import { DataTable } from '../ui/table'
import { FormModal, type Field, type Values } from '../ui/form'
import { DocButton } from '../ui/documents'
import { productOptions } from '../ui/lines'
import { cname, JOB_STATUSES, LOCATIONS, orderOptions, pname, PROCESS_TYPES, sname, supplierOptions, useRemove } from './common'
import { NotFound } from './masters'

/* ---------- inventory ---------- */
function StockEntryModal({ type, onClose }: { type: StockEntry['type']; onClose: () => void }) {
  const { db, run } = useApp()
  const fields: Field[] = [
    { key: 'productId', label: 'Product', type: 'search', required: true, span: true, options: productOptions(db) },
    { key: 'qty', label: 'Quantity', type: 'number', required: true },
    { key: 'date', label: 'Date', type: 'date', required: true },
    { key: 'location', label: type === 'Transfer' ? 'From location' : 'Location', type: 'select', options: LOCATIONS, required: true },
    { key: 'toLocation', label: 'To location', type: 'select', options: LOCATIONS, required: true, show: () => type === 'Transfer' },
    { key: 'salesOrderId', label: 'For sales order (optional)', type: 'search', options: orderOptions(db), show: () => type === 'Material Issue' },
    { key: 'remarks', label: 'Remarks', type: 'textarea', required: type !== 'Transfer' },
  ]
  const title = { 'Material Issue': 'Issue material', Transfer: 'Transfer stock', 'Adjustment In': 'Add stock (adjustment)', Opening: 'Opening stock' }[type]
  return <FormModal title={title} fields={fields} onClose={onClose} initial={{ productId: '', qty: '', date: today(), location: 'Main Store', toLocation: '', salesOrderId: '', remarks: '' }}
    intro={(v) => v.productId && <div className="note">In stock at {v.location}: <b>{stockAt(db, v.productId, v.location)}</b></div>}
    onSubmit={(v) => !!run((d) => {
      if (!(v.qty > 0)) throw new Error('Quantity must be greater than zero.')
      if (type === 'Transfer' && v.location === v.toLocation) throw new Error('Choose two different locations.')
      if (type === 'Material Issue' || type === 'Transfer') {
        const have = stockAt(d, v.productId, v.location)
        if (v.qty > have) throw new Error(`Only ${have} in stock at ${v.location}.`)
      }
      d.stockEntries.unshift({ ...(v as StockEntry), id: A.uid(), type })
      A.log(d, `${title}: ${v.qty} × ${pname(d, v.productId)}`, '/movements')
    }, 'Stock updated')} />
}

export function Inventory() {
  const { db } = useApp()
  const [entry, setEntry] = useState<StockEntry['type'] | null>(null)
  const rows = stockSummary(db).filter((s) => s.onHand || s.demand || s.product.reorderLevel).map((s) => ({ ...s, id: s.product.id }))
  const alerts = (s: (typeof rows)[number]) => s.demand > s.onHand ? 'Short for orders' : s.low ? 'Low stock' : 'OK'
  return (
    <>
      <PageHeader title="Inventory" subtitle="Stock on hand, reserved for orders and available" actions={<>
        <Button onClick={() => setEntry('Adjustment In')} icon={<Plus size={14} />}>Add stock</Button>
        <Button onClick={() => setEntry('Transfer')}>Transfer</Button>
        <Button variant="primary" onClick={() => setEntry('Material Issue')}>Issue material</Button>
      </>} />
      <DataTable name="inventory" rows={rows} link={(s) => `/products/${s.id}`}
        columns={[
          { label: 'Product', get: (s) => s.product.name }, { label: 'Unit', hide: true, get: (s) => s.product.unit }, { label: 'On hand', get: (s) => s.onHand, type: 'number' },
          ...LOCATIONS.map((l) => ({ label: l, get: (s: (typeof rows)[number]) => s.byLocation[l] || 0, type: 'number' as const, hide: true })),
          { label: 'Open order demand', hide: true, get: (s) => s.demand, type: 'number' }, { label: 'Reserved', get: (s) => s.reserved, type: 'number' }, { label: 'Available', get: (s) => s.available, type: 'number' },
          { label: 'Reorder level', hide: true, get: (s) => s.product.reorderLevel, type: 'number' }, { label: 'Alert', get: alerts, type: 'status' },
        ]}
        filters={[{ key: 'alert', label: 'Alert', get: alerts }]} />
      {entry && <StockEntryModal type={entry} onClose={() => setEntry(null)} />}
    </>
  )
}

export function Movements() {
  const { db } = useApp()
  return (
    <>
      <PageHeader title="Stock Movements" subtitle="Receipts, issues, transfers, job work and dispatches" />
      <DataTable name="stock-movements" rows={movements(db)} date={(m) => m.date} link={(m) => m.link}
        columns={[{ label: 'Date', get: (m) => m.date, type: 'date' }, { label: 'Product', get: (m) => pname(db, m.productId) }, { label: 'Movement', get: (m) => m.type }, { label: 'Location', get: (m) => m.location }, { label: 'Quantity', get: (m) => m.qty, type: 'number' }, { label: 'Reference', get: (m) => m.ref }]}
        filters={[{ key: 'type', label: 'Movement', get: (m) => m.type }, { key: 'location', label: 'Location', get: (m) => m.location }]} />
    </>
  )
}

/* ---------- job work ---------- */
export const blankJob = (salesOrderId = ''): Values => ({ salesOrderId, productId: '', qty: '', vendorId: '', process: 'Machining', location: 'Main Store', sentDate: today(), expectedDate: addDays(today(), 7), processCost: 0, transportCost: 0, returnedQty: 0, returnDate: '', status: 'Pending', remarks: '' })

/** A new job opens with a running order and one of its products already chosen, preferring material that is in stock. */
function filledJob(db: DB, job: Values): Values {
  if (job.id || job.productId) return job
  const running = db.orders.filter((o) => o.approved && !o.cancelled && !['Delivered', 'Completed'].includes(orderStatus(db, o))).sort((a, b) => b.date.localeCompare(a.date))
  const inStock = (i: { productId: string }) => stockAt(db, i.productId, job.location) > 0
  const order = A.byId(db.orders, job.salesOrderId) || running.find((o) => o.items.some(inStock)) || running[0]
  const item = order?.items.find(inStock) || order?.items[0]
  if (!item) return job
  const have = stockAt(db, item.productId, job.location)
  return { ...job, salesOrderId: order.id, productId: item.productId, qty: have > 0 ? Math.min(item.qty, have) : item.qty }
}

export function JobWorkModal({ initial: edit, machining, onClose }: { initial: Values; machining?: boolean; onClose: () => void }) {
  const { db, run } = useApp()
  const fields: Field[] = [
    { key: 'salesOrderId', label: 'Sales order', type: 'search', required: true, options: orderOptions(db), section: 'Job', fill: (x) => { const first = A.byId(db.orders, x)?.items[0]; return { productId: first?.productId || '', qty: first?.qty || '' } } },
    { key: 'productId', label: 'Product', type: 'select', required: true, section: 'Job', placeholder: (v) => v.salesOrderId ? 'Select product…' : 'Choose the sales order first', options: (v) => (A.byId(db.orders, v.salesOrderId)?.items || []).map((i) => ({ value: i.productId, label: pname(db, i.productId) })),
      fill: (x, v) => ({ qty: A.byId(db.orders, v.salesOrderId)?.items.find((i) => i.productId === x)?.qty || '' }) },
    { key: 'qty', label: 'Quantity', type: 'number', required: true, section: 'Job' },
    { key: 'process', label: 'Process type', type: 'select', options: machining ? ['Machining', 'Fabrication'] : PROCESS_TYPES, required: true, section: 'Job' },
    { key: 'vendorId', label: 'Vendor', type: 'search', required: true, options: supplierOptions(db), section: 'Job' },
    { key: 'location', label: 'Material taken from', type: 'select', options: LOCATIONS, required: true, section: 'Job' },
    { key: 'sentDate', label: 'Material sent date', type: 'date', required: true, section: 'Schedule & cost' },
    { key: 'expectedDate', label: 'Expected return date', type: 'date', required: true, section: 'Schedule & cost' },
    { key: 'processCost', label: 'Processing cost (₹)', type: 'number', section: 'Schedule & cost' },
    { key: 'transportCost', label: 'Transport cost (₹)', type: 'number', section: 'Schedule & cost' },
    { key: 'status', label: 'Status', type: 'select', options: JOB_STATUSES, required: true, section: 'Progress', fill: (x, v) => x === 'Material Received' && !v.returnedQty ? { returnedQty: v.qty, returnDate: today() } : {} },
    { key: 'returnedQty', label: 'Actual return quantity', type: 'number', section: 'Progress', show: (v) => ['Partially Completed', 'Completed', 'Material Received'].includes(v.status) },
    { key: 'returnDate', label: 'Return date', type: 'date', section: 'Progress', show: (v) => ['Partially Completed', 'Completed', 'Material Received'].includes(v.status) },
    { key: 'remarks', label: 'Remarks', type: 'textarea', section: 'Progress' },
  ]
  return <FormModal wide title={edit.id ? `Update ${edit.code}` : 'New job work'} fields={fields} initial={filledJob(db, edit)} onClose={onClose}
    intro={(v) => v.productId && <div className="note">In stock at {v.location}: <b>{stockAt(db, v.productId, v.location)}</b>{v.status === 'Pending' && ' · stock moves once the status is "Material Sent"'}</div>}
    onSubmit={(v) => !!run((d) => A.saveJobWork(d, { ...v, id: v.id || A.uid(), code: v.code || '', qty: Number(v.qty), processCost: Number(v.processCost) || 0, transportCost: Number(v.transportCost) || 0, returnedQty: Number(v.returnedQty) || 0 } as JobWork), 'Job work saved')} />
}

export function JobWorkPage({ machining }: { machining?: boolean }) {
  const { db } = useApp()
  const remove = useRemove()
  const [params] = useSearchParams()
  const blank = (): Values => blankJob(params.get('so') || '')
  const [edit, setEdit] = useState<Values | null>(params.get('new') ? blank() : null)
  const rows = machining ? db.jobWorks.filter((j) => ['Machining', 'Fabrication'].includes(j.process)) : db.jobWorks
  const so = (j: JobWork) => A.byId(db.orders, j.salesOrderId)?.code || ''
  const late = (j: JobWork) => j.status !== 'Material Received' && j.expectedDate < today() ? 'Overdue' : j.status === 'Material Received' ? 'Closed' : 'Open'
  return (
    <>
      <PageHeader title={machining ? 'Machining / Fabrication' : 'Job Work / Processing'} subtitle="Material sent to outside vendors, its cost and its return" actions={<Button variant="primary" icon={<Plus size={15} />} onClick={() => setEdit(blank())}>New job work</Button>} />
      <DataTable name={machining ? 'machining' : 'job-work'} rows={rows} date={(j) => j.sentDate}
        columns={[
          { label: 'Job work', get: (j) => j.code }, { label: 'Sales order', get: so, render: (j) => <RLink to={`/orders/${j.salesOrderId}`}>{so(j)}</RLink> }, { label: 'Product', get: (j) => pname(db, j.productId) }, { label: 'Process', get: (j) => j.process },
          { label: 'Vendor', get: (j) => sname(db, j.vendorId) }, { label: 'Qty', get: (j) => j.qty, type: 'number' }, { label: 'Returned', hide: true, get: (j) => j.returnedQty, type: 'number' },
          { label: 'Sent', hide: true, get: (j) => j.sentDate, type: 'date' }, { label: 'Expected', get: (j) => j.expectedDate, type: 'date' },
          { label: 'Cost', get: (j) => j.processCost + j.transportCost, type: 'money', total: true }, { label: 'Status', get: (j) => j.status, type: 'status' },
        ]}
        filters={[{ key: 'status', label: 'Status', get: (j) => j.status, options: JOB_STATUSES }, { key: 'process', label: 'Process', get: (j) => j.process }, { key: 'progress', label: 'Progress', get: late }]}
        actions={(j) => <>
          <button className="icon-btn" title="Update" aria-label="Update" onClick={() => setEdit({ ...j })}><Pencil size={15} /></button>
          {j.status === 'Pending' && <button className="icon-btn" title="Delete" aria-label="Delete" onClick={() => remove('jobWorks', j.id, 'job work')}><Trash2 size={15} /></button>}
        </>} />
      {edit && <JobWorkModal initial={edit} machining={machining} onClose={() => setEdit(null)} />}
    </>
  )
}

/* ---------- material tracking ---------- */
export function Tracking() {
  const { db } = useApp()
  const rows = db.orders.filter((o) => o.approved && !o.cancelled).flatMap((o) => orderProgress(db, o).map((p) => ({
    ...p, id: o.id + p.item.id, order: o, atJob: db.jobWorks.filter((j) => j.salesOrderId === o.id && j.productId === p.item.productId && j.status !== 'Pending').reduce((a, j) => a + j.qty - j.returnedQty, 0),
  })))
  const stage = (r: (typeof rows)[number]) => r.delivered >= r.ordered ? 'Delivered' : r.dispatched >= r.ordered ? 'In transit' : r.dispatched > 0 ? 'Partially dispatched' : r.atJob > 0 ? 'At job-work vendor' : r.received >= r.ordered ? 'Ready in store' : r.received > 0 ? 'Partially received' : r.onPO > 0 ? 'Awaiting supplier' : 'To be ordered'
  return (
    <>
      <PageHeader title="Material Tracking" subtitle="Where every ordered item is right now" />
      <DataTable name="material-tracking" rows={rows} link={(r) => `/orders/${r.order.id}`}
        columns={[
          { label: 'Sales order', get: (r) => r.order.code }, { label: 'Customer', get: (r) => cname(db, r.order.customerId) }, { label: 'Product', get: (r) => pname(db, r.item.productId) },
          { label: 'Ordered', get: (r) => r.ordered, type: 'number' }, { label: 'On PO', get: (r) => r.onPO, type: 'number' }, { label: 'Received', get: (r) => r.received, type: 'number' },
          { label: 'At vendor', get: (r) => r.atJob, type: 'number' }, { label: 'Dispatched', get: (r) => r.dispatched, type: 'number' }, { label: 'Delivered', get: (r) => r.delivered, type: 'number' },
          { label: 'Where it is', get: stage, type: 'status' },
        ]}
        filters={[{ key: 'stage', label: 'Stage', get: stage }, { key: 'customer', label: 'Customer', get: (r) => cname(db, r.order.customerId) }]} />
    </>
  )
}

/* ---------- dispatch ---------- */
export function DispatchModal({ orderId, stay, onClose }: { orderId?: string; stay?: boolean; onClose: () => void }) {
  const { db, run } = useApp()
  const nav = useNavigate()
  const open = db.orders.filter((o) => o.approved && !o.cancelled && orderProgress(db, o).some((p) => p.pending > 0))
  const address = (id: string) => A.byId(db.orders, id)?.shippingAddress || ''
  const [f, setF] = useState({ salesOrderId: orderId || '', date: today(), location: 'Main Store', transporter: 'Test Transport', vehicle: '', lrNo: '', address: address(orderId || ''), expectedDate: addDays(today(), 3) })
  const [qty, setQty] = useState<Record<string, string>>({})
  const so = A.byId(db.orders, f.salesOrderId)
  const lines = so ? orderProgress(db, so).filter((p) => p.pending > 0) : []
  const value = (p: (typeof lines)[number]) => qty[p.item.id] ?? String(Math.max(0, Math.min(p.pending, stockAt(db, p.item.productId, f.location))))
  const save = () => {
    const r = run((d) => A.createDispatch(d, { ...f, items: lines.map((p) => ({ soItemId: p.item.id, qty: Number(value(p)) || 0 })) }), 'Delivery challan created; stock updated')
    if (r) { onClose(); if (!stay) nav(`/challans/${r.value}`) }
  }
  const input = (k: 'date' | 'expectedDate' | 'transporter' | 'vehicle' | 'lrNo', label: string, type = 'text', req = false) => (
    <div className="field"><label>{label}{req && <b> *</b>}</label><input type={type} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></div>
  )
  return (
    <Modal title="Create delivery challan" size="wide" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Create challan</Button></>}>
      <div className="form-grid">
        <div className="field span"><label>Sales order <b>*</b></label><SearchSelect value={f.salesOrderId} options={open.map((o) => ({ value: o.id, label: `${o.code} — ${cname(db, o.customerId)}`, sub: orderStatus(db, o) }))} onChange={(v) => { setF({ ...f, salesOrderId: v, address: address(v) }); setQty({}) }} /></div>
        {input('date', 'Dispatch date', 'date', true)}
        <div className="field"><label>From location</label><select value={f.location} onChange={(e) => { setF({ ...f, location: e.target.value }); setQty({}) }}>{LOCATIONS.map((l) => <option key={l}>{l}</option>)}</select></div>
        {input('transporter', 'Transporter', 'text', true)}{input('vehicle', 'Vehicle number')}{input('lrNo', 'LR number')}{input('expectedDate', 'Expected delivery', 'date')}
        <div className="field span"><label>Delivery address</label><textarea rows={2} value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></div>
      </div>
      {so && <div className="table-scroll"><table>
        <thead><tr><th>Product</th><th className="num">Ordered</th><th className="num">Already sent</th><th className="num">Pending</th><th className="num">In stock</th><th>Dispatch now</th></tr></thead>
        <tbody>{lines.map((p) => <tr key={p.item.id}><td>{pname(db, p.item.productId)}</td><td className="num">{p.ordered}</td><td className="num">{p.dispatched}</td><td className="num">{p.pending}</td><td className="num">{stockAt(db, p.item.productId, f.location)}</td>
          <td><input className="num qty" type="number" min={0} step="any" aria-label="Dispatch quantity" value={value(p)} onChange={(e) => setQty({ ...qty, [p.item.id]: e.target.value })} /></td></tr>)}</tbody>
      </table></div>}
    </Modal>
  )
}

export function DispatchBoard() {
  const { db } = useApp()
  const [params] = useSearchParams()
  const [open, setOpen] = useState<string | null>(params.get('so') || (params.get('new') ? '' : null))
  const rows = db.orders.filter((o) => o.approved && !o.cancelled).flatMap((o) => orderProgress(db, o).filter((p) => p.pending > 0).map((p) => ({ ...p, id: o.id + p.item.id, order: o, stock: stockAt(db, p.item.productId) })))
  const ready = (r: (typeof rows)[number]) => r.stock >= r.pending ? 'Ready' : r.stock > 0 ? 'Partially available' : 'Awaiting material'
  return (
    <>
      <PageHeader title="Dispatch" subtitle="Order lines still to be sent to customers" actions={<Button variant="primary" icon={<Truck size={15} />} onClick={() => setOpen('')}>New delivery challan</Button>} />
      <DataTable name="pending-dispatch" rows={rows} link={(r) => `/orders/${r.order.id}`} empty="Nothing is waiting to be dispatched."
        columns={[
          { label: 'Sales order', get: (r) => r.order.code }, { label: 'Customer', get: (r) => cname(db, r.order.customerId) }, { label: 'Product', get: (r) => pname(db, r.item.productId) },
          { label: 'Pending', get: (r) => r.pending, type: 'number' }, { label: 'In stock', get: (r) => r.stock, type: 'number' }, { label: 'Delivery by', get: (r) => r.order.deliveryDate, type: 'date' },
          { label: 'Readiness', get: ready, type: 'status' },
        ]}
        filters={[{ key: 'readiness', label: 'Readiness', get: ready }]}
        actions={(r) => r.stock > 0 ? <Button small onClick={() => setOpen(r.order.id)}>Dispatch</Button> : null} />
      {open !== null && <DispatchModal orderId={open} onClose={() => setOpen(null)} />}
    </>
  )
}

export function Challans() {
  const { db } = useApp()
  const state = (d: (typeof db.dispatches)[number]) => ['Delivered', 'Cancelled'].includes(d.status) ? 'Closed' : 'Pending delivery'
  return (
    <>
      <PageHeader title="Delivery Challans" subtitle="Dispatch history and delivery status" actions={<Link className="btn primary" to="/dispatch?new=1"><Plus size={15} />New challan</Link>} />
      <DataTable name="delivery-challans" rows={db.dispatches} link={(d) => `/challans/${d.id}`} date={(d) => d.date}
        columns={[
          { label: 'Challan', get: (d) => d.code }, { label: 'Date', get: (d) => d.date, type: 'date' }, { label: 'Customer', get: (d) => cname(db, d.customerId) }, { label: 'Sales order', get: (d) => A.byId(db.orders, d.salesOrderId)?.code || '' },
          { label: 'Transporter', hide: true, get: (d) => d.transporter }, { label: 'LR no.', hide: true, get: (d) => d.lrNo }, { label: 'Expected', hide: true, get: (d) => d.expectedDate, type: 'date' }, { label: 'Delivered on', get: (d) => d.actualDate, type: 'date' },
          { label: 'Status', get: (d) => d.status, type: 'status' },
        ]}
        filters={[{ key: 'status', label: 'Status', get: (d) => d.status }, { key: 'delivery', label: 'Delivery', get: state }]} />
    </>
  )
}

export function ChallanDetail() {
  const { db, run, confirm } = useApp()
  const { id } = useParams()
  const [deliver, setDeliver] = useState(false)
  const d = A.byId(db.dispatches, id)
  if (!d) return <NotFound />
  const so = A.byId(db.orders, d.salesOrderId)!
  const progress = orderProgress(db, so)
  const set = (status: string) => run((x) => A.setDispatchStatus(x, d.id, status), `Marked as ${status}`)
  const open = !['Delivered', 'Cancelled'].includes(d.status)
  return (
    <>
      <PageHeader title={d.code} status={d.status} subtitle={<><RLink to={`/customers/${d.customerId}`}>{cname(db, d.customerId)}</RLink> · <RLink to={`/orders/${so.id}`}>{so.code}</RLink></>} actions={<>
        <DocButton kind="challan" id={d.id} />
        {open && d.status !== 'In Transit' && <Button onClick={() => set('In Transit')}>Mark in transit</Button>}
        {open && <Button variant="primary" icon={<CheckCircle2 size={14} />} onClick={() => setDeliver(true)}>Mark delivered</Button>}
        {open && <Button variant="ghost" icon={<Ban size={14} />} onClick={() => confirm({ title: `Cancel ${d.code}?`, message: 'The material returns to stock and the challan is kept as cancelled.', label: 'Cancel challan', danger: true, onYes: () => set('Cancelled') })}>Cancel challan</Button>}
      </>} />
      <Card><Info items={[['Dispatch date', fmtDate(d.date)], ['From', d.location], ['Transporter', d.transporter], ['Vehicle', d.vehicle], ['LR number', d.lrNo], ['Expected delivery', fmtDate(d.expectedDate)], ['Actual delivery', fmtDate(d.actualDate)], ['Delivery address', d.address]]} /></Card>
      <Tabs tabs={[
        { key: 'items', label: 'This challan', content: () => <Card flush><table><thead><tr><th>Product</th><th className="num">Dispatched</th><th className="num">Order quantity</th><th className="num">Order pending</th></tr></thead>
          <tbody>{d.items.map((i) => { const p = progress.find((x) => x.item.id === i.soItemId)!; return <tr key={i.soItemId}><td><RLink to={`/products/${i.productId}`}>{pname(db, i.productId)}</RLink></td><td className="num">{i.qty}</td><td className="num">{p.ordered}</td><td className="num">{p.pending}</td></tr> })}</tbody></table></Card> },
        { key: 'history', label: 'Dispatch history of this order', content: () => <Card flush>{db.dispatches.filter((x) => x.salesOrderId === so.id).length ? <table><tbody>{db.dispatches.filter((x) => x.salesOrderId === so.id).map((x) => <tr key={x.id}><td><RLink to={`/challans/${x.id}`}>{x.code}</RLink></td><td>{fmtDate(x.date)}</td><td>{x.items.map((i) => `${i.qty} × ${pname(db, i.productId)}`).join(', ')}</td><td>{x.status}</td></tr>)}</tbody></table> : <Empty text="None" />}</Card> },
      ]} />
      {deliver && <FormModal title="Confirm delivery" onClose={() => setDeliver(false)} initial={{ date: today() }} fields={[{ key: 'date', label: 'Actual delivery date', type: 'date', required: true }]}
        onSubmit={(v) => !!run((x) => A.setDispatchStatus(x, d.id, 'Delivered', v.date), 'Delivery confirmed')} />}
    </>
  )
}

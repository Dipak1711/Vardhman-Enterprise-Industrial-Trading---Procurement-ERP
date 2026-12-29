/** Sales order workspace: procurement, receipt, processing, dispatch, invoice and payment in one place. */
import { useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Ban, Check, IndianRupee, PackageCheck, Pencil, Plus, ShoppingCart, Trash2, Truck, Wrench } from 'lucide-react'
import type { JobWork } from '../data/types'
import * as A from '../domain/actions'
import { acceptedFor, docTotals, fmtDate, inr, invoiceInfo, orderProgress, orderStatus, poStatus, poTotals, prStatus, round, stockAt, sum } from '../domain/calc'
import { useApp } from '../app/store'
import { Badge, Button, Card, Empty, Info, NextStep, PageHeader, RLink, Tabs } from '../ui/ui'
import type { Values } from '../ui/form'
import { DocButton, type DocKind } from '../ui/documents'
import { Totals } from '../ui/lines'
import { cname, ename, pname, ReceiptModal, sname, useRemove } from './common'
import { LineTable } from './sales'
import { GrnModal } from './procurement'
import { blankJob, DispatchModal, JobWorkModal } from './operations'
import { NotFound } from './masters'

function Table({ head, rows, empty }: { head: string[]; rows: { key: string; cells: ReactNode[] }[]; empty: string }) {
  if (!rows.length) return <Empty text={empty} />
  return <div className="table-scroll"><table><thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
    <tbody>{rows.map((r) => <tr key={r.key}>{r.cells.map((c, i) => <td key={i}>{c}</td>)}</tr>)}</tbody></table></div>
}

export function OrderDetail() {
  const { db, run, can, cost, confirm } = useApp()
  const { id } = useParams()
  const nav = useNavigate()
  const remove = useRemove()
  const [, setParams] = useSearchParams()
  const [receive, setReceive] = useState<string | null>(null)
  const [dispatch, setDispatch] = useState(false)
  const [job, setJob] = useState<Values | null>(null)
  const [pay, setPay] = useState<string | null>(null)
  const so = A.byId(db.orders, id)
  if (!so) return <NotFound />

  const status = orderStatus(db, so)
  const progress = orderProgress(db, so)
  const total = docTotals(so).grand
  const prs = db.requisitions.filter((r) => r.salesOrderId === so.id && !r.cancelled)
  const pos = db.purchaseOrders.filter((p) => p.salesOrderId === so.id && p.status !== 'Cancelled')
  const grns = db.grns.filter((g) => pos.some((p) => p.id === g.poId))
  const jobs = db.jobWorks.filter((j) => j.salesOrderId === so.id)
  const dcs = db.dispatches.filter((d) => d.salesOrderId === so.id && d.status !== 'Cancelled')
  const invoices = db.invoices.filter((i) => i.salesOrderId === so.id && !i.cancelled)
  const receipts = db.receipts.filter((r) => invoices.some((i) => i.id === r.invoiceId))
  const quotation = A.byId(db.quotations, so.quotationId), inquiry = A.byId(db.inquiries, so.inquiryId)
  const sales = can('quotations'), live = so.approved && !so.cancelled

  const needPR = progress.some((p) => !prs.some((r) => r.soItemId === p.item.id) && p.onPO < p.ordered)
  const openPrs = prs.filter((r) => prStatus(db, r) === 'Open')
  const drafts = pos.filter((p) => p.status === 'Draft')
  const awaiting = pos.filter((p) => ['Issued', 'Partially Received'].includes(poStatus(db, p)))
  const openJobs = jobs.filter((j) => j.status !== 'Material Received')
  const pending = progress.filter((p) => p.pending > 0)
  const inStock = pending.some((p) => stockAt(db, p.item.productId) > 0)
  const moving = dcs.filter((d) => d.status !== 'Delivered')
  const toInvoice = progress.some((p) => p.toInvoice > 0)
  const unpaid = invoices.filter((i) => invoiceInfo(db, i).outstanding > 0)
  const canInvoice = can('invoices') || sales

  const go = (tab: string) => setParams({ tab }, { replace: true })
  const raisePR = () => { if (run((d) => A.generateRequisitions(d, so.id), 'Purchase requisitions raised')) go('purchase') }
  const makePOs = () => { if (run((d) => A.generatePOs(d, openPrs.map((x) => x.id)), 'Draft purchase orders created')) go('purchase') }
  const issue = (poId: string) => run((d) => A.setPOStatus(d, poId, 'Issued'), 'Purchase order marked as issued')
  const invoice = () => { if (run((d) => A.createInvoice(d, so.id), 'Invoice created')) go('invoice') }
  const deliver = (dcId: string) => confirm({ title: 'Confirm delivery?', message: 'Marks the challan as delivered today. To record another date, open the challan.', label: 'Mark delivered', onYes: () => run((d) => A.setDispatchStatus(d, dcId, 'Delivered'), 'Delivery confirmed') })

  const step = ((): { title: string; text: string; action?: ReactNode; done?: boolean } => {
    const btn = (label: string, icon: ReactNode, onClick: () => void) => <Button variant="primary" icon={icon} onClick={onClick}>{label}</Button>
    if (so.cancelled) return { title: 'Order cancelled', text: 'No further action. The record is kept for history.', done: true }
    if (!so.approved) return { title: 'Approve the order', text: 'Purchasing can start after approval.', action: sales && btn('Approve order', <Check size={14} />, () => run((d) => A.approveOrder(d, so.id), 'Order approved')) }
    if (needPR && pending.length) return { title: 'Raise purchase requisitions', text: 'List what has to be bought for this order.', action: can('requisitions') && btn('Raise requisitions', <ShoppingCart size={14} />, raisePR) }
    if (openPrs.length) return { title: 'Create purchase orders', text: `${openPrs.length} requisition(s) not yet ordered. One PO is made per supplier.`, action: can('purchase-orders') && btn('Create purchase orders', <ShoppingCart size={14} />, makePOs) }
    if (drafts.length) return { title: 'Issue the purchase order', text: `${drafts[0].code} to ${sname(db, drafts[0].supplierId)} is still a draft.`, action: can('purchase-orders') && btn('Mark as issued', <Check size={14} />, () => issue(drafts[0].id)) }
    if (awaiting.length) return { title: 'Receive material', text: `${awaiting.length} purchase order(s) awaiting material, next from ${sname(db, awaiting[0].supplierId)}.`, action: can('grn') && btn('Record material receipt', <PackageCheck size={14} />, () => setReceive(awaiting[0].id)) }
    if (openJobs.length) return { title: 'Complete job work', text: `${openJobs[0].code} (${openJobs[0].process}) is ${openJobs[0].status.toLowerCase()}.`, action: can('jobwork') && btn('Update job work', <Wrench size={14} />, () => setJob({ ...openJobs[0] })) }
    if (pending.length) return { title: inStock ? 'Dispatch material' : 'Waiting for material', text: inStock ? 'Material is in stock and ready to send.' : 'Nothing is in stock for the pending lines yet.', action: inStock && can('dispatch') && btn('Create dispatch', <Truck size={14} />, () => setDispatch(true)) }
    if (moving.length) return { title: 'Confirm delivery', text: `${moving[0].code} is ${moving[0].status.toLowerCase()}.`, action: can('dispatch') && btn('Mark delivered', <Check size={14} />, () => deliver(moving[0].id)) }
    if (toInvoice) return { title: 'Generate the sales invoice', text: 'Dispatched material has not been invoiced yet.', action: canInvoice && btn('Generate invoice', <IndianRupee size={14} />, invoice) }
    if (unpaid.length) return { title: 'Collect payment', text: `${inr(sum(unpaid, (i) => invoiceInfo(db, i).outstanding))} outstanding.`, action: can('receipts') && btn('Record payment', <IndianRupee size={14} />, () => setPay(unpaid[0].id)) }
    return { title: 'Order complete', text: 'Delivered, invoiced and paid.', done: true }
  })()

  const all = (k: 'received' | 'dispatched' | 'delivered' | 'invoiced') => progress.every((p) => p[k] >= p.ordered)
  const some = (k: 'received' | 'dispatched' | 'delivered' | 'invoiced') => progress.some((p) => p[k] > 0)
  const state = (done: boolean, partial: boolean) => done ? 'done' : partial ? 'part' : ''
  const timeline: [string, string, string][] = [
    ['Order', state(so.approved, true), 'overview'],
    ['Purchase', state(progress.every((p) => p.onPO >= p.ordered), prs.length + pos.length > 0), 'purchase'],
    ['Material receipt', state(all('received'), some('received')), 'receipt'],
    ['Processing', jobs.length ? state(!openJobs.length, true) : '', 'jobwork'],
    ['Dispatch', state(all('dispatched'), some('dispatched')), 'dispatch'],
    ['Delivery', state(all('delivered'), some('delivered')), 'dispatch'],
    ['Invoice', state(all('invoiced'), some('invoiced')), 'invoice'],
    ['Payment', state(all('invoiced') && !unpaid.length, receipts.length > 0), 'payments'],
  ]

  const documents: { kind: DocKind; id: string; code: string; type: string; show: boolean }[] = [
    { kind: 'order', id: so.id, code: so.code, type: 'Sales order', show: true },
    ...(quotation ? [{ kind: 'quotation' as const, id: quotation.id, code: quotation.code, type: 'Quotation', show: sales }] : []),
    ...pos.map((p) => ({ kind: 'po' as const, id: p.id, code: p.code, type: 'Purchase order', show: can('purchase-orders') })),
    ...grns.map((g) => ({ kind: 'grn' as const, id: g.id, code: g.code, type: 'Goods receipt note', show: can('grn') })),
    ...dcs.map((d) => ({ kind: 'challan' as const, id: d.id, code: d.code, type: 'Delivery challan', show: true })),
    ...invoices.map((i) => ({ kind: 'invoice' as const, id: i.id, code: i.code, type: 'Sales invoice', show: canInvoice })),
    ...receipts.map((r) => ({ kind: 'receipt' as const, id: r.id, code: r.code, type: 'Payment receipt', show: can('receipts') })),
  ]
  const related = [so.id, so.code, ...pos.map((p) => p.id), ...grns.map((g) => g.id), ...dcs.map((d) => d.id), ...invoices.map((i) => i.id), ...jobs.map((j) => j.code)]
  const activity = db.activities.filter((a) => related.some((k) => a.link.includes(k) || a.text.includes(k)) && can(a.link.split(/[/?]/)[1] || 'dashboard'))

  return (
    <>
      <PageHeader title={so.code} status={status} actions={<>
        <DocButton kind="order" id={so.id} />
        {sales && !so.cancelled && !dcs.length && <Link className="btn" to={`/orders/${so.id}/edit`}><Pencil size={14} />Edit</Link>}
        {sales && !so.cancelled && !dcs.length && !pos.length && <Button variant="ghost" icon={<Ban size={14} />} onClick={() => confirm({ title: `Cancel ${so.code}?`, message: 'The order is kept for history but marked as cancelled.', label: 'Cancel order', danger: true, onYes: () => run((d) => A.cancelOrder(d, so.id), 'Order cancelled') })}>Cancel order</Button>}
        {sales && !so.approved && !prs.length && <Button variant="ghost" icon={<Trash2 size={14} />} onClick={() => remove('orders', so.id, 'sales order', () => nav('/orders'))}>Delete</Button>}
      </>} />
      <div className="summary">
        <div><span>Customer</span><b><RLink to={`/customers/${so.customerId}`}>{cname(db, so.customerId)}</RLink></b></div>
        <div><span>Order date</span><b>{fmtDate(so.date)}</b></div>
        <div><span>Order value</span><b>{inr(total)}</b></div>
        <div><span>Delivery date</span><b>{fmtDate(so.deliveryDate)}</b></div>
        <div><span>Customer PO</span><b>{so.customerPO}</b></div>
      </div>
      <ol className="timeline card">{timeline.map(([label, s, tab]) => <li key={label} className={s}><button onClick={() => go(tab)}><i>{s === 'done' && <Check size={12} />}</i><b>{label}</b></button></li>)}</ol>
      <NextStep title={step.title} text={step.text} done={step.done}>{step.action}</NextStep>

      <Tabs tabs={[
        { key: 'overview', label: 'Overview', content: () => <>
          <Card title="Quantity progress" flush><div className="table-scroll"><table>
            <thead><tr><th>Product</th><th className="num">Ordered</th><th className="num">On PO</th><th className="num">Received</th><th className="num">Dispatched</th><th className="num">Delivered</th><th className="num">Invoiced</th><th className="num">Pending</th></tr></thead>
            <tbody>{progress.map((p) => <tr key={p.item.id}><td><RLink to={`/products/${p.item.productId}`}>{pname(db, p.item.productId)}</RLink></td>{[p.ordered, p.onPO, p.received, p.dispatched, p.delivered, p.invoiced, p.pending].map((v, i) => <td key={i} className="num">{v}</td>)}</tr>)}</tbody>
          </table></div></Card>
          <Card title="Order details"><Info items={[['Inquiry', inquiry && <RLink to={`/inquiries/${inquiry.id}`}>{inquiry.code}</RLink>], ['Quotation', quotation && <RLink to={`/quotations/${quotation.id}`}>{quotation.code}</RLink>], ['Payment terms', so.paymentTerms], ['Shipping address', so.shippingAddress], ['Delivery instructions', so.instructions]]} /></Card>
        </> },
        { key: 'products', label: 'Products', count: so.items.length, content: () => <><Card flush><LineTable items={so.items} /></Card><Card><Totals doc={so} showProfit={cost} /></Card></> },
        { key: 'purchase', label: 'Purchase & Procurement', count: pos.length, hidden: !can('purchase-orders') && !can('requisitions'), content: () => <>
          <Card title="Requisitions" flush action={<div className="actions">
            {live && needPR && can('requisitions') && <Button small icon={<Plus size={13} />} onClick={raisePR}>Raise requisitions</Button>}
            {live && openPrs.length > 0 && can('purchase-orders') && <Button small variant="primary" onClick={makePOs}>Create purchase orders</Button>}
          </div>}><Table empty="No requisitions yet." head={['Requisition', 'Product', 'Quantity', 'Preferred supplier', 'Status']} rows={prs.map((r) => ({ key: r.id, cells: [r.code, pname(db, r.productId), r.qty, sname(db, r.supplierId), <Badge status={prStatus(db, r)} />] }))} /></Card>
          <Card title="Purchase orders" flush><Table empty="No purchase orders yet." head={['PO', 'Supplier', 'Expected', 'Amount', 'Status', '']} rows={pos.map((p) => ({ key: p.id, cells: [
            <RLink to={`/purchase-orders/${p.id}`}>{p.code}</RLink>, <RLink to={`/suppliers/${p.supplierId}`}>{sname(db, p.supplierId)}</RLink>, fmtDate(p.expectedDate), inr(poTotals(p).grand), <Badge status={poStatus(db, p)} />,
            <div className="row-actions">{p.status === 'Draft' && can('purchase-orders') && <Button small onClick={() => issue(p.id)}>Mark issued</Button>}{p.status === 'Issued' && poStatus(db, p) !== 'Received' && can('grn') && <Button small onClick={() => setReceive(p.id)}>Receive</Button>}<DocButton kind="po" id={p.id} small label="Print" /></div>,
          ] }))} /></Card>
        </> },
        { key: 'receipt', label: 'Material Receipt', count: grns.length, hidden: !can('grn'), content: () => <>
          {awaiting.length > 0 && <Card title="Still to be received" flush><Table empty="" head={['PO', 'Supplier', 'Product', 'Pending', '']} rows={awaiting.flatMap((p) => p.items.filter((l) => acceptedFor(db, l.id) < l.qty).map((l) => ({ key: l.id, cells: [p.code, sname(db, p.supplierId), pname(db, l.productId), `${round(l.qty - acceptedFor(db, l.id))} ${l.unit}`, <Button small onClick={() => setReceive(p.id)}>Receive</Button>] })))} /></Card>}
          <Card title="Goods receipts" flush><Table empty="No material received yet." head={['GRN', 'Date', 'Supplier', 'Accepted', 'Rejected', '']} rows={grns.map((g) => ({ key: g.id, cells: [<RLink to={`/grn/${g.id}`}>{g.code}</RLink>, fmtDate(g.date), sname(db, g.supplierId), sum(g.items, (i) => i.accepted), sum(g.items, (i) => i.rejected), <DocButton kind="grn" id={g.id} small label="Print" />] }))} /></Card>
        </> },
        { key: 'jobwork', label: 'Job Work', count: jobs.length, hidden: !can('jobwork'), content: () => <Card title="Processing by outside vendors" flush action={live && !all('dispatched') && <Button small icon={<Plus size={13} />} onClick={() => setJob(blankJob(so.id))}>Create job work</Button>}>
          <Table empty="No job work on this order. Add it only if material needs machining, fabrication or finishing." head={['Job work', 'Product', 'Process', 'Vendor', 'Sent / returned', 'Cost', 'Status', '']} rows={jobs.map((j: JobWork) => ({ key: j.id, cells: [j.code, pname(db, j.productId), j.process, sname(db, j.vendorId), `${j.qty} / ${j.returnedQty}`, inr(j.processCost + j.transportCost), <Badge status={j.status} />, <Button small onClick={() => setJob({ ...j })}>Update</Button>] }))} />
        </Card> },
        { key: 'dispatch', label: 'Dispatch & Delivery', count: dcs.length, hidden: !can('dispatch') && !can('challans'), content: () => <Card title="Delivery challans" flush action={live && pending.length > 0 && inStock && can('dispatch') && <Button small icon={<Plus size={13} />} onClick={() => setDispatch(true)}>Create dispatch</Button>}>
          <Table empty="Nothing dispatched yet." head={['Challan', 'Date', 'Items', 'Transporter', 'Status', '']} rows={dcs.map((d) => ({ key: d.id, cells: [<RLink to={`/challans/${d.id}`}>{d.code}</RLink>, fmtDate(d.date), d.items.map((i) => `${i.qty} × ${pname(db, i.productId)}`).join(', '), `${d.transporter} ${d.lrNo}`, <Badge status={d.status} />,
            <div className="row-actions">{d.status !== 'Delivered' && can('dispatch') && <Button small onClick={() => deliver(d.id)}>Mark delivered</Button>}<DocButton kind="challan" id={d.id} small label="Print" /></div>] }))} />
        </Card> },
        { key: 'invoice', label: 'Sales Invoice', count: invoices.length, hidden: !canInvoice, content: () => <Card title="Invoices" flush action={toInvoice && <Button small variant="primary" onClick={invoice}>Generate invoice</Button>}>
          <Table empty="No invoice yet. Invoices are raised from dispatched material." head={['Invoice', 'Date', 'Due', 'Amount', 'Outstanding', 'Status', '']} rows={invoices.map((i) => { const x = invoiceInfo(db, i); return { key: i.id, cells: [<RLink to={`/invoices/${i.id}`}>{i.code}</RLink>, fmtDate(i.date), fmtDate(i.dueDate), inr(x.total), inr(x.outstanding), <Badge status={x.status} />, <DocButton kind="invoice" id={i.id} small label="Print" />] } })} />
        </Card> },
        { key: 'payments', label: 'Payments', count: receipts.length, hidden: !can('receipts'), content: () => <>
          <div className="stats"><div><span>Invoiced</span><b>{inr(sum(invoices, (i) => invoiceInfo(db, i).total))}</b></div><div><span>Received</span><b className="good">{inr(sum(receipts, (r) => r.amount))}</b></div><div><span>Outstanding</span><b className={unpaid.length ? 'bad' : ''}>{inr(sum(unpaid, (i) => invoiceInfo(db, i).outstanding))}</b></div></div>
          <Card title="Payments received" flush action={unpaid.length > 0 && <Button small variant="primary" onClick={() => setPay(unpaid[0].id)}>Record payment</Button>}>
            <Table empty="No payment received yet." head={['Receipt', 'Date', 'Invoice', 'Mode', 'Amount', '']} rows={receipts.map((r) => ({ key: r.id, cells: [r.code, fmtDate(r.date), A.byId(db.invoices, r.invoiceId)?.code, `${r.mode} ${r.reference}`, inr(r.amount), <DocButton kind="receipt" id={r.id} small label="Print" />] }))} />
          </Card>
        </> },
        { key: 'documents', label: 'Documents & Activity', content: () => <div className="split">
          <Card title="Documents" flush><Table empty="No documents." head={['Document', 'Number', '']} rows={documents.filter((d) => d.show).map((d) => ({ key: d.kind + d.id, cells: [d.type, d.code, <DocButton kind={d.kind} id={d.id} small label="Open" />] }))} /></Card>
          <Card title="Activity" flush>{activity.length ? <ul className="feed">{activity.map((a) => <li key={a.id}><div>{a.text}</div><small>{fmtDate(a.at)} · {a.by}</small></li>)}</ul> : <Empty text="No recent activity." />}{inquiry && <div className="note flat">Handled by {ename(db, inquiry.salesId)}</div>}</Card>
        </div> },
      ]} />
      {receive && <GrnModal poId={receive} stay onClose={() => setReceive(null)} />}
      {dispatch && <DispatchModal orderId={so.id} stay onClose={() => setDispatch(false)} />}
      {job && <JobWorkModal initial={job} onClose={() => setJob(null)} />}
      {pay && <ReceiptModal invoiceId={pay} onClose={() => setPay(null)} />}
    </>
  )
}

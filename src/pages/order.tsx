/** Sales order workspace: procurement, receipt, processing, dispatch, invoice and payment in one place. */
import { useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Ban, Check, IndianRupee, PackageCheck, Pencil, Plus, ShoppingCart, Trash2, Truck, Wrench } from 'lucide-react'
import type { JobWork } from '../data/types'
import * as A from '../domain/actions'
import { orderReceipts, round, docTotals, fmtDate, inr, invoiceInfo, orderProgress, orderStatus, poStatus, poTotals, prStatus, stockAt, sum } from '../domain/calc'
import { useApp } from '../app/store'
import { Badge, Button, Card, Empty, Info, NextStep, PageHeader, RLink, Tabs } from '../ui/ui'
import type { Values } from '../ui/form'
import { DocButton } from '../ui/documents'
import { cname, pname, ReceiptModal, sname, useRemove } from './common'
import { GrnModal } from './procurement'
import { blankJob, DispatchModal, JobWorkModal } from './operations'
import { NotFound } from './masters'

function Table({ head, rows, empty }: { head: string[]; rows: { key: string; cells: ReactNode[] }[]; empty: string }) {
  if (!rows.length) return <Empty text={empty} />
  return <div className="table-scroll"><table><thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
    <tbody>{rows.map((r) => <tr key={r.key}>{r.cells.map((c, i) => <td key={i}>{c}</td>)}</tr>)}</tbody></table></div>
}

export function OrderDetail() {
  const { db, run, can, canEdit, confirm } = useApp()
  const { id } = useParams()
  const nav = useNavigate()
  const remove = useRemove()
  const [, setParams] = useSearchParams()
  const [receive, setReceive] = useState(false)
  const [dispatch, setDispatch] = useState(false)
  const [job, setJob] = useState<Values | null>(null)
  const [pay, setPay] = useState<string | null>(null)
  const [early, setEarly] = useState(false)
  const so = A.byId(db.orders, id)
  if (!so) return <NotFound />

  const status = orderStatus(db, so)
  const progress = orderProgress(db, so)
  const total = docTotals(so).grand
  const prs = db.requisitions.filter((r) => r.salesOrderId === so.id && !r.cancelled)
  const pos = db.purchaseOrders.filter((p) => p.salesOrderId === so.id && p.status !== 'Cancelled')
  const jobs = db.jobWorks.filter((j) => j.salesOrderId === so.id)
  const dcs = db.dispatches.filter((d) => d.salesOrderId === so.id && d.status !== 'Cancelled')
  const invoices = db.invoices.filter((i) => i.salesOrderId === so.id && !i.cancelled)
  const quotation = A.byId(db.quotations, so.quotationId)
  const sales = canEdit('quotations'), live = so.approved && !so.cancelled

  const needPR = progress.some((p) => !prs.some((r) => r.soItemId === p.item.id) && p.onPO < p.ordered)
  const openPrs = prs.filter((r) => prStatus(db, r) === 'Open')
  const awaiting = pos.filter((p) => ['Issued', 'Partially Received'].includes(poStatus(db, p)))
  const openJobs = jobs.filter((j) => j.status !== 'Material Received')
  const pending = progress.filter((p) => p.pending > 0)
  const inStock = pending.some((p) => stockAt(db, p.item.productId) > 0)
  const moving = dcs.filter((d) => d.status !== 'Delivered')
  const toInvoice = progress.some((p) => p.toInvoice > 0)
  const payments = orderReceipts(db, so.id)
  const paid = sum(payments, (r) => r.amount), balance = round(total - paid)
  const unpaid = invoices.filter((i) => invoiceInfo(db, i).outstanding > 0)
  const canInvoice = canEdit('invoices') || sales

  const go = (tab: string) => setParams({ tab }, { replace: true })
  const makePOs = () => { if (run((d) => A.orderFromSuppliers(d, so.id), 'Purchase order created')) go('purchase') }
  const toBuy = (needPR && pending.length > 0) || openPrs.length > 0
  const invoice = () => { if (run((d) => A.createInvoice(d, so.id), 'Invoice created')) go('invoice') }
  const deliver = (dcId: string) => confirm({ title: 'Confirm delivery?', message: 'Marks the challan as delivered today. To record another date, open the challan.', label: 'Mark delivered', onYes: () => run((d) => A.setDispatchStatus(d, dcId, 'Delivered'), 'Delivery confirmed') })

  const step = ((): { title: string; text: string; action?: ReactNode; done?: boolean } => {
    const btn = (label: string, icon: ReactNode, onClick: () => void) => <Button variant="primary" icon={icon} onClick={onClick}>{label}</Button>
    if (so.cancelled) return { title: 'Order cancelled', text: 'No further action. The record is kept for history.', done: true }
    if (!so.approved) return { title: 'Approve the order', text: 'Purchasing can start after approval.', action: sales && btn('Approve order', <Check size={14} />, () => run((d) => A.approveOrder(d, so.id), 'Order approved')) }
    if (toBuy) return { title: 'Create purchase orders', text: 'Buy the material for this order. One purchase order is made per supplier.', action: canEdit('purchase-orders') && btn('Create purchase orders', <ShoppingCart size={14} />, makePOs) }
    if (awaiting.length) return { title: 'Receive material', text: 'Check the quantities that arrived and save once.', action: canEdit('grn') && btn('Record material receipt', <PackageCheck size={14} />, () => setReceive(true)) }
    if (openJobs.length) return { title: 'Complete job work', text: `${openJobs[0].code} (${openJobs[0].process}) is ${openJobs[0].status.toLowerCase()}.`, action: canEdit('jobwork') && btn('Update job work', <Wrench size={14} />, () => setJob({ ...openJobs[0] })) }
    if (pending.length && inStock) return { title: 'Dispatch material', text: 'Material is in stock and ready to send.', action: canEdit('dispatch') && btn('Create dispatch', <Truck size={14} />, () => setDispatch(true)) }
    if (pending.length) return { title: 'Buy more material', text: 'The pending products are not in stock.', action: canEdit('purchase-orders') && btn('New purchase order', <ShoppingCart size={14} />, () => nav('/purchase-orders/new')) }
    if (toInvoice && canInvoice && !paid && canEdit('receipts')) return { title: 'Record payment', text: 'Record the money received, then generate the invoice. If the customer will pay later, generate the invoice now.', action: <>{btn('Record payment', <IndianRupee size={14} />, () => setEarly(true))}<Button onClick={invoice}>Generate invoice</Button></> }
    if (toInvoice && canInvoice) return { title: 'Generate the sales invoice', text: paid ? `${inr(paid)} received. It will show on the invoice.` : 'Make the invoice to send with the material.', action: btn('Generate invoice', <IndianRupee size={14} />, invoice) }
    if (moving.length) return { title: 'Confirm delivery', text: `${moving[0].code} is ${moving[0].status.toLowerCase()}.`, action: canEdit('dispatch') && btn('Mark delivered', <Check size={14} />, () => deliver(moving[0].id)) }
    if (toInvoice) return { title: 'Invoice pending', text: 'Accounts or Sales has to generate the invoice.' }
    if (unpaid.length) return { title: 'Collect payment', text: `${inr(sum(unpaid, (i) => invoiceInfo(db, i).outstanding))} outstanding.`, action: canEdit('receipts') && btn('Record payment', <IndianRupee size={14} />, () => setPay(unpaid[0].id)) }
    return { title: 'Order complete', text: 'Delivered, invoiced and paid.', done: true }
  })()

  // where the order is now: the first step that is not finished yet
  const track: [string, boolean][] = [
    ['Approved', so.approved],
    ['Purchased', !toBuy],
    ['Material received', !awaiting.length && !openJobs.length && (inStock || !pending.length)],
    ['Invoiced', progress.every((p) => p.invoiced >= p.ordered)],
    ['Delivered', progress.every((p) => p.delivered >= p.ordered)],
    ['Paid', progress.every((p) => p.invoiced >= p.ordered) && !unpaid.length],
  ]
  const at = track.findIndex(([, done]) => !done)
  const now = at < 0 ? track.length : at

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
      {!so.cancelled && <ol className="track card" aria-label="Order status">{track.map(([label, finished], i) => { const done = i < now || (label === 'Delivered' && finished); return <li key={label} className={done ? 'done' : i === now ? 'now' : ''} aria-current={i === now ? 'step' : undefined}>
        <i>{done ? <Check size={15} /> : i + 1}</i><b>{label}</b><small>{done ? 'Done' : i === now ? 'You are here' : 'Pending'}</small>
      </li> })}</ol>}
      <NextStep title={step.title} text={step.text} done={step.done}>{step.action}</NextStep>

      <Tabs pick={(asked) => asked === 'receipt' ? 'purchase' : asked === 'payments' ? 'invoice' : asked || 'overview'} tabs={[
        { key: 'overview', label: 'Overview', content: () => <>
          <Card title="Products" flush><div className="table-scroll"><table>
            <thead><tr><th>Product</th><th className="num">Ordered</th><th className="num">Sent</th><th className="num">Pending</th></tr></thead>
            <tbody>{progress.map((p) => <tr key={p.item.id}><td><RLink to={`/products/${p.item.productId}`}>{pname(db, p.item.productId)}</RLink></td><td className="num">{p.ordered}</td><td className="num">{p.dispatched}</td><td className="num">{p.pending}</td></tr>)}</tbody>
          </table></div></Card>
          <Card><Info items={([['Quotation', quotation && <RLink to={`/quotations/${quotation.id}`}>{quotation.code}</RLink>], ['Payment terms', so.paymentTerms], ['Shipping address', so.shippingAddress], ['Delivery instructions', so.instructions]] as [string, ReactNode][]).filter(([, v]) => v)} /></Card>
        </> },
        { key: 'purchase', label: 'Purchase', count: pos.length, hidden: !can('purchase-orders'), content: () => <>
          <Card title="Purchase orders" flush action={<div className="actions">
            {live && toBuy && canEdit('purchase-orders') && <Button small variant="primary" onClick={makePOs}>Create purchase orders</Button>}
            {awaiting.length > 0 && canEdit('grn') && <Button small onClick={() => setReceive(true)}>Receive material</Button>}
            {pos.length > 0 && <DocButton kind="po-list" id={so.id} small label="Print" />}
          </div>}><Table empty="No purchase orders yet." head={['PO', 'Supplier', 'Expected', 'Amount', 'Status']} rows={pos.map((p) => ({ key: p.id, cells: [
            <RLink to={`/purchase-orders/${p.id}`}>{p.code}</RLink>, <RLink to={`/suppliers/${p.supplierId}`}>{sname(db, p.supplierId)}</RLink>, fmtDate(p.expectedDate), inr(poTotals(p).grand), <Badge status={poStatus(db, p)} />,
                      ] }))} /></Card>
        </> },
        { key: 'jobwork', label: 'Job Work', count: jobs.length, hidden: !can('jobwork') || !jobs.length, content: () => <Card title="Processing by outside vendors" flush action={live && pending.length > 0 && <Button small icon={<Plus size={13} />} onClick={() => setJob(blankJob(so.id))}>Create job work</Button>}>
          <Table empty="No job work on this order. Add it only if material needs machining, fabrication or finishing." head={['Job work', 'Product', 'Process', 'Vendor', 'Sent / returned', 'Cost', 'Status', '']} rows={jobs.map((j: JobWork) => ({ key: j.id, cells: [j.code, pname(db, j.productId), j.process, sname(db, j.vendorId), `${j.qty} / ${j.returnedQty}`, inr(j.processCost + j.transportCost), <Badge status={j.status} />, <Button small onClick={() => setJob({ ...j })}>Update</Button>] }))} />
        </Card> },
        { key: 'dispatch', label: 'Delivery', count: dcs.length, hidden: !can('dispatch') && !can('challans'), content: () => <Card title="Delivery challans" flush action={live && pending.length > 0 && inStock && canEdit('dispatch') && <Button small icon={<Plus size={13} />} onClick={() => setDispatch(true)}>Create dispatch</Button>}>
          <Table empty="Nothing dispatched yet." head={['Challan', 'Date', 'Items', 'Transporter', 'Status', '']} rows={dcs.map((d) => ({ key: d.id, cells: [<RLink to={`/challans/${d.id}`}>{d.code}</RLink>, fmtDate(d.date), d.items.map((i) => `${i.qty} × ${pname(db, i.productId)}`).join(', '), `${d.transporter} ${d.lrNo}`, <Badge status={d.status} />,
            <div className="row-actions">{d.status !== 'Delivered' && canEdit('dispatch') && <Button small onClick={() => deliver(d.id)}>Mark delivered</Button>}<DocButton kind="challan" id={d.id} small label="Print" /></div>] }))} />
        </Card> },
        { key: 'invoice', label: 'Invoice & Payment', count: invoices.length, hidden: !(can('invoices') || can('quotations')), content: () => <><Card title="Invoices" flush action={toInvoice && <Button small variant="primary" onClick={invoice}>Generate invoice</Button>}>
          <Table empty="No invoice yet. Invoices are raised from dispatched material." head={['Invoice', 'Date', 'Due', 'Amount', 'Outstanding', 'Status', '']} rows={invoices.map((i) => { const x = invoiceInfo(db, i); return { key: i.id, cells: [<RLink to={`/invoices/${i.id}`}>{i.code}</RLink>, fmtDate(i.date), fmtDate(i.dueDate), inr(x.total), inr(x.outstanding), <Badge status={x.status} />, <div className="row-actions">{x.outstanding > 0 && canEdit('receipts') && <Button small onClick={() => setPay(i.id)}>Record payment</Button>}<DocButton kind="invoice" id={i.id} small label="Print" /></div>] } })} />
        </Card>
          {(invoices.length > 0 || payments.length > 0 || live) && <Card title="Payments received" flush action={live && canEdit('receipts') && !unpaid.length && balance > 0 && <Button small onClick={() => setEarly(true)}>Record payment</Button>}>
            <Table empty="No payment received yet." head={['Receipt', 'Date', 'Invoice', 'Mode', 'Amount', '']} rows={payments.map((r) => ({ key: r.id, cells: [r.code, fmtDate(r.date), A.byId(db.invoices, r.invoiceId)?.code || 'Before invoice', `${r.mode} ${r.reference}`, inr(r.amount), can('receipts') && <DocButton kind="receipt" id={r.id} small label="Print" />] }))} />
          </Card>}
        </> },
      ]} />
      {receive && <GrnModal orderId={so.id} stay onClose={() => setReceive(false)} />}
      {dispatch && <DispatchModal orderId={so.id} stay onClose={() => setDispatch(false)} />}
      {job && <JobWorkModal initial={job} onClose={() => setJob(null)} />}
      {pay && <ReceiptModal invoiceId={pay} onClose={() => setPay(null)} />}
      {early && <ReceiptModal orderId={so.id} onClose={() => setEarly(false)} />}
    </>
  )
}

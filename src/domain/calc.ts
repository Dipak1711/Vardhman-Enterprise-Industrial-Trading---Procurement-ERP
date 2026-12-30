/** Pure calculations and derived statuses. Balances, stock and progress are never stored; they are computed here. */
import type { Bill, Costing, DB, Invoice, Line, PurchaseOrder, Requisition, SalesOrder, SupplierQuote } from '../data/types.ts'
import { LISTS } from './lists.ts'

export const round = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
export const sum = <T>(list: T[], f: (x: T) => number) => round(list.reduce((a, x) => a + (f(x) || 0), 0))

export const toISO = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const today = () => toISO(new Date())
export const addDays = (iso: string, n: number) => {
  const d = new Date(iso + 'T12:00:00')
  d.setDate(d.getDate() + n)
  return toISO(d)
}
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to + 'T12:00:00') - Date.parse(from + 'T12:00:00')) / 86400000)
export const fmtDate = (iso?: string) => iso ? new Date(iso.slice(0, 10) + 'T12:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 })
export const inr = (n: number) => money.format(n || 0)
export const inrShort = (n: number): string => {
  const a = Math.abs(n)
  if (n < 0) return `-${inrShort(a)}`
  if (a >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`
  if (a >= 1e5) return `₹${(n / 1e5).toFixed(2)} L`
  if (a >= 1e3) return `₹${(n / 1e3).toFixed(1)} K`
  return `₹${Math.round(n)}`
}

export const TERM_DAYS: Record<string, number> = {
  'Advance': 0, '50% Advance, 50% on Delivery': 0, 'On Delivery': 0, '7 Days': 7, '15 Days': 15, '30 Days': 30, '45 Days': 45, '60 Days': 60,
}
export const PAYMENT_TERMS = LISTS.paymentTerms
/** Days until payment is due. A term the Owner added, such as "90 Days", is read from its number. */
export const termDays = (term: string) => TERM_DAYS[term] ?? Number(/(\d+)\s*days?/i.exec(term)?.[1] ?? 30)

/* ---------- document totals ---------- */
export const lineAmounts = (l: Line) => {
  const gross = round(l.qty * l.rate)
  const discount = round(gross * (l.discountPct || 0) / 100)
  const taxable = round(gross - discount)
  const gst = round(taxable * (l.gstRate || 0) / 100)
  return { gross, discount, taxable, gst, total: round(taxable + gst) }
}

export const OTHER_GST = 18
export function docTotals(doc: { items: Line[]; overallDiscountPct?: number; otherCharges?: number }) {
  const amounts = doc.items.map(lineAmounts)
  const subtotal = sum(amounts, (a) => a.gross)
  const itemDiscount = sum(amounts, (a) => a.discount)
  const net = sum(amounts, (a) => a.taxable)
  const factor = 1 - (doc.overallDiscountPct || 0) / 100
  const overallDiscount = round(net * (1 - factor))
  const other = doc.otherCharges || 0
  const taxable = round(net - overallDiscount)
  const gst = round(sum(amounts, (a) => a.gst * factor) + other * OTHER_GST / 100)
  const grand = round(taxable + other + gst)
  const cost = sum(doc.items, (l) => l.qty * l.costRate)
  return { subtotal, itemDiscount, overallDiscount, taxable, other, gst, grand, cost, profit: round(taxable - cost) }
}

/* ---------- supplier quotation & costing ---------- */
export function quoteCalc(q: Pick<SupplierQuote, 'qty' | 'unitRate' | 'discountPct' | 'gstRate' | 'freight' | 'packing' | 'other'>) {
  const basic = round(q.qty * q.unitRate)
  const discount = round(basic * (q.discountPct || 0) / 100)
  const extras = round((q.freight || 0) + (q.packing || 0) + (q.other || 0))
  const landed = round(basic - discount + extras) // excludes GST (claimable input credit)
  const gst = round(landed * (q.gstRate || 0) / 100)
  return { basic, discount, extras, landed, gst, total: round(landed + gst), unitLanded: q.qty ? round(landed / q.qty) : 0 }
}

export function costingCalc(c: Pick<Costing, 'qty' | 'basic' | 'discount' | 'freight' | 'packing' | 'otherCharges' | 'gst' | 'processingCost' | 'otherExpense' | 'marginPct' | 'customerDiscountPct'>) {
  const landed = round(c.basic - c.discount + c.freight + c.packing + c.otherCharges + c.processingCost + c.otherExpense)
  const selling = round(landed * (1 + c.marginPct / 100))
  const customerDiscount = round(selling * c.customerDiscountPct / 100)
  const final = round(selling - customerDiscount)
  return {
    landed, selling, customerDiscount, final, profit: round(final - landed),
    unitCost: c.qty ? round(landed / c.qty) : 0, unitSelling: c.qty ? round(selling / c.qty) : 0,
  }
}

/* ---------- money owed ---------- */
/** Payments that count towards an invoice: its own, then its share of money received earlier against the order (oldest invoice first). */
export function invoicePayments(db: DB, inv: Invoice) {
  const own = (i: Invoice) => db.receipts.filter((r) => r.invoiceId === i.id).map((receipt) => ({ receipt, amount: receipt.amount }))
  if (inv.cancelled) return own(inv)
  const early = db.receipts.filter((r) => !r.invoiceId && r.salesOrderId === inv.salesOrderId).reverse().map((receipt) => ({ receipt, left: receipt.amount }))
  for (const i of db.invoices.filter((x) => x.salesOrderId === inv.salesOrderId && !x.cancelled).reverse()) {
    const applied = own(i)
    let due = round(docTotals(i).grand - sum(applied, (a) => a.amount))
    for (const e of early) {
      const amount = round(Math.min(e.left, due))
      if (amount <= 0) continue
      applied.push({ receipt: e.receipt, amount })
      e.left = round(e.left - amount); due = round(due - amount)
    }
    if (i.id === inv.id) return applied
  }
  return own(inv)
}

/** Everything received for a sales order, before and after invoicing. */
export function orderReceipts(db: DB, orderId: string) {
  const invoiceIds = new Set(db.invoices.filter((i) => i.salesOrderId === orderId).map((i) => i.id))
  return db.receipts.filter((r) => r.invoiceId ? invoiceIds.has(r.invoiceId) : r.salesOrderId === orderId)
}

export function invoiceInfo(db: DB, inv: Invoice) {
  const total = docTotals(inv).grand
  const received = sum(invoicePayments(db, inv), (p) => p.amount)
  const outstanding = inv.cancelled ? 0 : Math.max(0, round(total - received))
  const overdueDays = outstanding > 0 ? Math.max(0, daysBetween(inv.dueDate, today())) : 0
  const status = inv.cancelled ? 'Cancelled' : outstanding <= 0 ? 'Paid' : overdueDays > 0 ? 'Overdue' : received > 0 ? 'Partially Paid' : 'Unpaid'
  return { total, received, outstanding, overdueDays, status }
}

export function billInfo(db: DB, bill: Bill) {
  const total = round(bill.taxable + bill.tax)
  const paid = sum(db.supplierPayments.filter((p) => p.billId === bill.id), (p) => p.amount)
  const outstanding = bill.cancelled ? 0 : Math.max(0, round(total - paid))
  const overdueDays = outstanding > 0 ? Math.max(0, daysBetween(bill.dueDate, today())) : 0
  const status = bill.cancelled ? 'Cancelled' : outstanding <= 0 ? 'Paid' : overdueDays > 0 ? 'Overdue' : paid > 0 ? 'Partially Paid' : 'Unpaid'
  return { total, paid, outstanding, overdueDays, status }
}

/* ---------- procurement ---------- */
export const acceptedFor = (db: DB, poItemId: string) =>
  sum(db.grns.flatMap((g) => g.items).filter((i) => i.poItemId === poItemId), (i) => i.accepted)

export function poStatus(db: DB, po: PurchaseOrder) {
  if (po.status !== 'Issued') return po.status
  const got = po.items.map((i) => acceptedFor(db, i.id))
  if (po.items.every((i, n) => got[n] >= i.qty)) return 'Received'
  return got.some((g) => g > 0) ? 'Partially Received' : 'Issued'
}

export const poTotals = (po: PurchaseOrder) => docTotals({ items: po.items, otherCharges: po.freight })

export function prStatus(db: DB, pr: Requisition) {
  if (pr.cancelled) return 'Cancelled'
  const lines = db.purchaseOrders.filter((p) => p.status !== 'Cancelled').flatMap((p) => p.items).filter((i) => i.prId === pr.id)
  if (!lines.length) return 'Open'
  return sum(lines, (l) => acceptedFor(db, l.id)) >= pr.qty ? 'Received' : 'PO Created'
}

/* ---------- order progress ---------- */
export function orderProgress(db: DB, so: SalesOrder) {
  const pos = db.purchaseOrders.filter((p) => p.status !== 'Cancelled')
  const dispatches = db.dispatches.filter((d) => d.salesOrderId === so.id && d.status !== 'Cancelled')
  const invoices = db.invoices.filter((i) => i.salesOrderId === so.id && !i.cancelled)
  return so.items.map((item) => {
    const poLines = pos.flatMap((p) => p.items).filter((l) => l.soItemId === item.id)
    const dLines = dispatches.flatMap((d) => d.items.map((l) => ({ ...l, status: d.status }))).filter((l) => l.soItemId === item.id)
    const dispatched = sum(dLines, (l) => l.qty)
    const invoiced = sum(invoices.flatMap((i) => i.items).filter((l) => l.soItemId === item.id), (l) => l.qty)
    return {
      item,
      ordered: item.qty,
      onPO: sum(poLines, (l) => l.qty),
      received: sum(poLines, (l) => acceptedFor(db, l.id)),
      dispatched,
      delivered: sum(dLines.filter((l) => l.status === 'Delivered'), (l) => l.qty),
      invoiced,
      pending: Math.max(0, round(item.qty - dispatched)),
      toInvoice: Math.max(0, round(dispatched - invoiced)),
    }
  })
}

export const jobActive = (status: string) => ['Material Sent', 'Processing', 'Partially Completed', 'Completed'].includes(status)

export function orderStatus(db: DB, so: SalesOrder): string {
  if (so.cancelled) return 'Cancelled'
  if (!so.approved) return 'Pending Approval'
  const p = orderProgress(db, so)
  const all = (k: 'delivered' | 'dispatched' | 'received' | 'invoiced') => p.every((x) => x[k] >= x.ordered)
  if (all('delivered')) {
    const paid = db.invoices.filter((i) => i.salesOrderId === so.id && !i.cancelled).every((i) => invoiceInfo(db, i).outstanding === 0)
    return all('invoiced') && paid ? 'Completed' : 'Delivered'
  }
  if (all('dispatched')) return 'Dispatched'
  if (p.some((x) => x.dispatched > 0)) return 'Partially Dispatched'
  const jobs = db.jobWorks.filter((j) => j.salesOrderId === so.id)
  if (jobs.some((j) => jobActive(j.status))) return 'Processing'
  if (all('received')) return jobs.some((j) => j.status === 'Pending') ? 'Material Received' : 'Ready for Dispatch'
  if (p.some((x) => x.received > 0)) return 'Partially Purchased'
  if (p.some((x) => x.onPO > 0) || db.requisitions.some((r) => r.salesOrderId === so.id && !r.cancelled)) return 'Purchase Pending'
  return 'Approved'
}

export const ORDER_STATUSES = ['Pending Approval', 'Approved', 'Purchase Pending', 'Partially Purchased', 'Material Received', 'Processing', 'Ready for Dispatch', 'Partially Dispatched', 'Dispatched', 'Delivered', 'Completed', 'Cancelled']

/* ---------- stock ---------- */
export interface Movement { id: string; date: string; productId: string; location: string; qty: number; type: string; ref: string; link: string }

export function movements(db: DB): Movement[] {
  const out: Movement[] = []
  const add = (id: string, date: string, productId: string, location: string, qty: number, type: string, ref: string, link: string) => {
    if (qty) out.push({ id, date, productId, location, qty, type, ref, link })
  }
  for (const e of db.stockEntries) {
    if (e.type === 'Transfer') {
      add(e.id + 'a', e.date, e.productId, e.location, -e.qty, 'Transfer Out', e.remarks || 'Stock transfer', '/movements')
      add(e.id + 'b', e.date, e.productId, e.toLocation!, e.qty, 'Transfer In', e.remarks || 'Stock transfer', '/movements')
    } else add(e.id, e.date, e.productId, e.location, e.type === 'Material Issue' ? -e.qty : e.qty, e.type, e.remarks || e.type, '/movements')
  }
  for (const g of db.grns) g.items.forEach((i, n) => add(g.id + n, g.date, i.productId, g.location, i.accepted, 'Goods Receipt', g.code, `/grn/${g.id}`))
  for (const d of db.dispatches) if (d.status !== 'Cancelled') d.items.forEach((i, n) => add(d.id + n, d.date, i.productId, d.location, -i.qty, 'Dispatch', d.code, `/challans/${d.id}`))
  for (const j of db.jobWorks) {
    if (j.status === 'Pending') continue
    add(j.id + 'o', j.sentDate, j.productId, j.location, -j.qty, 'Sent for Job Work', j.code, '/jobwork')
    if (j.returnedQty) add(j.id + 'i', j.returnDate || j.sentDate, j.productId, j.location, j.returnedQty, 'Returned from Job Work', j.code, '/jobwork')
  }
  return out.sort((a, b) => b.date.localeCompare(a.date))
}

export const stockAt = (db: DB, productId: string, location?: string) =>
  sum(movements(db).filter((m) => m.productId === productId && (!location || m.location === location)), (m) => m.qty)

export function stockSummary(db: DB) {
  const moves = movements(db)
  const demand = new Map<string, number>()
  for (const so of db.orders) {
    if (so.cancelled || !so.approved) continue
    for (const p of orderProgress(db, so)) demand.set(p.item.productId, (demand.get(p.item.productId) || 0) + p.pending)
  }
  return db.products.map((product) => {
    const mine = moves.filter((m) => m.productId === product.id)
    const onHand = sum(mine, (m) => m.qty)
    const need = demand.get(product.id) || 0
    const reserved = Math.max(0, Math.min(onHand, need))
    const byLocation: Record<string, number> = {}
    for (const m of mine) byLocation[m.location] = round((byLocation[m.location] || 0) + m.qty)
    return { product, onHand, reserved, available: round(onHand - reserved), demand: need, byLocation, low: product.reorderLevel > 0 && onHand - reserved < product.reorderLevel }
  })
}

/* ---------- profitability (invoiced business only, excluding GST) ---------- */
export function orderProfit(db: DB, so: SalesOrder) {
  const invoices = db.invoices.filter((i) => i.salesOrderId === so.id && !i.cancelled)
  const revenue = sum(invoices, (i) => { const t = docTotals(i); return t.taxable + t.other })
  const pos = db.purchaseOrders.filter((p) => p.status !== 'Cancelled')
  let material = 0, invoicedQty = 0
  for (const line of invoices.flatMap((i) => i.items)) {
    const bought = pos.flatMap((p) => p.items).filter((l) => l.soItemId === line.soItemId)
    const qty = sum(bought, (l) => l.qty)
    // Actual PO rate where bought for this order, otherwise the costing estimate (supplied from stock).
    material += line.qty * (qty ? sum(bought, (l) => lineAmounts(l).taxable) / qty : line.costRate)
    invoicedQty += line.qty
  }
  const ordered = sum(so.items, (l) => l.qty)
  const share = ordered ? invoicedQty / ordered : 0
  const freight = round(sum(pos.filter((p) => p.salesOrderId === so.id), (p) => p.freight) * share)
  const processing = round(sum(db.jobWorks.filter((j) => j.salesOrderId === so.id && j.status !== 'Pending'), (j) => j.processCost + j.transportCost) * share)
  const expenses = sum(db.expenses.filter((e) => e.salesOrderId === so.id), (e) => e.amount)
  const cost = round(material + freight + processing + expenses)
  return { revenue, material: round(material), freight, processing, expenses, cost, profit: round(revenue - cost), marginPct: revenue ? Math.round((revenue - cost) / revenue * 1000) / 10 : 0 }
}

export function monthly(db: DB, months = 6) {
  const now = new Date()
  return Array.from({ length: months }, (_, n) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (months - 1 - n), 1)
    const key = toISO(d).slice(0, 7)
    return {
      key, month: d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }),
      sales: sum(db.invoices.filter((i) => !i.cancelled && i.date.startsWith(key)), (i) => { const t = docTotals(i); return t.taxable + t.other }),
      purchases: sum(db.bills.filter((b) => !b.cancelled && b.date.startsWith(key)), (b) => b.taxable),
    }
  })
}

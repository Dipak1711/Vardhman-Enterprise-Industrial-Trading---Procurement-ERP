/** Business workflow. Every function mutates a transaction draft and throws a readable Error when a rule is broken. */
import { COLLECTIONS, type Bill, type Collection, type Costing, type DB, type Dispatch, type Grn, type Inquiry, type Invoice, type JobWork, type Line, type PurchaseOrder, type Quotation, type Receipt, type SalesOrder, type SupplierPayment, type SupplierQuote } from '../data/types.ts'
import { orderReceipts, prStatus, TERM_DAYS, acceptedFor, addDays, billInfo, costingCalc, docTotals, inr, invoiceInfo, orderProgress, quoteCalc, round, stockAt, today } from './calc.ts'

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)

const fy = (iso: string) => {
  const y = Number(iso.slice(2, 4)), m = Number(iso.slice(5, 7))
  return m >= 4 ? `${y}${y + 1}` : `${y - 1}${y}`
}
const MASTER = ['EMP', 'LD', 'CUS', 'SUP', 'PRD']
/** Sequential numbers are never reused, so document numbers cannot duplicate. */
export function nextCode(db: DB, prefix: string, date = today()) {
  const n = (db.counters[prefix] || 0) + 1
  db.counters[prefix] = n
  return MASTER.includes(prefix) ? `${prefix}-${String(n).padStart(4, '0')}` : `${prefix}-${fy(date)}-${String(n).padStart(4, '0')}`
}

let actor = 'System'
export const setActor = (name: string) => { actor = name }
export function log(db: DB, text: string, link: string, at = new Date().toISOString()) {
  db.activities.unshift({ id: uid(), at, text, link, by: actor })
  if (db.activities.length > 300) db.activities.length = 300
}

export function must<T>(v: T | undefined | null, what: string): T {
  if (v === undefined || v === null) throw new Error(`${what} was not found.`)
  return v
}
export const byId = <T extends { id: string }>(list: T[], id?: string) => list.find((x) => x.id === id)

function check(cond: unknown, message: string): asserts cond { if (!cond) throw new Error(message) }

export function upsert<T extends { id: string }>(list: T[], rec: T) {
  const i = list.findIndex((x) => x.id === rec.id)
  if (i >= 0) list[i] = rec; else list.unshift(rec)
}

/** Which other records point at this one (used to block unsafe deletes). */
export function references(db: DB, id: string): string[] {
  const hits: string[] = []
  for (const c of COLLECTIONS) {
    if (c === 'activities') continue
    const n = (db[c] as { id: string }[]).filter((r) =>
      r.id !== id && JSON.stringify(r, (k, v) => (k === 'productIds' || k === 'preferredSupplierIds') ? undefined : v).includes(`"${id}"`)).length
    if (n) hits.push(`${n} ${c.replace(/[A-Z]/g, (m) => ' ' + m.toLowerCase())}`)
  }
  return hits
}

export function removeRecord(db: DB, collection: Collection, id: string) {
  const used = references(db, id)
  if (collection === 'employees') check(db.employees.some((e) => e.id !== id && e.active && e.role === 'Owner'), 'At least one active Owner is required.')
  check(!used.length, `Cannot delete: linked to ${used.join(', ')}. Mark it inactive or cancel it instead, so history is preserved.`)
  const list = db[collection] as { id: string }[]
  const i = list.findIndex((x) => x.id === id)
  check(i >= 0, 'Record was not found.')
  list.splice(i, 1)
}

/* ---------- CRM ---------- */
export function convertLead(db: DB, leadId: string) {
  const lead = must(byId(db.leads, leadId), 'Lead')
  if (lead.customerId && byId(db.customers, lead.customerId)) return lead.customerId
  const existing = db.customers.find((c) => c.company.trim().toLowerCase() === lead.company.trim().toLowerCase())
  let id = existing?.id
  if (!id) {
    id = uid()
    const address = [lead.address, lead.city, lead.state].filter(Boolean).join(', ')
    db.customers.unshift({
      id, code: nextCode(db, 'CUS'), company: lead.company, contact: lead.contact, mobile: lead.mobile, email: lead.email, gstin: '',
      billingAddress: address, shippingAddress: address, city: lead.city, state: lead.state, country: lead.country, industry: lead.industry,
      paymentTerms: '30 Days', creditLimit: 500000, salesId: lead.salesId, status: 'Active', notes: lead.notes, documents: [],
    })
  }
  lead.customerId = id
  if (lead.status !== 'Inquiry Received') lead.status = 'Converted'
  log(db, `Lead ${lead.code} converted to customer ${lead.company}`, `/customers/${id}`)
  return id
}

/* ---------- inquiry ---------- */
export function addHistory(inq: Inquiry, text: string) { inq.history.unshift({ at: new Date().toISOString(), text }) }
function setInquiry(db: DB, id: string | undefined, status: string, note: string) {
  const inq = byId(db.inquiries, id)
  if (!inq) return
  if (inq.status !== 'Converted to Order') inq.status = status
  addHistory(inq, note)
}

export function saveInquiry(db: DB, inq: Inquiry) {
  check(byId(db.customers, inq.customerId), 'Select a customer.')
  check(inq.items.length, 'Add at least one product.')
  inq.items.forEach((i, n) => {
    check(i.productId, `Product row ${n + 1}: select a product.`)
    check(i.qty > 0, `Product row ${n + 1}: quantity must be greater than zero.`)
  })
  const old = byId(db.inquiries, inq.id)
  if (old) {
    const removed = old.items.filter((o) => !inq.items.some((i) => i.id === o.id))
    check(!removed.some((o) => db.supplierQuotes.some((q) => q.inquiryItemId === o.id)), 'A product row with supplier quotations cannot be removed.')
    addHistory(inq, 'Inquiry updated')
  } else {
    inq.code = nextCode(db, 'INQ', inq.date)
    addHistory(inq, 'Inquiry created')
    const lead = byId(db.leads, inq.leadId)
    if (lead) lead.status = 'Inquiry Received'
    log(db, `New inquiry ${inq.code} from ${byId(db.customers, inq.customerId)!.company}`, `/inquiries/${inq.id}`)
  }
  upsert(db.inquiries, inq)
  return inq.id
}

export function sendSupplierEnquiries(db: DB, inquiryId: string, supplierIds: string[], date = today()) {
  const inq = must(byId(db.inquiries, inquiryId), 'Inquiry')
  const fresh = supplierIds.filter((s) => !db.enquiries.some((e) => e.inquiryId === inquiryId && e.supplierId === s))
  check(fresh.length, 'Select at least one supplier who has not already received this enquiry.')
  for (const supplierId of fresh) db.enquiries.unshift({ id: uid(), code: nextCode(db, 'ENQ', date), inquiryId, supplierId, date })
  if (['New', 'Under Review'].includes(inq.status)) inq.status = 'Supplier Enquiry'
  addHistory(inq, `Supplier enquiry created for ${fresh.length} supplier(s)`)
  log(db, `Supplier enquiry for ${inq.code} created for ${fresh.length} supplier(s)`, `/inquiries/${inq.id}`)
  return fresh.length
}

/* ---------- supplier quotation & costing ---------- */
export function saveSupplierQuote(db: DB, q: SupplierQuote) {
  check(byId(db.suppliers, q.supplierId), 'Select a supplier.')
  check(byId(db.products, q.productId), 'Select a product.')
  check(q.qty > 0 && q.unitRate > 0, 'Quantity and unit rate must be greater than zero.')
  check(q.discountPct >= 0 && q.discountPct <= 100, 'Discount must be between 0 and 100%.')
  check(!q.validUntil || q.validUntil >= q.date, 'Validity date cannot be before the quotation date.')
  if (!byId(db.supplierQuotes, q.id)) {
    q.code = nextCode(db, 'SQ', q.date)
    log(db, `Supplier quotation ${q.code} recorded from ${byId(db.suppliers, q.supplierId)!.company}`, '/supplier-quotes')
    const inq = byId(db.inquiries, q.inquiryId)
    if (inq && ['New', 'Under Review', 'Supplier Enquiry'].includes(inq.status)) inq.status = 'Costing in Progress'
    if (inq) addHistory(inq, `Supplier quotation ${q.code} added`)
  }
  upsert(db.supplierQuotes, q)
  return q.id
}

export function saveCosting(db: DB, input: { inquiryId: string; inquiryItemId: string; quoteId: string; processingCost: number; otherExpense: number; marginPct: number; customerDiscountPct: number; reason: string }, date = today()) {
  const inq = must(byId(db.inquiries, input.inquiryId), 'Inquiry')
  const item = must(inq.items.find((i) => i.id === input.inquiryItemId), 'Inquiry product')
  const q = must(byId(db.supplierQuotes, input.quoteId), 'Selected supplier quotation')
  check(input.marginPct >= 0 && input.processingCost >= 0 && input.otherExpense >= 0, 'Costs and margin cannot be negative.')
  check(input.customerDiscountPct >= 0 && input.customerDiscountPct <= 100, 'Discount must be between 0 and 100%.')
  // Scale the supplier quote to the quantity the customer asked for.
  const k = item.qty / q.qty, a = quoteCalc(q)
  const old = db.costings.find((c) => c.inquiryItemId === item.id)
  const rec: Costing = {
    id: old?.id || uid(), code: old?.code || nextCode(db, 'CS', date), date, inquiryId: inq.id, inquiryItemId: item.id, productId: item.productId,
    quoteId: q.id, supplierId: q.supplierId, qty: item.qty, basic: round(a.basic * k), discount: round(a.discount * k), freight: round(q.freight),
    packing: round(q.packing), otherCharges: round(q.other), gst: round(a.gst * k), processingCost: input.processingCost,
    otherExpense: input.otherExpense, marginPct: input.marginPct, customerDiscountPct: input.customerDiscountPct, reason: input.reason,
  }
  upsert(db.costings, rec)
  if (['New', 'Under Review', 'Supplier Enquiry'].includes(inq.status)) inq.status = 'Costing in Progress'
  if (inq.status === 'Costing in Progress' && inq.items.every((i) => db.costings.some((c) => c.inquiryItemId === i.id))) inq.status = 'Quotation Ready'
  addHistory(inq, `Costing sheet ${rec.code} saved`)
  log(db, `Comparison sheet ${rec.code} saved for ${inq.code}`, `/compare/${inq.id}`)
  return rec.id
}

/** Draft quotation lines for an inquiry, priced from saved costing sheets where available. */
export function quotationLines(db: DB, inq: Inquiry): Line[] {
  return inq.items.map((item) => {
    const p = byId(db.products, item.productId)
    const c = db.costings.find((x) => x.inquiryItemId === item.id)
    const calc = c && costingCalc(c)
    return {
      id: uid(), productId: item.productId, description: [p?.name, item.specs].filter(Boolean).join(' — '), unit: item.unit, qty: item.qty,
      rate: calc ? calc.unitSelling : item.targetPrice || 0, discountPct: c?.customerDiscountPct || 0, gstRate: p?.gstRate ?? 18,
      costRate: calc ? calc.unitCost : 0, supplierId: c?.supplierId,
    }
  })
}

function checkLines(items: Line[]) {
  check(items.length, 'Add at least one product line.')
  items.forEach((l, n) => {
    check(l.productId, `Line ${n + 1}: select a product.`)
    check(l.qty > 0, `Line ${n + 1}: quantity must be greater than zero.`)
    check(l.rate > 0, `Line ${n + 1}: rate must be greater than zero.`)
    check(l.discountPct >= 0 && l.discountPct <= 100, `Line ${n + 1}: discount must be between 0 and 100%.`)
  })
}

export function saveQuotation(db: DB, q: Quotation) {
  check(byId(db.customers, q.customerId), 'Select a customer.')
  checkLines(q.items)
  check(q.validUntil >= q.date, '"Valid until" cannot be before the quotation date.')
  if (!byId(db.quotations, q.id)) {
    q.code = q.baseCode = nextCode(db, 'QT', q.date)
    setInquiry(db, q.inquiryId, 'Quotation Ready', `Quotation ${q.code} drafted`)
    log(db, `Quotation ${q.code} created (${inr(docTotals(q).grand)})`, `/quotations/${q.id}`)
  }
  upsert(db.quotations, q)
  return q.id
}

export function reviseQuotation(db: DB, id: string) {
  const q = must(byId(db.quotations, id), 'Quotation')
  check(q.status !== 'Superseded' && q.status !== 'Accepted', 'This quotation cannot be revised.')
  const next: Quotation = { ...structuredClone(q), id: uid(), revision: q.revision + 1, code: `${q.baseCode}-R${q.revision + 1}`, status: 'Draft', date: today(), validUntil: addDays(today(), db.settings.quoteValidDays) }
  q.status = 'Superseded'
  db.quotations.unshift(next)
  setInquiry(db, q.inquiryId, 'Negotiation', `Quotation revised to ${next.code}`)
  return next.id
}

export function setQuotationStatus(db: DB, id: string, status: 'Submitted' | 'Accepted' | 'Rejected') {
  const q = must(byId(db.quotations, id), 'Quotation')
  const allowed = { Submitted: ['Draft'], Accepted: ['Submitted'], Rejected: ['Submitted', 'Draft'] }[status]
  check(allowed.includes(q.status), `A ${q.status} quotation cannot be marked ${status}.`)
  q.status = status
  setInquiry(db, q.inquiryId, { Submitted: 'Quotation Submitted', Accepted: 'Approved', Rejected: 'Rejected' }[status], `Quotation ${q.code} ${status.toLowerCase()}`)
  const lead = db.leads.find((l) => l.customerId === q.customerId && !['Converted', 'Lost'].includes(l.status))
  if (lead) lead.status = status === 'Submitted' ? 'Quotation Submitted' : status === 'Accepted' ? 'Converted' : lead.status
  log(db, `Quotation ${q.code} ${status.toLowerCase()}`, `/quotations/${q.id}`)
}

/* ---------- sales order ---------- */
export function convertQuotation(db: DB, quotationId: string, extra: { customerPO: string; deliveryDate: string }, date = today()) {
  const q = must(byId(db.quotations, quotationId), 'Quotation')
  check(q.status === 'Accepted', 'Only an accepted quotation can become a sales order.')
  check(!db.orders.some((o) => o.quotationId === q.id && !o.cancelled), 'A sales order already exists for this quotation.')
  const c = must(byId(db.customers, q.customerId), 'Customer')
  return saveOrder(db, {
    id: uid(), code: '', customerId: q.customerId, quotationId: q.id, inquiryId: q.inquiryId, date, customerPO: extra.customerPO, deliveryDate: extra.deliveryDate,
    items: q.items.map((l) => ({ ...l, id: uid() })), overallDiscountPct: q.overallDiscountPct, otherCharges: q.otherCharges, paymentTerms: q.paymentTerms,
    shippingAddress: c.shippingAddress, instructions: q.deliveryTerms, approved: false, cancelled: false,
  })
}

export function saveOrder(db: DB, so: SalesOrder) {
  check(byId(db.customers, so.customerId), 'Select a customer.')
  checkLines(so.items)
  check(so.deliveryDate >= so.date, 'Delivery date cannot be before the order date.')
  const old = byId(db.orders, so.id)
  if (old) {
    const linked = db.purchaseOrders.some((p) => p.salesOrderId === so.id) || db.requisitions.some((r) => r.salesOrderId === so.id) || db.dispatches.some((d) => d.salesOrderId === so.id)
    check(!linked || JSON.stringify(old.items) === JSON.stringify(so.items), 'Products cannot be changed after procurement or dispatch has started.')
  } else {
    so.code = nextCode(db, 'SO', so.date)
    setInquiry(db, so.inquiryId, 'Converted to Order', `Sales order ${so.code} created`)
    if (so.inquiryId) byId(db.inquiries, so.inquiryId)!.status = 'Converted to Order'
    log(db, `Sales order ${so.code} created for ${byId(db.customers, so.customerId)!.company}`, `/orders/${so.id}`)
  }
  upsert(db.orders, so)
  return so.id
}

export function approveOrder(db: DB, id: string) {
  const so = must(byId(db.orders, id), 'Sales order')
  check(!so.cancelled && !so.approved, 'This order cannot be approved.')
  so.approved = true
  log(db, `Sales order ${so.code} approved`, `/orders/${so.id}`)
}

export function cancelOrder(db: DB, id: string) {
  const so = must(byId(db.orders, id), 'Sales order')
  check(!db.dispatches.some((d) => d.salesOrderId === id && d.status !== 'Cancelled'), 'Material has already been dispatched; this order cannot be cancelled.')
  check(!db.purchaseOrders.some((p) => p.salesOrderId === id && p.status !== 'Cancelled'), 'Cancel the linked purchase orders first.')
  check(!db.receipts.some((r) => !r.invoiceId && r.salesOrderId === id), 'A payment is recorded for this order. Reverse it first.')
  so.cancelled = true
  db.requisitions.filter((r) => r.salesOrderId === id).forEach((r) => { r.cancelled = true })
  log(db, `Sales order ${so.code} cancelled`, `/orders/${so.id}`)
}

/* ---------- procurement ---------- */
export function generateRequisitions(db: DB, orderId: string, date = today()) {
  const so = must(byId(db.orders, orderId), 'Sales order')
  check(so.approved && !so.cancelled, 'Approve the sales order before raising purchase requisitions.')
  let count = 0
  for (const item of so.items) {
    if (db.requisitions.some((r) => r.soItemId === item.id && !r.cancelled)) continue
    const already = db.purchaseOrders.filter((p) => p.status !== 'Cancelled').flatMap((p) => p.items).filter((l) => l.soItemId === item.id).reduce((a, l) => a + l.qty, 0)
    const qty = round(item.qty - already)
    if (qty <= 0) continue
    const p = byId(db.products, item.productId)
    db.requisitions.unshift({
      id: uid(), code: nextCode(db, 'PR', date), date, salesOrderId: so.id, soItemId: item.id, productId: item.productId, qty,
      supplierId: item.supplierId || p?.preferredSupplierIds[0] || '', requiredDate: addDays(so.deliveryDate, -3) < date ? date : addDays(so.deliveryDate, -3), priority: 'Medium', cancelled: false,
    })
    count++
  }
  check(count, 'All products on this order already have requisitions or purchase orders.')
  log(db, `Purchase list prepared for ${so.code}`, `/orders/${so.id}`)
  return count
}

export function latestRate(db: DB, productId: string, supplierId: string) {
  return db.supplierQuotes.filter((q) => q.productId === productId && q.supplierId === supplierId).sort((a, b) => b.date.localeCompare(a.date))[0]
}

/** Creates the draft purchase orders for everything a sales order still needs. The purchase list behind them is filled in here, not by the user. */
export function orderFromSuppliers(db: DB, orderId: string, date = today()) {
  if (orderProgress(db, must(byId(db.orders, orderId), 'Sales order')).some((p) => p.onPO < p.ordered && !db.requisitions.some((r) => r.soItemId === p.item.id && !r.cancelled))) generateRequisitions(db, orderId, date)
  const open = db.requisitions.filter((r) => r.salesOrderId === orderId && prStatus(db, r) === 'Open')
  for (const r of open) if (!r.supplierId) r.supplierId = db.supplierQuotes.find((q) => q.productId === r.productId)?.supplierId || ''
  const without = open.find((r) => !r.supplierId)
  check(!without, `Add a supplier price for ${byId(db.products, without?.productId)?.name} first.`)
  return generatePOs(db, open.map((r) => r.id), date)
}

/** One purchase order per supplier and sales order. */
export function generatePOs(db: DB, prIds: string[], date = today()) {
  const prs = db.requisitions.filter((r) => prIds.includes(r.id) && !r.cancelled
    && !db.purchaseOrders.some((p) => p.status !== 'Cancelled' && p.items.some((l) => l.prId === r.id)))
  check(prs.length, 'There are no open requisitions to order.')
  check(prs.every((r) => r.supplierId), 'Set a preferred supplier on every requisition first.')
  const groups = new Map<string, typeof prs>()
  for (const r of prs) {
    const key = r.supplierId + '|' + r.salesOrderId
    groups.set(key, [...(groups.get(key) || []), r])
  }
  const ids: string[] = []
  for (const list of groups.values()) {
    const supplier = must(byId(db.suppliers, list[0].supplierId), 'Supplier')
    const items = list.map((r): Line => {
      const p = must(byId(db.products, r.productId), 'Product')
      const so = byId(db.orders, r.salesOrderId)
      const q = latestRate(db, r.productId, supplier.id)
      const rate = q?.unitRate || so?.items.find((i) => i.id === r.soItemId)?.costRate || 0
      return { id: uid(), productId: r.productId, description: p.name, unit: p.unit, qty: r.qty, rate, discountPct: q?.discountPct || 0, gstRate: p.gstRate, costRate: rate, soItemId: r.soItemId, prId: r.id }
    })
    const days = Math.max(...list.map((r) => latestRate(db, r.productId, supplier.id)?.deliveryDays || 7))
    const po: PurchaseOrder = {
      id: uid(), code: nextCode(db, 'PO', date), supplierId: supplier.id, salesOrderId: list[0].salesOrderId, date, expectedDate: addDays(date, days), items,
      freight: round(list.reduce((t, r) => { const q = latestRate(db, r.productId, supplier.id); return t + (q ? (q.freight + q.packing + q.other) * r.qty / q.qty : 0) }, 0)), paymentTerms: supplier.paymentTerms, deliveryAddress: db.settings.address, notes: '', status: 'Issued',
    }
    db.purchaseOrders.unshift(po)
    ids.push(po.id)
    log(db, `Purchase order ${po.code} created for ${supplier.company}`, `/purchase-orders/${po.id}`)
  }
  return ids
}

export function savePO(db: DB, po: PurchaseOrder) {
  check(byId(db.suppliers, po.supplierId), 'Select a supplier.')
  checkLines(po.items)
  check(po.expectedDate >= po.date, 'Expected delivery cannot be before the order date.')
  if (!byId(db.purchaseOrders, po.id)) {
    po.code = nextCode(db, 'PO', po.date)
    log(db, `Purchase order ${po.code} created`, `/purchase-orders/${po.id}`)
  } else check(!db.grns.some((g) => g.poId === po.id), 'Material has been received against this order; it can no longer be edited.')
  upsert(db.purchaseOrders, po)
  return po.id
}

export function setPOStatus(db: DB, id: string, status: PurchaseOrder['status']) {
  const po = must(byId(db.purchaseOrders, id), 'Purchase order')
  check(status !== 'Cancelled' || !db.grns.some((g) => g.poId === id), 'Material has been received; this order cannot be cancelled.')
  po.status = status
  log(db, `Purchase order ${po.code} marked ${status}`, `/purchase-orders/${po.id}`)
}

export function createGRN(db: DB, input: { poId: string; date: string; location: string; remarks: string; items: { poItemId: string; received: number; rejected: number }[] }) {
  const po = must(byId(db.purchaseOrders, input.poId), 'Purchase order')
  check(po.status === 'Issued', 'Issue the purchase order before receiving material.')
  check(input.date >= po.date, 'Receipt date cannot be before the PO date.')
  const items = input.items.filter((i) => i.received > 0).map((i) => {
    const line = must(po.items.find((l) => l.id === i.poItemId), 'PO line')
    const pending = round(line.qty - acceptedFor(db, line.id))
    check(i.rejected >= 0 && i.rejected <= i.received, `${line.description}: rejected quantity must be between 0 and received quantity.`)
    check(round(i.received - i.rejected) <= pending, `${line.description}: only ${pending} ${line.unit} pending.`)
    return { poItemId: line.id, productId: line.productId, received: i.received, rejected: i.rejected, accepted: round(i.received - i.rejected) }
  })
  check(items.length, 'Enter the received quantity for at least one product.')
  const g: Grn = { id: uid(), code: nextCode(db, 'GRN', input.date), poId: po.id, supplierId: po.supplierId, date: input.date, location: input.location, remarks: input.remarks, items }
  db.grns.unshift(g)
  log(db, `Material received: ${g.code} against ${po.code}`, `/grn/${g.id}`)
  return g.id
}

/** Suggested bill value for a goods receipt at PO rates. */
export function billFromGRN(db: DB, grnId: string) {
  const g = must(byId(db.grns, grnId), 'Goods receipt')
  const po = must(byId(db.purchaseOrders, g.poId), 'Purchase order')
  const items = g.items.map((i) => ({ ...po.items.find((l) => l.id === i.poItemId)!, qty: i.accepted }))
  const receipts = db.grns.filter((x) => x.poId === po.id)
  const first = receipts[receipts.length - 1]?.id === g.id
  const t = docTotals({ items, otherCharges: first ? po.freight : 0 })
  return { taxable: round(t.taxable + t.other), tax: t.gst, po, grn: g }
}

export function saveBill(db: DB, b: Omit<Bill, 'id' | 'code' | 'supplierId' | 'poId' | 'cancelled'>) {
  const { po } = billFromGRN(db, b.grnId)
  check(b.supplierInvoiceNo.trim(), 'Enter the supplier invoice number.')
  check(!db.bills.some((x) => x.grnId === b.grnId && !x.cancelled), 'A bill already exists for this goods receipt.')
  check(!db.bills.some((x) => x.supplierId === po.supplierId && x.supplierInvoiceNo === b.supplierInvoiceNo), 'This supplier invoice number is already recorded.')
  check(b.taxable > 0 && b.tax >= 0, 'Enter valid amounts.')
  check(b.dueDate >= b.date, 'Due date cannot be before the invoice date.')
  const rec: Bill = { ...b, id: uid(), code: nextCode(db, 'PB', b.date), supplierId: po.supplierId, poId: po.id, cancelled: false }
  db.bills.unshift(rec)
  log(db, `Purchase bill ${rec.code} recorded`, `/bills/${rec.id}`)
  return rec.id
}

export function paySupplier(db: DB, p: Omit<SupplierPayment, 'id' | 'code' | 'supplierId'>) {
  const bill = must(byId(db.bills, p.billId), 'Purchase bill')
  const due = billInfo(db, bill).outstanding
  check(p.amount > 0 && p.amount <= due, `Amount must be between ₹0.01 and the outstanding ${inr(due)}.`)
  const rec = { ...p, id: uid(), code: nextCode(db, 'PAY', p.date), supplierId: bill.supplierId }
  db.supplierPayments.unshift(rec)
  log(db, `Supplier payment ${rec.code} of ${inr(p.amount)} recorded`, `/bills/${bill.id}`)
  return rec.id
}

/* ---------- job work ---------- */
export function saveJobWork(db: DB, j: JobWork) {
  check(byId(db.orders, j.salesOrderId), 'Select a sales order.')
  check(j.productId, 'Select a product.')
  check(byId(db.suppliers, j.vendorId), 'Select a vendor.')
  check(j.qty > 0, 'Quantity must be greater than zero.')
  check(j.expectedDate >= j.sentDate, 'Expected return cannot be before the sent date.')
  check(j.processCost >= 0 && j.transportCost >= 0, 'Costs cannot be negative.')
  check(j.returnedQty >= 0 && j.returnedQty <= j.qty, 'Returned quantity cannot exceed the quantity sent.')
  if (['Partially Completed', 'Material Received'].includes(j.status)) check(j.returnedQty > 0, 'Enter the quantity returned.')
  if (['Pending', 'Material Sent', 'Processing'].includes(j.status)) j.returnedQty = 0
  if (j.returnedQty && !j.returnDate) j.returnDate = today()
  const old = byId(db.jobWorks, j.id)
  if (j.status !== 'Pending') {
    const freeing = old && old.status !== 'Pending' && old.productId === j.productId && old.location === j.location ? old.qty - old.returnedQty : 0
    const have = stockAt(db, j.productId, j.location) + freeing
    check(j.qty - j.returnedQty <= have, `Only ${have} in stock at ${j.location}. Receive material first.`)
  }
  if (!old) j.code = nextCode(db, 'JW', j.sentDate)
  upsert(db.jobWorks, j)
  log(db, `Job work ${j.code} — ${j.status}`, '/jobwork')
  return j.id
}

/* ---------- dispatch ---------- */
export function createDispatch(db: DB, input: Omit<Dispatch, 'id' | 'code' | 'customerId' | 'items' | 'actualDate' | 'status'> & { items: { soItemId: string; qty: number }[] }) {
  const so = must(byId(db.orders, input.salesOrderId), 'Sales order')
  check(so.approved && !so.cancelled, 'Only approved orders can be dispatched.')
  check(input.date >= so.date, 'Dispatch date cannot be before the order date.')
  check(input.transporter.trim(), 'Enter the transporter.')
  const progress = orderProgress(db, so)
  const need = new Map<string, number>()
  const items = input.items.filter((i) => i.qty > 0).map((i) => {
    const p = must(progress.find((x) => x.item.id === i.soItemId), 'Order line')
    check(i.qty <= p.pending, `${p.item.description}: only ${p.pending} pending.`)
    need.set(p.item.productId, (need.get(p.item.productId) || 0) + i.qty)
    const have = stockAt(db, p.item.productId, input.location)
    check(need.get(p.item.productId)! <= have, `${p.item.description}: only ${have} in stock at ${input.location}.`)
    return { soItemId: i.soItemId, productId: p.item.productId, qty: i.qty }
  })
  check(items.length, 'Enter a dispatch quantity for at least one product.')
  const d: Dispatch = { ...input, items, id: uid(), code: nextCode(db, 'DC', input.date), customerId: so.customerId, actualDate: '', status: 'Dispatched' }
  db.dispatches.unshift(d)
  log(db, `Delivery challan ${d.code} created for ${so.code}`, `/challans/${d.id}`)
  return d.id
}

export function setDispatchStatus(db: DB, id: string, status: string, actualDate = today()) {
  const d = must(byId(db.dispatches, id), 'Delivery challan')
  if (status === 'Cancelled') {
    const p = orderProgress(db, byId(db.orders, d.salesOrderId)!)
    check(d.items.every((i) => { const x = p.find((y) => y.item.id === i.soItemId)!; return x.dispatched - i.qty >= x.invoiced }), 'This material is already invoiced; cancel the invoice first.')
  }
  if (status === 'Delivered') check(actualDate >= d.date, 'Delivery date cannot be before dispatch date.')
  d.status = status
  d.actualDate = status === 'Delivered' ? actualDate : ''
  log(db, `${d.code} marked ${status}`, `/challans/${d.id}`)
}

/* ---------- sales invoice & receipts ---------- */
export function createInvoice(db: DB, orderId: string, date = today()) {
  const so = must(byId(db.orders, orderId), 'Sales order')
  const lines = orderProgress(db, so).filter((p) => p.toInvoice > 0).map((p) => ({ ...p.item, id: uid(), soItemId: p.item.id, qty: p.toInvoice }))
  check(lines.length, 'Nothing to invoice: dispatch material first.')
  const inv: Invoice = {
    id: uid(), code: nextCode(db, 'INV', date), customerId: so.customerId, salesOrderId: so.id, date, dueDate: addDays(date, TERM_DAYS[so.paymentTerms] ?? 30),
    paymentTerms: so.paymentTerms, items: lines, overallDiscountPct: so.overallDiscountPct,
    otherCharges: db.invoices.some((i) => i.salesOrderId === so.id && !i.cancelled) ? 0 : so.otherCharges, cancelled: false,
  }
  db.invoices.unshift(inv)
  log(db, `Sales invoice ${inv.code} raised (${inr(docTotals(inv).grand)})`, `/invoices/${inv.id}`)
  return inv.id
}

export function cancelInvoice(db: DB, id: string) {
  const inv = must(byId(db.invoices, id), 'Invoice')
  check(!db.receipts.some((r) => r.invoiceId === id), 'Payments are recorded against this invoice; it cannot be cancelled.')
  inv.cancelled = true
  log(db, `Invoice ${inv.code} cancelled`, `/invoices/${inv.id}`)
}

export function receivePayment(db: DB, r: Omit<Receipt, 'id' | 'code' | 'customerId'>) {
  const inv = r.invoiceId ? must(byId(db.invoices, r.invoiceId), 'Invoice') : undefined
  const so = inv ? undefined : must(byId(db.orders, r.salesOrderId), 'Sales order')
  if (so) check(so.approved && !so.cancelled, 'Approve the sales order before recording a payment.')
  const due = inv ? invoiceInfo(db, inv).outstanding : round(docTotals(so!).grand - orderReceipts(db, so!.id).reduce((t, x) => t + x.amount, 0))
  check(r.amount > 0 && r.amount <= due, `Amount must be between ₹0.01 and the outstanding ${inr(due)}.`)
  const rec = { ...r, id: uid(), code: nextCode(db, 'RC', r.date), customerId: (inv || so!).customerId }
  db.receipts.unshift(rec)
  if (inv && invoiceInfo(db, inv).outstanding === 0) db.followUps.filter((f) => f.invoiceId === inv.id && f.status === 'Open').forEach((f) => { f.status = 'Done' })
  log(db, `Payment ${rec.code} of ${inr(r.amount)} received against ${(inv || so!).code}`, inv ? `/invoices/${inv.id}` : `/orders/${so!.id}`)
  return rec.id
}

/* ---------- corrections: wrong entries are reversed, and the reversal is logged ---------- */
export function reverseReceipt(db: DB, id: string) {
  const r = must(byId(db.receipts, id), 'Receipt')
  db.receipts.splice(db.receipts.indexOf(r), 1)
  log(db, `Receipt ${r.code} of ${inr(r.amount)} reversed`, r.invoiceId ? `/invoices/${r.invoiceId}` : `/orders/${r.salesOrderId}`)
}

export function reverseSupplierPayment(db: DB, id: string) {
  const p = must(byId(db.supplierPayments, id), 'Payment')
  db.supplierPayments.splice(db.supplierPayments.indexOf(p), 1)
  log(db, `Supplier payment ${p.code} of ${inr(p.amount)} reversed`, `/bills/${p.billId}`)
}

export function reverseGRN(db: DB, id: string) {
  const g = must(byId(db.grns, id), 'Goods receipt')
  check(!db.bills.some((b) => b.grnId === id && !b.cancelled), 'Cancel the purchase bill for this receipt first.')
  check(g.items.every((i) => stockAt(db, i.productId, g.location) >= i.accepted), 'This material has already been used or dispatched, so the receipt cannot be reversed.')
  check(!db.bills.some((b) => b.grnId === id), 'A cancelled bill refers to this receipt, so it is kept for history.')
  db.grns.splice(db.grns.indexOf(g), 1)
  log(db, `Goods receipt ${g.code} reversed`, `/purchase-orders/${g.poId}`)
}

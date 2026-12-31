/** Prices received from suppliers. */
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Check, History, Pencil, Plus, Trash2 } from 'lucide-react'
import type { DB, Line, SupplierQuote } from '../data/types'
import * as A from '../domain/actions'
import { addDays, fmtDate, inr, PAYMENT_TERMS, quoteCalc, today } from '../domain/calc'
import { useApp } from '../app/store'
import { Button, Card, Empty, PageHeader } from '../ui/ui'
import { DataTable } from '../ui/table'
import { FormModal, type Field, type Values } from '../ui/form'
import { GST_RATES, productOptions } from '../ui/lines'
import { pname, sname, supplierOptions, useRemove } from './common'

/** The rate to start from: this supplier's last one for the product, else anyone's last one. */
function startingRate(db: DB, v: Values): Values {
  const newest = db.supplierQuotes.filter((q) => q.productId === v.productId).sort((a, b) => b.date.localeCompare(a.date))
  const last = newest.find((q) => q.supplierId === v.supplierId) || newest[0]
  return last ? { unitRate: last.unitRate, rateFrom: `${sname(db, last.supplierId)}'s rate of ${fmtDate(last.date)}` } : { rateFrom: '' }
}

/** A new quotation opens with the usual supplier, their terms and a starting rate. */
function withDefaults(db: DB, v: Values): Values {
  if (v.id || v.copiedFromId || !v.productId) return v
  const supplierId = v.supplierId || [
    ...(A.byId(db.products, v.productId)?.preferredSupplierIds || []),
    ...db.suppliers.filter((s) => s.productIds.includes(v.productId)).map((s) => s.id),
  ].find((id) => A.byId(db.suppliers, id)?.status === 'Active') || ''
  const next = { ...v, supplierId, paymentTerms: A.byId(db.suppliers, supplierId)?.paymentTerms || v.paymentTerms }
  return { ...next, ...startingRate(db, next) }
}

/** What each supplier last quoted for the chosen product, to bargain with while entering a new price. */
function PriceHistory({ v, onPick }: { v: Values; onPick: (supplierId: string) => void }) {
  const { db } = useApp()
  if (!v.productId) return null
  const past = offersFor({ ...db, supplierQuotes: db.supplierQuotes.filter((q) => q.id !== v.id) }, v.productId)
    .map((q) => ({ q, each: quoteCalc(q).unitLanded })).sort((a, b) => a.each - b.each)
  if (!past.length) return <div className="price-history empty">No earlier price for this product from any supplier.</div>
  const n = (k: string) => Number(v[k]) || 0
  const now = quoteCalc({ qty: n('qty') || 1, unitRate: n('unitRate'), discountPct: n('discountPct'), gstRate: 0, freight: n('freight'), packing: n('packing'), other: n('other') }).unitLanded
  const best = past[0]
  const more = now - best.each
  return (
    <div className="price-history">
      <h4>Last price from each supplier</h4>
      <small className="pick-hint">Click a supplier to fill the Supplier field.</small>
      <table>
        <thead><tr><th>Supplier</th><th>Quoted on</th><th className="num">Price per unit</th><th className="num">Compare</th></tr></thead>
        <tbody>{past.map(({ q, each }, i) => {
          // An inactive supplier is not in the Supplier list, so it cannot be picked.
          const active = A.byId(db.suppliers, q.supplierId)?.status === 'Active'
          return <tr key={q.id} className={`${q.supplierId === v.supplierId ? 'on' : ''} ${active ? 'pick' : ''}`} onClick={active ? () => onPick(q.supplierId) : undefined}>
            <td>{active ? <button type="button" className="name">{sname(db, q.supplierId)}</button> : sname(db, q.supplierId)}{q.supplierId === v.supplierId && <em className="badge blue">Selected</em>}</td>
            <td>{fmtDate(q.date)}</td>
            <td className="num"><b>{inr(each)}</b></td>
            <td className="num">{i === 0 ? <em className="badge green">Lowest</em> : <span className="more">{inr(each - best.each)} more</span>}</td>
          </tr>
        })}</tbody>
      </table>
      {now > 0 && (more > 0.005
        ? <p className="ask">Price entered now is <b>{inr(now)}</b>. {sname(db, best.q.supplierId)} gave <b>{inr(best.each)}</b> on {fmtDate(best.q.date)}. Ask for this price and save <b>{inr(more * (n('qty') || 1))}</b> on {n('qty') || 1} unit{(n('qty') || 1) === 1 ? '' : 's'}.</p>
        : <p className="ask good">Price entered now is <b>{inr(now)}</b>. This is as low as the lowest price received before.</p>)}
      <small>Price per unit includes discount, freight and charges, without GST.</small>
    </div>
  )
}

export function SupplierQuoteModal({ initial, onClose }: { initial: Values; onClose: () => void }) {
  const { db, run } = useApp()
  // Used by the Supplier field and by clicking a supplier in the price table.
  const fromSupplier = (x: string, v: Values): Values => { const s = A.byId(db.suppliers, x); return s ? { paymentTerms: s.paymentTerms, ...(!v.id && !v.copiedFromId && v.productId ? startingRate(db, { ...v, supplierId: x }) : {}) } : {} }
  const fields: Field[] = [
    { key: 'supplierId', label: 'Supplier', type: 'search', required: true, options: supplierOptions(db), section: 'Quotation', fill: fromSupplier },
    { key: 'ref', label: 'Supplier quotation reference', section: 'Quotation' },
    { key: 'date', label: 'Quotation date', type: 'date', required: true, section: 'Quotation' },
    { key: 'validUntil', label: 'Valid until', type: 'date', required: true, section: 'Quotation' },
    { key: 'productId', label: 'Product', type: 'search', required: true, section: 'Product', span: true, options: productOptions(db), below: (v, set) => <PriceHistory v={v} onPick={(id) => set({ supplierId: id, ...fromSupplier(id, v) })} />, fill: (x, v) => ({ gstRate: String(A.byId(db.products, x)!.gstRate), ...(!v.id && !v.copiedFromId ? startingRate(db, { ...v, productId: x }) : {}) }) },
    { key: 'qty', label: 'Quantity', type: 'number', required: true, section: 'Price' },
    { key: 'unitRate', label: 'Unit rate (₹)', type: 'number', required: true, section: 'Price', fill: () => ({ rateFrom: '' }) },
    { key: 'discountPct', label: 'Discount (%)', type: 'number', section: 'Price' },
    { key: 'gstRate', label: 'GST (%)', type: 'select', options: GST_RATES.map(String), required: true, section: 'Price' },
    { key: 'freight', label: 'Freight (₹)', type: 'number', section: 'Price' },
    { key: 'packing', label: 'Packing charges (₹)', type: 'number', section: 'Price' },
    { key: 'other', label: 'Other charges (₹)', type: 'number', section: 'Price' },
    { key: 'deliveryDays', label: 'Delivery time (days)', type: 'number', required: true, section: 'Terms' },
    { key: 'paymentTerms', label: 'Payment terms', type: 'select', options: PAYMENT_TERMS, required: true, section: 'Terms' },
    { key: 'remarks', label: 'Remarks', type: 'textarea', section: 'Terms' },
    { key: 'attachments', label: 'Attachment', type: 'files', section: 'Terms' },
  ]
  return <FormModal wide title={initial.id ? `Edit ${initial.code}` : 'Add supplier quotation'} fields={fields} initial={withDefaults(db, initial)} onClose={onClose}
    intro={(v) => {
      const n = (k: string) => Number(v[k]) || 0
      const a = quoteCalc({ qty: n('qty'), unitRate: n('unitRate'), discountPct: n('discountPct'), gstRate: n('gstRate'), freight: n('freight'), packing: n('packing'), other: n('other') })
      return <>
        {v.copiedFromId && <div className="note warn">Started from a historical quotation. Confirm the current price with the supplier before saving. The old record is not changed.</div>}
        {v.rateFrom && <div className="note warn">Unit rate filled from {v.rateFrom}. Change it to the price this supplier gives you.</div>}
        <div className="note">Landed cost <b>{inr(a.landed)}</b> ({inr(a.unitLanded)} per unit) · GST {inr(a.gst)} · Total <b>{inr(a.total)}</b></div>
      </>
    }}
    onSubmit={(v) => {
      const num = (k: string) => Number(v[k]) || 0
      const { rateFrom: _, ...record } = v
      return !!run((d) => A.saveSupplierQuote(d, {
        ...record, id: v.id || A.uid(), code: v.code || '', qty: num('qty'), unitRate: num('unitRate'), discountPct: num('discountPct'), gstRate: num('gstRate'), freight: num('freight'), packing: num('packing'), other: num('other'), deliveryDays: num('deliveryDays'),
      } as SupplierQuote), 'Supplier quotation saved')
    }} />
}

export const blankQuote = (over: Values = {}): Values => ({ supplierId: '', ref: '', date: today(), validUntil: addDays(today(), 15), productId: '', qty: '', unitRate: '', discountPct: 0, gstRate: '18', freight: 0, packing: 0, other: 0, deliveryDays: 7, paymentTerms: '30 Days', remarks: '', attachments: [], ...over })
/** A new record pre-filled from an old one; dates and validity are reset so the old price is never assumed current. */
const reuse = (q: SupplierQuote, over: Values) => blankQuote({ ...q, id: undefined, code: undefined, date: today(), validUntil: '', ref: '', attachments: [], gstRate: String(q.gstRate), copiedFromId: q.id, inquiryId: undefined, inquiryItemId: undefined, ...over })

/** Each supplier's latest price for a product: prices still valid first, then the cheapest. */
export function offersFor(db: DB, productId: string) {
  const latest = new Map<string, SupplierQuote>()
  for (const q of [...db.supplierQuotes].sort((a, b) => b.date.localeCompare(a.date) || b.code.localeCompare(a.code))) {
    if (q.productId === productId && !latest.has(q.supplierId)) latest.set(q.supplierId, q)
  }
  const old = (q: SupplierQuote) => Number(q.validUntil < today())
  return [...latest.values()].sort((a, b) => old(a) - old(b) || quoteCalc(a).unitLanded - quoteCalc(b).unitLanded)
}

/** What choosing this supplier does to a quotation line: our cost, and the price with the usual profit added. */
export function priceFrom(db: DB, q: SupplierQuote) {
  const costRate = quoteCalc(q).unitLanded
  return { supplierId: q.supplierId, costRate, rate: Math.round(costRate * (1 + db.settings.defaultMarginPct / 100)) }
}

/** All suppliers for one quotation line, side by side, so the best deal can be chosen. */
export function SupplierOffers({ line, onChoose, onClose }: { line: Line; onChoose: (patch: Partial<Line>) => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }) }, [])
  const { db, canEdit } = useApp()
  const [fast, setFast] = useState(false)
  const [add, setAdd] = useState(false)
  const offers = offersFor(db, line.productId)
  const list = fast ? [...offers].sort((a, b) => a.deliveryDays - b.deliveryDays || quoteCalc(a).unitLanded - quoteCalc(b).unitLanded) : offers
  const cheapest = Math.min(...offers.map((q) => quoteCalc(q).unitLanded))
  const quickest = Math.min(...offers.map((q) => q.deliveryDays))
  // A first price added from here is used straight away.
  useEffect(() => { if (!line.rate && offers[0]) onChoose(priceFrom(db, offers[0])) }, [line.rate, offers[0]?.id])
  return (
    <div ref={box} className="offers-box"><Card title={`Suppliers for ${pname(db, line.productId)} — ${line.qty} ${line.unit}`} action={<div className="actions">
      {canEdit('supplier-quotes') && <Button small icon={<Plus size={14} />} onClick={() => setAdd(true)}>Add supplier price</Button>}
      <Button small onClick={onClose}>Close</Button>
    </div>}>
      {offers.length > 1 && <div className="pill-bar">
        <span className="muted">Show first:</span>
        <button type="button" className={fast ? '' : 'on'} onClick={() => setFast(false)}>Lowest price</button>
        <button type="button" className={fast ? 'on' : ''} onClick={() => setFast(true)}>Fastest delivery</button>
      </div>}
      {offers.length ? <ul className="offers">{list.map((q, n) => {
        const each = quoteCalc(q).unitLanded, on = q.supplierId === line.supplierId
        const supplier = A.byId(db.suppliers, q.supplierId)
        // The whole card is clickable; the button inside passes its click up to it (and keeps it usable by keyboard).
        return <li key={q.id} className={on ? 'on' : ''} onClick={() => onChoose(priceFrom(db, q))}>
          <header><i className="rank">{n + 1}</i><b>{supplier?.company}</b></header>
          <div className="tags">
            {offers.length > 1 && each === cheapest && <em className="badge green">Lowest price</em>}
            {offers.length > 1 && q.deliveryDays === quickest && <em className="badge blue">Fastest</em>}
            {q.validUntil < today() && <em className="badge red">Old price</em>}
          </div>
          <div className="pay"><b>{inr(each)}</b><span>per {line.unit} · total {inr(each * line.qty)}</span></div>
          <dl>
            <div><dt>Delivery</dt><dd>{q.deliveryDays} days</dd></div>
            <div><dt>Payment</dt><dd>{q.paymentTerms}</dd></div>
            <div><dt>Rating</dt><dd>★ {supplier?.rating}</dd></div>
          </dl>
          <Button variant={on ? 'primary' : undefined} icon={on ? <Check size={15} /> : undefined}>{on ? 'Chosen' : 'Choose'}</Button>
        </li>
      })}</ul> : <Empty text="No supplier price for this product yet." />}
      {line.rate > 0 && <p className="sell">Price to customer: <b>{inr(line.rate)}</b> per {line.unit} · total <b>{inr(line.rate * line.qty)}</b> + GST</p>}
      {add && <SupplierQuoteModal initial={blankQuote({ productId: line.productId, qty: line.qty || 1, gstRate: String(line.gstRate) })} onClose={() => setAdd(false)} />}
    </Card></div>
  )
}

export function SupplierQuotes() {
  const { db } = useApp()
  const remove = useRemove()
  const [params] = useSearchParams()
  const [edit, setEdit] = useState<Values | null>(params.get('new') ? blankQuote() : null)
  const rows = [...db.supplierQuotes].sort((a, b) => b.date.localeCompare(a.date) || b.code.localeCompare(a.code))
  return (
    <>
      <PageHeader title="Supplier Quotations" actions={<Button variant="primary" icon={<Plus size={15} />} onClick={() => setEdit(blankQuote())}>Add quotation</Button>} />
      <DataTable name="supplier-quotations" rows={rows} date={(q) => q.date} link={(q) => `/products/${q.productId}?tab=quotes`}
        columns={[
          { label: 'Quotation', get: (q) => q.code }, { label: 'Date', get: (q) => q.date, type: 'date' }, { label: 'Supplier', get: (q) => sname(db, q.supplierId) }, { label: 'Product', get: (q) => pname(db, q.productId) },
          { label: 'Total', get: (q) => quoteCalc(q).total, type: 'money' }, { label: 'Price', get: (q) => q.validUntil >= today() ? 'Valid' : 'Historical', type: 'status' },
        ]}
        filters={[{ key: 'supplier', label: 'Supplier', get: (q) => sname(db, q.supplierId) }, { key: 'price', label: 'Price', get: (q) => q.validUntil >= today() ? 'Valid' : 'Historical' }]}
        actions={(q) => <>
          <button className="icon-btn" title="Reuse as starting point" aria-label="Reuse" onClick={() => setEdit(reuse(q, {}))}><History size={15} /></button>
          <button className="icon-btn" title="Edit" aria-label="Edit" onClick={() => setEdit({ ...q, gstRate: String(q.gstRate) })}><Pencil size={15} /></button>
          <button className="icon-btn" title="Delete" aria-label="Delete" onClick={() => remove('supplierQuotes', q.id, 'supplier quotation')}><Trash2 size={15} /></button>
        </>} />
      {edit && <SupplierQuoteModal initial={edit} onClose={() => setEdit(null)} />}
    </>
  )
}

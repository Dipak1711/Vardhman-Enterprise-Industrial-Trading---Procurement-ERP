/** Supplier quotations, side-by-side rate comparison and the costing calculator. */
import { useState } from 'react'
import { Navigate, useParams, useSearchParams } from 'react-router-dom'
import { Check, History, Paperclip, Pencil, Plus, Trash2 } from 'lucide-react'
import type { DB, SupplierQuote } from '../data/types'
import * as A from '../domain/actions'
import { addDays, costingCalc, fmtDate, inr, PAYMENT_TERMS, quoteCalc, today } from '../domain/calc'
import { useApp } from '../app/store'
import { Button, Card, Empty, PageHeader, RLink } from '../ui/ui'
import { DataTable } from '../ui/table'
import { FormFields, FormModal, useForm, type Field, type Values } from '../ui/form'
import { DocButton } from '../ui/documents'
import { GST_RATES, productOptions } from '../ui/lines'
import { cname, pname, sname, supplierOptions, useRemove } from './common'

export function SupplierQuoteModal({ initial, onClose }: { initial: Values; onClose: () => void }) {
  const { db, run } = useApp()
  const fields: Field[] = [
    { key: 'supplierId', label: 'Supplier', type: 'search', required: true, options: supplierOptions(db), section: 'Quotation', fill: (v) => { const s = A.byId(db.suppliers, v); return s ? { paymentTerms: s.paymentTerms } : {} } },
    { key: 'ref', label: 'Supplier quotation reference', section: 'Quotation' },
    { key: 'date', label: 'Quotation date', type: 'date', required: true, section: 'Quotation' },
    { key: 'validUntil', label: 'Valid until', type: 'date', required: true, section: 'Quotation' },
    { key: 'inquiryId', label: 'For inquiry (optional)', type: 'search', section: 'Product', options: db.inquiries.map((i) => ({ value: i.id, label: `${i.code} — ${cname(db, i.customerId)}` })), fill: () => ({ inquiryItemId: '', productId: '' }) },
    { key: 'inquiryItemId', label: 'Inquiry product', type: 'select', required: true, section: 'Product', show: (v) => !!v.inquiryId, options: (v) => (A.byId(db.inquiries, v.inquiryId)?.items || []).map((i) => ({ value: i.id, label: `${pname(db, i.productId)} (${i.qty} ${i.unit})` })),
      fill: (x, v) => { const i = A.byId(db.inquiries, v.inquiryId)?.items.find((y) => y.id === x); return i ? { productId: i.productId, qty: i.qty, gstRate: String(A.byId(db.products, i.productId)!.gstRate) } : {} } },
    { key: 'productId', label: 'Product', type: 'search', required: true, section: 'Product', span: true, show: (v) => !v.inquiryId, options: productOptions(db), fill: (x) => ({ gstRate: String(A.byId(db.products, x)!.gstRate) }) },
    { key: 'qty', label: 'Quantity', type: 'number', required: true, section: 'Price' },
    { key: 'unitRate', label: 'Unit rate (₹)', type: 'number', required: true, section: 'Price' },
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
  return <FormModal wide title={initial.id ? `Edit ${initial.code}` : 'Add supplier quotation'} fields={fields} initial={initial} onClose={onClose}
    intro={(v) => {
      const n = (k: string) => Number(v[k]) || 0
      const a = quoteCalc({ qty: n('qty'), unitRate: n('unitRate'), discountPct: n('discountPct'), gstRate: n('gstRate'), freight: n('freight'), packing: n('packing'), other: n('other') })
      return <>
        {v.copiedFromId && <div className="note warn">Started from a historical quotation. Confirm the current price with the supplier before saving. The old record is not changed.</div>}
        <div className="note">Landed cost <b>{inr(a.landed)}</b> ({inr(a.unitLanded)} per unit) · GST {inr(a.gst)} · Total <b>{inr(a.total)}</b></div>
      </>
    }}
    onSubmit={(v) => {
      const num = (k: string) => Number(v[k]) || 0
      return !!run((d) => A.saveSupplierQuote(d, {
        ...v, id: v.id || A.uid(), code: v.code || '', inquiryId: v.inquiryId || undefined, inquiryItemId: v.inquiryId ? v.inquiryItemId : undefined,
        qty: num('qty'), unitRate: num('unitRate'), discountPct: num('discountPct'), gstRate: num('gstRate'), freight: num('freight'), packing: num('packing'), other: num('other'), deliveryDays: num('deliveryDays'),
      } as SupplierQuote), 'Supplier quotation saved')
    }} />
}

export const blankQuote = (over: Values = {}): Values => ({ supplierId: '', ref: '', date: today(), validUntil: addDays(today(), 15), inquiryId: '', inquiryItemId: '', productId: '', qty: '', unitRate: '', discountPct: 0, gstRate: '18', freight: 0, packing: 0, other: 0, deliveryDays: 7, paymentTerms: '30 Days', remarks: '', attachments: [], ...over })
/** A new record pre-filled from an old one; dates and validity are reset so the old price is never assumed current. */
const reuse = (q: SupplierQuote, over: Values) => blankQuote({ ...q, id: undefined, code: undefined, date: today(), validUntil: '', ref: '', attachments: [], gstRate: String(q.gstRate), copiedFromId: q.id, inquiryId: '', inquiryItemId: '', ...over })

/** Suppliers who were asked for a rate on a live inquiry and have not replied. */
export const pendingEnquiries = (db: DB) => db.enquiries.filter((e) => {
  const inq = A.byId(db.inquiries, e.inquiryId)
  return inq && !['Rejected', 'Converted to Order'].includes(inq.status) && !db.supplierQuotes.some((q) => q.inquiryId === e.inquiryId && q.supplierId === e.supplierId)
})

export function SupplierQuotes() {
  const { db } = useApp()
  const remove = useRemove()
  const [params] = useSearchParams()
  const [edit, setEdit] = useState<Values | null>(params.get('new') ? blankQuote() : null)
  const rows = [...db.supplierQuotes].sort((a, b) => b.date.localeCompare(a.date) || b.code.localeCompare(a.code))
  return (
    <>
      <PageHeader title="Supplier Quotations" subtitle="Every rate received, preserved for future reference" actions={<Button variant="primary" icon={<Plus size={15} />} onClick={() => setEdit(blankQuote())}>Add quotation</Button>} />
      {params.get('pending') && <Card title="Awaiting supplier reply" flush action={<RLink to="/supplier-quotes">Hide</RLink>}>
        {pendingEnquiries(db).length ? <div className="table-scroll"><table><thead><tr><th>Enquiry</th><th>Supplier</th><th>Inquiry</th><th>Asked on</th></tr></thead><tbody>
          {pendingEnquiries(db).map((e) => <tr key={e.id}><td>{e.code}</td><td><RLink to={`/suppliers/${e.supplierId}`}>{sname(db, e.supplierId)}</RLink></td><td><RLink to={`/inquiries/${e.inquiryId}?tab=enquiries`}>{A.byId(db.inquiries, e.inquiryId)?.code}</RLink></td><td>{fmtDate(e.date)}</td></tr>)}
        </tbody></table></div> : <Empty text="Every supplier has replied." />}
      </Card>}
      <DataTable name="supplier-quotations" rows={rows} date={(q) => q.date} link={(q) => q.inquiryId ? `/inquiries/${q.inquiryId}?tab=comparison&item=${q.inquiryItemId}` : `/products/${q.productId}`}
        columns={[
          { label: 'Quotation', get: (q) => q.code }, { label: 'Date', get: (q) => q.date, type: 'date' }, { label: 'Supplier', get: (q) => sname(db, q.supplierId) }, { label: 'Product', get: (q) => pname(db, q.productId) },
          { label: 'Inquiry', hide: true, get: (q) => A.byId(db.inquiries, q.inquiryId)?.code || '' }, { label: 'Qty', hide: true, get: (q) => q.qty, type: 'number' }, { label: 'Rate', get: (q) => q.unitRate, type: 'money' },
          { label: 'Total', get: (q) => quoteCalc(q).total, type: 'money' }, { label: 'Price', get: (q) => q.validUntil >= today() ? 'Valid' : 'Historical', type: 'status' },
        ]}
        filters={[{ key: 'supplier', label: 'Supplier', get: (q) => sname(db, q.supplierId) }, { key: 'price', label: 'Price', get: (q) => q.validUntil >= today() ? 'Valid' : 'Historical' }]}
        actions={(q) => <>
          <button className="icon-btn" title="Reuse as starting point" aria-label="Reuse" onClick={() => setEdit(reuse(q, {}))}><History size={15} /></button>
          <button className="icon-btn" title="Edit" aria-label="Edit" onClick={() => setEdit({ ...q, gstRate: String(q.gstRate), inquiryId: q.inquiryId || '' })}><Pencil size={15} /></button>
          <button className="icon-btn" title="Delete" aria-label="Delete" onClick={() => remove('supplierQuotes', q.id, 'supplier quotation')}><Trash2 size={15} /></button>
        </>} />
      {edit && <SupplierQuoteModal initial={edit} onClose={() => setEdit(null)} />}
    </>
  )
}

export function CompareList() {
  const { db } = useApp()
  const state = (id: string) => {
    const inq = A.byId(db.inquiries, id)!
    const costed = inq.items.filter((i) => db.costings.some((c) => c.inquiryItemId === i.id)).length
    return costed === inq.items.length ? 'Completed' : db.supplierQuotes.some((q) => q.inquiryId === id) ? 'In progress' : 'Pending'
  }
  return (
    <>
      <PageHeader title="Rate Comparison" subtitle="Step 1: choose a customer inquiry. Then compare suppliers product by product." />
      <DataTable name="rate-comparisons" rows={db.inquiries} link={(i) => `/inquiries/${i.id}?tab=comparison`}
        columns={[
          { label: 'Inquiry', get: (i) => i.code }, { label: 'Date', get: (i) => i.date, type: 'date' }, { label: 'Customer', get: (i) => cname(db, i.customerId) },
          { label: 'Products', get: (i) => i.items.map((x) => pname(db, x.productId)).join(', ') },
          { label: 'Supplier quotes', get: (i) => db.supplierQuotes.filter((q) => q.inquiryId === i.id).length, type: 'number' },
          { label: 'Comparison', get: (i) => state(i.id), type: 'status' },
        ]}
        filters={[{ key: 'comparison', label: 'Comparison', get: (i) => state(i.id) }]} />
    </>
  )
}

/** Old /compare/:id links open the comparison tab of the inquiry. */
export function ComparePage() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const item = params.get('item')
  return <Navigate to={`/inquiries/${id}?tab=comparison${item ? `&item=${item}` : ''}`} replace />
}

export function ComparisonPanel({ inquiryId }: { inquiryId: string }) {
  const { db } = useApp()
  const [params, setParams] = useSearchParams()
  const inq = A.byId(db.inquiries, inquiryId)!
  const item = inq.items.find((i) => i.id === params.get('item')) || inq.items[0]
  return (
    <>
      <div className="pill-bar">
        {inq.items.map((i) => (
          <button key={i.id} className={i.id === item.id ? 'on' : ''} onClick={() => setParams({ tab: 'comparison', item: i.id }, { replace: true })}>
            {pname(db, i.productId)}{db.costings.some((c) => c.inquiryItemId === i.id) && <Check size={13} />}
          </button>
        ))}
        <div className="grow" />
        <DocButton kind="comparison" id={inq.id} label="Comparison sheet" small />
      </div>
      <ItemComparison key={item.id} inquiryId={inq.id} itemId={item.id} />
    </>
  )
}

function ItemComparison({ inquiryId, itemId }: { inquiryId: string; itemId: string }) {
  const { db, run, toast } = useApp()
  const remove = useRemove()
  const inq = A.byId(db.inquiries, inquiryId)!
  const item = inq.items.find((i) => i.id === itemId)!
  const saved = db.costings.find((c) => c.inquiryItemId === itemId)
  const quotes = db.supplierQuotes.filter((q) => q.inquiryItemId === itemId)
  const history = db.supplierQuotes.filter((q) => q.productId === item.productId && q.inquiryItemId !== itemId).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8)
  const [selected, setSelected] = useState(saved?.quoteId || '')
  const [edit, setEdit] = useState<Values | null>(null)
  const [sortBy, setSortBy] = useState<'landed' | 'days' | 'rating'>('landed')
  const fields: Field[] = [
    { key: 'processingCost', label: 'Processing cost (₹)', type: 'number' },
    { key: 'otherExpense', label: 'Other expenses (₹)', type: 'number' },
    { key: 'marginPct', label: 'Profit margin (%)', type: 'number' },
    { key: 'customerDiscountPct', label: 'Discount to customer (%)', type: 'number' },
    { key: 'reason', label: 'Why this supplier? (quality, delivery, terms)', type: 'textarea' },
  ]
  const form = useForm(fields, saved ? { ...saved } : { processingCost: 0, otherExpense: 0, marginPct: db.settings.defaultMarginPct, customerDiscountPct: 0, reason: '' })
  const n = (k: string) => Number(form.values[k]) || 0
  const rating = (s: string) => A.byId(db.suppliers, s)?.rating || 0
  const lowest = Math.min(...quotes.map((q) => quoteCalc(q).unitLanded))
  const fastest = Math.min(...quotes.map((q) => q.deliveryDays))
  const sorted = [...quotes].sort((a, b) => sortBy === 'days' ? a.deliveryDays - b.deliveryDays : sortBy === 'rating' ? rating(b.supplierId) - rating(a.supplierId) : quoteCalc(a).unitLanded - quoteCalc(b).unitLanded)

  const chosen = quotes.find((q) => q.id === selected)
  let calc: ReturnType<typeof costingCalc> | null = null
  let parts: { basic: number; discount: number; freight: number; packing: number; otherCharges: number; gst: number } | null = null
  if (chosen) {
    const a = quoteCalc(chosen), k = item.qty / chosen.qty
    parts = { basic: a.basic * k, discount: a.discount * k, freight: chosen.freight, packing: chosen.packing, otherCharges: chosen.other, gst: a.gst * k }
    calc = costingCalc({ ...parts, qty: item.qty, processingCost: n('processingCost'), otherExpense: n('otherExpense'), marginPct: n('marginPct'), customerDiscountPct: n('customerDiscountPct') })
  }
  const gstRate = A.byId(db.products, item.productId)?.gstRate ?? 18
  const save = () => {
    if (!chosen) return toast('Select a supplier first.', true)
    if (!form.check()) return
    run((d) => A.saveCosting(d, { inquiryId, inquiryItemId: itemId, quoteId: chosen.id, processingCost: n('processingCost'), otherExpense: n('otherExpense'), marginPct: n('marginPct'), customerDiscountPct: n('customerDiscountPct'), reason: form.values.reason }), 'Comparison sheet saved')
  }
  const stale = saved && (saved.quoteId !== selected || saved.qty !== item.qty || fields.some((f) => String(form.values[f.key]) !== String((saved as unknown as Values)[f.key])))

  return (
    <>
      <div className="note">Required: <b>{item.qty} {item.unit}</b> · {[item.specs, item.grade, item.size].filter(Boolean).join(' · ') || 'No specification entered'}. Lowest price is highlighted, but check specification, quality, delivery and payment terms before choosing.</div>
      <Card flush title={`${quotes.length} supplier quotation${quotes.length === 1 ? '' : 's'}`} action={<div className="actions">
        <select aria-label="Sort suppliers" value={sortBy} onChange={(e) => setSortBy(e.target.value as 'landed')}><option value="landed">Sort: landed cost</option><option value="days">Sort: delivery time</option><option value="rating">Sort: supplier rating</option></select>
        <Button small variant="primary" icon={<Plus size={14} />} onClick={() => setEdit(blankQuote({ inquiryId, inquiryItemId: itemId, productId: item.productId, qty: item.qty, gstRate: String(gstRate) }))}>Add supplier quotation</Button>
      </div>}>
        {quotes.length ? <div className="table-scroll"><table className="compare">
          <thead><tr><th>Select</th><th>Supplier</th><th className="num">Basic rate / discount</th><th className="num">Freight / other</th><th className="num">Landed cost</th><th className="num">GST / total</th><th>Delivery</th><th>Payment / validity</th><th /></tr></thead>
          <tbody>{sorted.map((q) => {
            const a = quoteCalc(q), best = a.unitLanded === lowest
            return <tr key={q.id} className={`${q.id === selected ? 'picked' : ''} ${best ? 'best' : ''}`}>
              <td><input type="radio" name="supplier" aria-label={`Select ${sname(db, q.supplierId)}`} checked={q.id === selected} onChange={() => setSelected(q.id)} /></td>
              <td><RLink to={`/suppliers/${q.supplierId}`}>{sname(db, q.supplierId)}</RLink><small>★ {rating(q.supplierId)} · {q.ref || q.code}{q.remarks && ` · ${q.remarks}`}</small>
                {q.attachments.map((f) => <a key={f.name} href={f.data} download={f.name}><Paperclip size={12} />{f.name}</a>)}</td>
              <td className="num">{inr(q.unitRate)}<small>× {q.qty} · less {q.discountPct}%</small></td>
              <td className="num">{inr(q.freight)}<small>{inr(q.packing + q.other)} other</small></td>
              <td className="num landed"><b>{inr(a.landed)}</b><small>{inr(a.unitLanded)}/unit</small>{best && <span className="badge green">Lowest</span>}</td>
              <td className="num">{inr(a.total)}<small>GST {q.gstRate}% · {inr(a.gst)}</small></td>
              <td>{q.deliveryDays} days{q.deliveryDays === fastest && <small className="good">Fastest</small>}</td>
              <td>{q.paymentTerms}<small>till {fmtDate(q.validUntil)}</small>{q.validUntil < today() && <span className="badge red">Expired</span>}</td>
              <td><div className="row-actions">
                <button className="icon-btn" aria-label="Edit" onClick={() => setEdit({ ...q, gstRate: String(q.gstRate) })}><Pencil size={14} /></button>
                <button className="icon-btn" aria-label="Delete" onClick={() => remove('supplierQuotes', q.id, 'supplier quotation')}><Trash2 size={14} /></button>
              </div></td>
            </tr>
          })}</tbody>
        </table></div> : <Empty text="No supplier quotations for this product yet. Add 4–7 to compare." />}
      </Card>

      <div className="split">
        <Card title="Costing calculator">
          <FormFields fields={fields} values={form.values} errors={form.errors} set={form.set} />
          <div className="actions"><Button variant="primary" onClick={save}>Save comparison sheet</Button>{saved && <span className="muted">{saved.code} saved {fmtDate(saved.date)}{stale ? ' · unsaved changes' : ''}</span>}</div>
        </Card>
        <Card title="Calculation">
          {calc && parts && chosen ? <div className="totals wide">
            <div><span>Supplier basic cost ({item.qty} {item.unit})</span><b>{inr(parts.basic)}</b></div>
            <div><span>Less: supplier discount</span><b>− {inr(parts.discount)}</b></div>
            <div><span>Freight</span><b>{inr(parts.freight)}</b></div>
            <div><span>Packing</span><b>{inr(parts.packing)}</b></div>
            <div><span>Other supplier charges</span><b>{inr(parts.otherCharges)}</b></div>
            <div><span>Processing cost</span><b>{inr(n('processingCost'))}</b></div>
            <div><span>Other expenses</span><b>{inr(n('otherExpense'))}</b></div>
            <div className="sub"><span>Total landed cost</span><b>{inr(calc.landed)}</b></div>
            <div><span>Profit margin ({n('marginPct')}% on cost)</span><b>{inr(calc.selling - calc.landed)}</b></div>
            <div><span>Selling price</span><b>{inr(calc.selling)}</b></div>
            <div><span>Discount to customer ({n('customerDiscountPct')}%)</span><b>− {inr(calc.customerDiscount)}</b></div>
            <div><span>GST on sale ({gstRate}%)</span><b>{inr(calc.final * gstRate / 100)}</b></div>
            <div className="grand"><span>Final quotation value</span><b>{inr(calc.final * (1 + gstRate / 100))}</b></div>
            <div className={calc.profit < 0 ? 'bad' : 'profit'}><span>Expected profit · {inr(calc.final / item.qty)} per {item.unit}</span><b>{inr(calc.profit)}</b></div>
            <small className="muted">Supplier GST of {inr(parts.gst)} is treated as input credit and is not part of cost.</small>
          </div> : <Empty text="Select a supplier in the table to see the costing." />}
        </Card>
      </div>

      {history.length > 0 && <Card title="Historical rates for this product" flush>
        <div className="note warn flat">These are past prices. Confirm with the supplier before using them.</div>
        <div className="table-scroll"><table><thead><tr><th>Date</th><th>Supplier</th><th>Inquiry</th><th className="num">Qty</th><th className="num">Rate</th><th className="num">Landed / unit</th><th /></tr></thead>
          <tbody>{history.map((q) => <tr key={q.id}><td>{fmtDate(q.date)}</td><td>{sname(db, q.supplierId)}</td><td>{A.byId(db.inquiries, q.inquiryId)?.code || '—'}</td><td className="num">{q.qty}</td><td className="num">{inr(q.unitRate)}</td><td className="num">{inr(quoteCalc(q).unitLanded)}</td>
            <td className="num"><Button small icon={<History size={13} />} onClick={() => setEdit(reuse(q, { inquiryId, inquiryItemId: itemId, qty: item.qty }))}>Reuse</Button></td></tr>)}</tbody>
        </table></div>
      </Card>}
      {edit && <SupplierQuoteModal initial={edit} onClose={() => setEdit(null)} />}
    </>
  )
}

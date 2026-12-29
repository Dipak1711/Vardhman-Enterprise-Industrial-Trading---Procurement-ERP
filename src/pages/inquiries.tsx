/** Inquiry / RFQ management. */
import { useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowRight, Check, Copy, FileText, Pencil, Plus, Scale, Send, Trash2 } from 'lucide-react'
import type { Inquiry, InquiryItem } from '../data/types'
import * as A from '../domain/actions'
import { addDays, costingCalc, fmtDate, inr, quoteCalc, today } from '../domain/calc'
import { useApp } from '../app/store'
import { Badge, Button, Card, Empty, Info, NextStep, PageHeader, RLink, SearchSelect, Tabs } from '../ui/ui'
import { DataTable } from '../ui/table'
import { FileInput, FormFields, FormModal, useForm, type Field, type Values } from '../ui/form'
import { DocButton } from '../ui/documents'
import { productOptions } from '../ui/lines'
import { blankQuote, ComparisonPanel, SupplierQuoteModal } from './compare'
import { QuotationDetail, QuotationEditor } from './sales'
import { cname, customerOptions, ename, INQUIRY_STATUSES, pname, PRIORITIES, salesOptions, saveMaster, sname, supplierOptions, UNITS, useRemove } from './common'
import { blankProduct, NotFound, productFields, productValues, Similar, similarProducts } from './masters'

export function Inquiries() {
  const { db } = useApp()
  const tags = (i: Inquiry) => ['Costing in Progress', 'Supplier Enquiry', 'Quotation Ready', 'New', 'Under Review'].includes(i.status) ? 'Quotation pending' : 'Other'
  return (
    <>
      <PageHeader title="Inquiries / RFQs" subtitle="Every customer requirement, from receipt to order" actions={<Link className="btn primary" to="/inquiries/new"><Plus size={15} />New inquiry</Link>} />
      <DataTable name="inquiries" rows={db.inquiries} link={(i) => `/inquiries/${i.id}`} date={(i) => i.date}
        searchText={(i) => i.items.map((x) => `${pname(db, x.productId)} ${x.model} ${x.specs}`).join(' ')}
        columns={[
          { label: 'Inquiry', get: (i) => i.code }, { label: 'Date', get: (i) => i.date, type: 'date' }, { label: 'Customer', get: (i) => cname(db, i.customerId) }, { label: 'RFQ ref', hide: true, get: (i) => i.rfqRef },
          { label: 'Products', get: (i) => i.items.length, type: 'number' }, { label: 'Required by', get: (i) => i.requiredDate, type: 'date' }, { label: 'Salesperson', hide: true, get: (i) => ename(db, i.salesId) },
          { label: 'Priority', get: (i) => i.priority, type: 'status' }, { label: 'Status', get: (i) => i.status, type: 'status' },
        ]}
        filters={[{ key: 'status', label: 'Status', get: (i) => i.status, options: INQUIRY_STATUSES }, { key: 'stage', label: 'Stage', get: tags }, { key: 'customer', label: 'Customer', get: (i) => cname(db, i.customerId) }, { key: 'priority', label: 'Priority', get: (i) => i.priority }]} />
    </>
  )
}

const blankItem = (): InquiryItem => ({ id: A.uid(), productId: '', brand: '', manufacturer: '', model: '', specs: '', grade: '', size: '', unit: 'Nos', qty: 1, requiredDate: '', targetPrice: 0, remarks: '' })

/** What we already know about a product, shown while entering a new inquiry. */
function ProductHistoryHint({ productId }: { productId: string }) {
  const { db, cost } = useApp()
  if (!productId) return null
  const q = db.supplierQuotes.filter((x) => x.productId === productId).sort((a, b) => b.date.localeCompare(a.date))[0]
  const cq = db.quotations.filter((x) => x.items.some((l) => l.productId === productId)).sort((a, b) => b.date.localeCompare(a.date))[0]
  const similar = similarProducts(db, A.byId(db.products, productId)!)
  if (!q && !cq && !similar.length) return <div className="hint-row">No history for this product yet.</div>
  return (
    <div className="hint-row">
      <b>History:</b>
      {cost && q && <span>Supplier rate {inr(q.unitRate)} from {sname(db, q.supplierId)} on {fmtDate(q.date)} <Badge status="Historical — confirm before use" /></span>}
      {cq && <span>Last quoted {inr(cq.items.find((l) => l.productId === productId)!.rate)} in <a href={`#/quotations/${cq.id}`} target="_blank" rel="noreferrer">{cq.code}</a></span>}
      <a href={`#/products/${productId}`} target="_blank" rel="noreferrer">Full history</a>
      {similar.length > 0 && <span>Similar: {similar.map((p) => <a key={p.id} href={`#/products/${p.id}`} target="_blank" rel="noreferrer">{p.name}</a>)}</span>}
    </div>
  )
}

export function InquiryEditor() {
  const { db, run, user, toast } = useApp()
  const { id } = useParams()
  const [params] = useSearchParams()
  const nav = useNavigate()
  const existing = A.byId(db.inquiries, id)
  const startCustomer = A.byId(db.customers, params.get('customer') || '')

  const fields: Field[] = [
    { key: 'customerId', label: 'Customer', type: 'search', required: true, section: 'Customer', options: customerOptions(db), fill: (v) => { const c = A.byId(db.customers, v); return c ? { contact: c.contact, salesId: c.salesId } : {} } },
    { key: 'contact', label: 'Contact person', required: true, section: 'Customer', hint: 'Filled from the customer' },
    { key: 'rfqRef', label: 'Customer RFQ reference', section: 'Customer' },
    { key: 'source', label: 'Inquiry source', type: 'select', options: ['Email', 'Phone', 'WhatsApp', 'Website', 'Visit', 'Tender Portal'], required: true, section: 'Customer' },
    { key: 'date', label: 'Inquiry date', type: 'date', required: true, section: 'Handling' },
    { key: 'requiredDate', label: 'Required delivery date', type: 'date', section: 'Handling' },
    { key: 'salesId', label: 'Assigned salesperson', type: 'select', options: salesOptions(db), required: true, section: 'Handling' },
    { key: 'priority', label: 'Priority', type: 'select', options: PRIORITIES, required: true, section: 'Handling' },
    { key: 'status', label: 'Status', type: 'select', options: INQUIRY_STATUSES, required: true, section: 'Handling' },
    { key: 'remarks', label: 'Remarks', type: 'textarea', section: 'Handling' },
  ]
  const form = useForm(fields, existing ? { ...existing } : {
    customerId: startCustomer?.id || '', contact: startCustomer?.contact || '', rfqRef: '', source: 'Email', date: today(), requiredDate: addDays(today(), 21),
    salesId: startCustomer?.salesId || (user?.role === 'Sales' ? user.id : ''), priority: 'Medium', status: 'New', remarks: '', attachments: [], items: [], history: [], code: '', leadId: params.get('lead') || undefined,
  })
  const [items, setItems] = useState<InquiryItem[]>(() => existing ? structuredClone(existing.items) : [blankItem()])
  const [newProductFor, setNewProductFor] = useState<string | null>(null)
  if (id && !existing) return <NotFound />

  const patch = (rowId: string, p: Partial<InquiryItem>) => setItems((list) => list.map((i) => i.id === rowId ? { ...i, ...p } : i))
  const choose = (rowId: string, productId: string, product?: { brand: string; manufacturer: string; model: string; specs: string; grade: string; dimensions: string; unit: string }) => {
    const p = product || A.byId(db.products, productId)!
    patch(rowId, { productId, brand: p.brand, manufacturer: p.manufacturer, model: p.model, specs: p.specs, grade: p.grade, size: p.dimensions, unit: p.unit })
  }
  const save = (next: boolean) => {
    if (!form.check()) return toast('Please correct the highlighted fields.', true)
    const rec = { ...form.values, id: existing?.id || A.uid(), items } as unknown as Inquiry
    const r = run((d) => A.saveInquiry(d, rec), 'Inquiry saved')
    if (r) nav(`/inquiries/${r.value}${next ? '?tab=enquiries' : ''}`, { replace: true })
  }
  const text = (row: InquiryItem, k: 'brand' | 'manufacturer' | 'model' | 'specs' | 'grade' | 'size' | 'remarks', label: string, span?: boolean) => (
    <div className={`field ${span ? 'span' : ''}`}><label>{label}</label><input value={row[k]} onChange={(e) => patch(row.id, { [k]: e.target.value })} /></div>
  )

  return (
    <>
      <PageHeader title={existing ? `Edit ${existing.code}` : 'New inquiry'} subtitle={existing ? undefined : 'The inquiry number is generated when you save'} />
      <Card>
        <FormFields fields={fields} values={form.values} errors={form.errors} set={form.set} />
        <fieldset><legend>Customer RFQ attachment</legend><FileInput value={form.values.attachments} onChange={(v) => form.set({ attachments: v })} /></fieldset>
      </Card>
      <Card title={`Products (${items.length})`}>
        {items.map((row, n) => (
          <div className="item-card" key={row.id}>
            <div className="item-head"><b>Product {n + 1}</b><div className="grow" />
              <button className="icon-btn" aria-label="Duplicate row" title="Duplicate" onClick={() => setItems([...items, { ...row, id: A.uid() }])}><Copy size={15} /></button>
              <button className="icon-btn" aria-label="Remove row" title="Remove" onClick={() => setItems(items.filter((x) => x.id !== row.id))}><Trash2 size={15} /></button>
            </div>
            <div className="form-grid four">
              <div className="field span2"><label>Product <b>*</b></label><SearchSelect value={row.productId} options={productOptions(db)} placeholder="Search name, code, part no, brand, spec…" onChange={(v) => choose(row.id, v)} />
                <button type="button" className="link" onClick={() => setNewProductFor(row.id)}>+ Product not in the list</button></div>
              <div className="field"><label>Quantity <b>*</b></label><input type="number" min={0} step="any" value={row.qty || ''} onChange={(e) => patch(row.id, { qty: Number(e.target.value) })} /></div>
              <div className="field"><label>Unit</label><select value={row.unit} onChange={(e) => patch(row.id, { unit: e.target.value })}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select></div>
              <div className="field"><label>Product code</label><input readOnly value={A.byId(db.products, row.productId)?.code || ''} /></div>
              <div className="field"><label>Required by</label><input type="date" value={row.requiredDate} onChange={(e) => patch(row.id, { requiredDate: e.target.value })} /></div>
              <div className="field"><label>Target price (₹/unit)</label><input type="number" min={0} step="any" value={row.targetPrice || ''} onChange={(e) => patch(row.id, { targetPrice: Number(e.target.value) })} /></div>
              {text(row, 'remarks', 'Remarks')}
            </div>
            <ProductHistoryHint productId={row.productId} />
            <details><summary>Specifications</summary><div className="form-grid four">
              {text(row, 'brand', 'Brand')}{text(row, 'manufacturer', 'Manufacturer')}{text(row, 'model', 'Model / part number')}{text(row, 'grade', 'Material grade')}{text(row, 'size', 'Size / dimensions')}{text(row, 'specs', 'Technical specifications', true)}
            </div></details>
          </div>
        ))}
        <Button icon={<Plus size={14} />} onClick={() => setItems([...items, blankItem()])}>Add product</Button>
      </Card>
      <div className="sticky-actions">
        <Button onClick={() => nav(-1)}>Cancel</Button>
        <Button onClick={() => save(false)}>Save</Button>
        <Button variant="primary" onClick={() => save(true)}>Save & continue to suppliers</Button>
      </div>
      {newProductFor && <FormModal title="Add new product" wide fields={productFields(db)} initial={blankProduct()} intro={(v) => <Similar db={db} v={v} />} onClose={() => setNewProductFor(null)}
        onSubmit={(v) => {
          const r = run((d) => saveMaster(d, 'products', productValues(v), 'PRD', 'name'), 'Product added')
          if (r) choose(newProductFor, r.value, v as never)
          return !!r
        }} />}
    </>
  )
}

export function InquiryDetail() {
  const { db, run, can, cost } = useApp()
  const { id } = useParams()
  const [params, setParams] = useSearchParams()
  const nav = useNavigate()
  const remove = useRemove()
  const [enquire, setEnquire] = useState(false)
  const [quote, setQuote] = useState<Values | null>(null)
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState('')
  const inq = A.byId(db.inquiries, id)
  if (!inq) return <NotFound />
  const enquiries = db.enquiries.filter((e) => e.inquiryId === inq.id)
  const quotes = db.supplierQuotes.filter((q) => q.inquiryId === inq.id)
  const costed = inq.items.filter((i) => db.costings.some((c) => c.inquiryItemId === i.id))
  const quotations = db.quotations.filter((q) => q.inquiryId === inq.id).sort((a, b) => b.revision - a.revision || b.code.localeCompare(a.code))
  const current = quotations.find((q) => q.id === params.get('qt')) || quotations.find((q) => q.status !== 'Superseded') || quotations[0]
  const order = db.orders.find((o) => o.inquiryId === inq.id && !o.cancelled)
  const sales = can('quotations'), buying = can('compare')
  const go = (tab: string, extra: Record<string, string> = {}) => { setParams({ tab, ...extra }, { replace: true }); setEditing('') }
  const addQuote = () => {
    const item = [...inq.items].sort((a, b) => quotes.filter((q) => q.inquiryItemId === a.id).length - quotes.filter((q) => q.inquiryItemId === b.id).length)[0]
    setQuote(blankQuote({ inquiryId: inq.id, inquiryItemId: item.id, productId: item.productId, qty: item.qty, gstRate: String(A.byId(db.products, item.productId)?.gstRate ?? 18) }))
  }

  const step = ((): { title: string; text: string; action?: ReactNode; done?: boolean } => {
    const btn = (label: string, icon: ReactNode, onClick: () => void) => <Button variant="primary" icon={icon} onClick={onClick}>{label}</Button>
    if (order) return { title: 'Converted to sales order', text: `${order.code} now tracks purchase, delivery and payment.`, done: true, action: can('orders') && <Link className="btn" to={`/orders/${order.id}`}>Open {order.code}</Link> }
    if (current?.status === 'Accepted') return { title: 'Create the sales order', text: `The customer accepted ${current.code}.`, action: sales && btn('Open quotation to convert', <ArrowRight size={14} />, () => go('quotation')) }
    if (current?.status === 'Submitted') return { title: 'Record the customer decision', text: `${current.code} is with the customer.`, action: sales && btn('Accept or reject', <ArrowRight size={14} />, () => go('quotation')) }
    if (current?.status === 'Draft') return { title: 'Submit the quotation', text: `${current.code} is still a draft.`, action: sales && btn('Review and submit', <Send size={14} />, () => go('quotation')) }
    if (current?.status === 'Rejected') return { title: 'Quotation rejected', text: 'Revise it if the customer wants a new offer.', action: sales && btn('Open quotation', <ArrowRight size={14} />, () => go('quotation')) }
    if (!quotes.length && !enquiries.length) return { title: 'Ask suppliers for rates', text: 'Send the enquiry to 4–7 suppliers.', action: (buying || sales) && btn('Create supplier enquiries', <Send size={14} />, () => setEnquire(true)) }
    if (!quotes.length) return { title: 'Enter supplier quotations', text: `${enquiries.length} supplier(s) were asked. Record their rates as they arrive.`, action: buying && btn('Add supplier quotation', <Plus size={14} />, addQuote) }
    const next = inq.items.find((i) => !costed.includes(i))
    if (next) return { title: 'Compare rates and set the selling price', text: `${costed.length} of ${inq.items.length} product(s) costed. Next: ${pname(db, next.productId)}.`, action: buying && btn('Compare rates', <Scale size={14} />, () => go('comparison', { item: next.id })) }
    return { title: 'Create the customer quotation', text: 'All products are costed.', action: sales && btn('Create customer quotation', <FileText size={14} />, () => go('quotation')) }
  })()

  const stages: [string, boolean, string, boolean][] = [
    ['Products', true, 'products', true], ['Supplier enquiries', enquiries.length > 0 || quotes.length > 0, 'enquiries', true], ['Supplier rates', quotes.length > 0, 'quotes', cost],
    ['Comparison', costed.length === inq.items.length, 'comparison', buying], ['Quotation', !!current && current.status !== 'Draft', 'quotation', sales], ['Sales order', !!order, 'overview', true],
  ]
  const productRows = (actions: boolean) => <div className="table-scroll"><table>
    <thead><tr><th>Product</th><th>Specification</th><th className="num">Quantity</th><th className="num">Target</th><th className="num">Supplier rates</th>{cost && <th className="num">Costed price</th>}{actions && buying && <th />}</tr></thead>
    <tbody>{inq.items.map((i) => {
      const c = db.costings.find((x) => x.inquiryItemId === i.id)
      return <tr key={i.id}><td><RLink to={`/products/${i.productId}`}>{pname(db, i.productId)}</RLink><small>{[i.brand, i.model].filter(Boolean).join(' ')}</small></td><td>{[i.specs, i.grade, i.size].filter(Boolean).join(' · ') || '—'}{i.remarks && <small>{i.remarks}</small>}</td>
        <td className="num">{i.qty} {i.unit}</td><td className="num">{i.targetPrice ? inr(i.targetPrice) : '—'}</td><td className="num">{quotes.filter((q) => q.inquiryItemId === i.id).length}</td>
        {cost && <td className="num">{c ? `${inr(costingCalc(c).final / c.qty)} / ${i.unit}` : '—'}</td>}
        {actions && buying && <td className="num"><Button small onClick={() => go('comparison', { item: i.id })}>Compare</Button></td>}</tr>
    })}</tbody></table></div>

  return (
    <>
      <PageHeader title={inq.code} status={inq.status} actions={<>
        {sales && !order && <Link className="btn" to={`/inquiries/${inq.id}/edit`}><Pencil size={14} />Edit</Link>}
        {sales && !quotes.length && !quotations.length && !enquiries.length && <Button variant="ghost" icon={<Trash2 size={14} />} onClick={() => remove('inquiries', inq.id, 'inquiry', () => nav('/inquiries'))}>Delete</Button>}
      </>} />
      <div className="summary">
        <div><span>Customer</span><b><RLink to={`/customers/${inq.customerId}`}>{cname(db, inq.customerId)}</RLink></b></div>
        <div><span>Inquiry date</span><b>{fmtDate(inq.date)}</b></div>
        <div><span>Assigned to</span><b>{ename(db, inq.salesId)}</b></div>
        <div><span>Priority</span><b><Badge status={inq.priority} /></b></div>
        <div><span>Status</span><b>{sales && !order ? <select aria-label="Change status" value={inq.status} onChange={(e) => {
          const status = e.target.value
          run((d) => { const x = A.byId(d.inquiries, inq.id)!; x.status = status; A.addHistory(x, `Status changed to ${status}`) }, `Status changed to ${status}`)
        }}>{INQUIRY_STATUSES.map((s) => <option key={s}>{s}</option>)}</select> : inq.status}</b></div>
      </div>
      <ol className="timeline card">{stages.map(([label, done, tab, allowed]) => <li key={label} className={done ? 'done' : ''}><button disabled={!allowed} onClick={() => go(tab)}><i>{done && <Check size={12} />}</i><b>{label}</b></button></li>)}</ol>
      <NextStep title={step.title} text={step.text} done={step.done}>{step.action}</NextStep>

      <Tabs tabs={[
        { key: 'overview', label: 'Overview', content: () => <>
          <Card title="Inquiry details"><Info items={[['Contact person', inq.contact], ['RFQ reference', inq.rfqRef], ['Source', inq.source], ['Required by', fmtDate(inq.requiredDate)], ['Remarks', inq.remarks]]} /></Card>
          <Card title="Products" flush>{productRows(false)}</Card>
        </> },
        { key: 'products', label: 'Products & Specifications', count: inq.items.length, content: () => <Card title="Required products" flush action={sales && !order && <Button small icon={<Plus size={13} />} onClick={() => setAdding(true)}>Add product</Button>}>{productRows(true)}</Card> },
        { key: 'enquiries', label: 'Supplier Enquiries', count: enquiries.length, content: () => <Card flush title="Requests for quotation" action={(buying || sales) && !order && <Button small icon={<Plus size={13} />} onClick={() => setEnquire(true)}>Add suppliers</Button>}>
          {enquiries.length ? <div className="table-scroll"><table><thead><tr><th>Enquiry</th><th>Supplier</th><th>Date</th><th>Reply</th><th className="num">Document</th></tr></thead><tbody>
            {enquiries.map((e) => <tr key={e.id}><td>{e.code}</td><td><RLink to={`/suppliers/${e.supplierId}`}>{sname(db, e.supplierId)}</RLink></td><td>{fmtDate(e.date)}</td><td><Badge status={quotes.some((q) => q.supplierId === e.supplierId) ? 'Received' : 'Pending'} /></td><td className="num"><DocButton kind="enquiry" id={e.id} small label="View RFQ" /></td></tr>)}
          </tbody></table></div> : <Empty text="No supplier enquiries yet. Add 4–7 suppliers to compare rates." />}
        </Card> },
        { key: 'quotes', label: 'Supplier Quotations', count: quotes.length, hidden: !cost, content: () => <>
          {buying && <div className="tab-actions"><Button variant="primary" icon={<Plus size={14} />} onClick={addQuote}>Add supplier quotation</Button><Button icon={<Scale size={14} />} disabled={!quotes.length} onClick={() => go('comparison')}>Open rate comparison</Button></div>}
          <DataTable name="inquiry-supplier-quotes" rows={quotes} empty="No supplier quotations yet."
            columns={[{ label: 'Supplier', get: (q) => sname(db, q.supplierId) }, { label: 'Product', get: (q) => pname(db, q.productId) }, { label: 'Quotation', get: (q) => q.code }, { label: 'Rate', get: (q) => q.unitRate, type: 'money' }, { label: 'Landed / unit', get: (q) => quoteCalc(q).unitLanded, type: 'money' }, { label: 'Delivery days', get: (q) => q.deliveryDays, type: 'number' }]}
            actions={(q) => buying ? <button className="icon-btn" aria-label="Edit" title="Edit" onClick={() => setQuote({ ...q, gstRate: String(q.gstRate) })}><Pencil size={15} /></button> : null} />
        </> },
        { key: 'comparison', label: 'Rate Comparison', hidden: !buying, content: () => <ComparisonPanel inquiryId={inq.id} /> },
        { key: 'quotation', label: 'Customer Quotation', count: quotations.length, hidden: !sales, content: () => !current
          ? <QuotationEditor inquiryId={inq.id} onDone={(qid) => go('quotation', qid ? { qt: qid } : {})} />
          : editing === current.id && current.status === 'Draft'
            ? <QuotationEditor quotationId={current.id} onDone={() => setEditing('')} />
            : <div className="embedded"><QuotationDetail quotationId={current.id} onSelect={(qid) => go('quotation', qid ? { qt: qid } : {})} onEdit={(qid) => { setParams({ tab: 'quotation', qt: qid }, { replace: true }); setEditing(qid) }} /></div> },
        { key: 'activity', label: 'Activity & Documents', count: inq.attachments.length, content: () => <div className="split">
          <Card title="Customer RFQ documents (up to 300 KB each)"><FileInput value={inq.attachments} onChange={(a) => run((d) => { const x = A.byId(d.inquiries, inq.id)!; x.attachments = a; A.addHistory(x, 'Attachments updated') }, 'Attachments updated')} /></Card>
          <Card title="History" flush><ul className="feed">{inq.history.map((h, n) => <li key={n}><div>{h.text}</div><small>{fmtDate(h.at)}</small></li>)}</ul></Card>
        </div> },
      ]} />

      {enquire && <FormModal title="Create supplier enquiry" submitLabel="Create enquiries" onClose={() => setEnquire(false)} wide
        intro={<div className="note">An RFQ document is prepared for each supplier for you to print or download. Nothing is emailed by this demo.</div>}
        fields={[{ key: 'supplierIds', label: 'Suppliers (usually 4–7)', type: 'multi', required: true, options: supplierOptions(db).filter((o) => !enquiries.some((e) => e.supplierId === o.value)) }]}
        initial={{ supplierIds: [...new Set(inq.items.flatMap((i) => A.byId(db.products, i.productId)?.preferredSupplierIds || []))].filter((s) => !enquiries.some((e) => e.supplierId === s)) } as Values}
        onSubmit={(v) => { const ok = !!run((d) => A.sendSupplierEnquiries(d, inq.id, v.supplierIds), 'Supplier enquiries created'); if (ok) go('enquiries'); return ok }} />}
      {quote && <SupplierQuoteModal initial={quote} onClose={() => setQuote(null)} />}
      {adding && <FormModal title="Add product to inquiry" onClose={() => setAdding(false)} initial={{ productId: '', qty: 1, requiredDate: inq.requiredDate, targetPrice: 0, specs: '', remarks: '' }}
        fields={[
          { key: 'productId', label: 'Product', type: 'search', required: true, span: true, options: productOptions(db), fill: (v) => ({ specs: A.byId(db.products, v)?.specs || '' }) },
          { key: 'qty', label: 'Quantity', type: 'number', required: true }, { key: 'requiredDate', label: 'Required by', type: 'date' }, { key: 'targetPrice', label: 'Target price (₹/unit)', type: 'number' },
          { key: 'specs', label: 'Technical specifications', type: 'textarea' }, { key: 'remarks', label: 'Remarks' },
        ]}
        intro={(v) => <ProductHistoryHint productId={v.productId} />}
        onSubmit={(v) => !!run((d) => {
          const x = structuredClone(A.byId(d.inquiries, inq.id)!), p = A.must(A.byId(d.products, v.productId), 'Product')
          x.items.push({ ...blankItem(), productId: p.id, brand: p.brand, manufacturer: p.manufacturer, model: p.model, specs: v.specs, grade: p.grade, size: p.dimensions, unit: p.unit, qty: Number(v.qty), requiredDate: v.requiredDate, targetPrice: Number(v.targetPrice) || 0, remarks: v.remarks })
          A.saveInquiry(d, x)
        }, 'Product added')} />}
    </>
  )
}

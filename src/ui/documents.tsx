/** A4 documents: one model, rendered to a printable HTML view and to a downloadable PDF. */
import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Download, Printer, X } from 'lucide-react'
import type { DB, Line, Settings } from '../data/types'
import { billInfo, costingCalc, docTotals, fmtDate, inr, invoiceInfo, lineAmounts, quoteCalc, today } from '../domain/calc'
import { byId } from '../domain/actions'
import { useApp } from '../app/store'
import { Button } from './ui'

export interface DocModel {
  title: string; number: string; settings: Settings; landscape?: boolean
  meta: [string, string][]
  parties: { title: string; lines: string[] }[]
  tables: { heading?: string; columns: string[]; rows: string[][]; numeric: number[] }[]
  totals?: [string, string][]
  notes?: string
  terms?: string
}

const party = (title: string, c?: { company: string; contact: string; mobile: string; gstin: string }, address?: string) =>
  ({ title, lines: c ? [c.company, address || '', c.gstin ? `GSTIN: ${c.gstin}` : '', `${c.contact} · ${c.mobile}`].filter(Boolean) : ['—'] })

function itemTable(db: DB, items: Line[]) {
  return {
    columns: ['#', 'Description', 'HSN', 'Qty', 'Unit', 'Rate', 'Disc %', 'GST %', 'Amount'],
    numeric: [3, 5, 6, 7, 8],
    rows: items.map((l, i) => [String(i + 1), l.description, byId(db.products, l.productId)?.hsn || '', String(l.qty), l.unit, inr(l.rate), String(l.discountPct || 0), String(l.gstRate), inr(lineAmounts(l).taxable)]),
  }
}
function totalRows(doc: { items: Line[]; overallDiscountPct?: number; otherCharges?: number }): [string, string][] {
  const t = docTotals(doc)
  const rows: [string, string][] = [['Subtotal', inr(t.subtotal)]]
  if (t.itemDiscount + t.overallDiscount) rows.push(['Discount', '- ' + inr(t.itemDiscount + t.overallDiscount)])
  if (t.other) rows.push(['Freight / other charges', inr(t.other)])
  rows.push(['GST', inr(t.gst)], ['Grand Total', inr(t.grand)])
  return rows
}

export type DocKind = 'quotation' | 'order' | 'po' | 'bill' | 'invoice' | 'grn' | 'challan' | 'comparison' | 'enquiry' | 'receipt'

export function buildDoc(db: DB, kind: DocKind, id: string): DocModel | null {
  const s = db.settings
  const base = { settings: s, meta: [] as [string, string][], parties: [] as DocModel['parties'], tables: [] as DocModel['tables'] }
  if (kind === 'quotation') {
    const q = byId(db.quotations, id); if (!q) return null
    const c = byId(db.customers, q.customerId)
    return { ...base, title: 'Quotation', number: q.code,
      meta: [['Date', fmtDate(q.date)], ['Valid until', fmtDate(q.validUntil)], ['Your RFQ', byId(db.inquiries, q.inquiryId)?.rfqRef || '—'], ['Payment terms', q.paymentTerms], ['Delivery', q.deliveryTerms], ['Currency', q.currency]],
      parties: [party('Quotation to', c, c?.billingAddress)], tables: [itemTable(db, q.items)], totals: totalRows(q), notes: q.notes, terms: q.terms }
  }
  if (kind === 'order' || kind === 'invoice') {
    const d = kind === 'order' ? byId(db.orders, id) : byId(db.invoices, id); if (!d) return null
    const c = byId(db.customers, d.customerId)
    const so = kind === 'order' ? byId(db.orders, id)! : byId(db.orders, byId(db.invoices, id)!.salesOrderId)
    const inv = byId(db.invoices, id)
    const info = inv && invoiceInfo(db, inv)
    return { ...base, title: kind === 'order' ? 'Sales Order' : 'Tax Invoice (Demo)', number: d.code,
      meta: [['Date', fmtDate(d.date)], ['Customer PO', so?.customerPO || '—'], ['Payment terms', d.paymentTerms], kind === 'order' ? ['Delivery by', fmtDate(so!.deliveryDate)] : ['Due date', fmtDate(inv!.dueDate)], ...(info ? [['Received', inr(info.received)], ['Balance', inr(info.outstanding)]] as [string, string][] : [['Instructions', so!.instructions || '—']] as [string, string][])],
      parties: [party('Bill to', c, c?.billingAddress), party('Ship to', c, so?.shippingAddress)], tables: [itemTable(db, d.items)], totals: totalRows(d),
      notes: kind === 'invoice' ? `Bank: ${s.bankName} · A/c ${s.accountNo} · IFSC ${s.ifsc}` : undefined, terms: kind === 'invoice' ? s.invoiceTerms : s.quoteTerms }
  }
  if (kind === 'po') {
    const p = byId(db.purchaseOrders, id); if (!p) return null
    const sup = byId(db.suppliers, p.supplierId)
    return { ...base, title: 'Purchase Order', number: p.code,
      meta: [['Date', fmtDate(p.date)], ['Delivery by', fmtDate(p.expectedDate)], ['Payment terms', p.paymentTerms], ['Sales order ref', byId(db.orders, p.salesOrderId)?.code || '—']],
      parties: [party('Supplier', sup, sup && `${sup.address}, ${sup.city}, ${sup.state}`), { title: 'Deliver to', lines: [s.companyName, p.deliveryAddress] }],
      tables: [itemTable(db, p.items)], totals: totalRows({ items: p.items, otherCharges: p.freight }), notes: p.notes, terms: s.poTerms }
  }
  if (kind === 'bill') {
    const b = byId(db.bills, id); if (!b) return null
    const sup = byId(db.suppliers, b.supplierId), g = byId(db.grns, b.grnId), po = byId(db.purchaseOrders, b.poId)
    const info = billInfo(db, b)
    return { ...base, title: 'Purchase Bill (Demo Record)', number: b.code,
      meta: [['Supplier invoice', b.supplierInvoiceNo], ['Invoice date', fmtDate(b.date)], ['Due date', fmtDate(b.dueDate)], ['PO', po?.code || '—'], ['GRN', g?.code || '—'], ['Status', info.status]],
      parties: [party('Supplier', sup, sup && `${sup.address}, ${sup.city}`)],
      tables: [{ columns: ['#', 'Description', 'Accepted qty', 'Unit', 'PO rate'], numeric: [2, 4], rows: (g?.items || []).map((i, n) => { const l = po?.items.find((x) => x.id === i.poItemId); return [String(n + 1), l?.description || '', String(i.accepted), l?.unit || '', inr(l?.rate || 0)] }) }],
      totals: [['Taxable value', inr(b.taxable)], ['Tax', inr(b.tax)], ['Paid', inr(info.paid)], ['Outstanding', inr(info.outstanding)], ['Bill Total', inr(info.total)]] }
  }
  if (kind === 'grn') {
    const g = byId(db.grns, id); if (!g) return null
    const po = byId(db.purchaseOrders, g.poId), sup = byId(db.suppliers, g.supplierId)
    return { ...base, title: 'Goods Receipt Note', number: g.code, meta: [['Receipt date', fmtDate(g.date)], ['PO', po?.code || '—'], ['Location', g.location]],
      parties: [party('Received from', sup, sup?.address)],
      tables: [{ columns: ['#', 'Product', 'Ordered', 'Received', 'Accepted', 'Rejected', 'Unit'], numeric: [2, 3, 4, 5], rows: g.items.map((i, n) => { const l = po?.items.find((x) => x.id === i.poItemId); return [String(n + 1), l?.description || '', String(l?.qty ?? ''), String(i.received), String(i.accepted), String(i.rejected), l?.unit || ''] }) }],
      notes: g.remarks, terms: 'Checked and received in good condition, subject to the rejected quantity noted above.' }
  }
  if (kind === 'challan') {
    const d = byId(db.dispatches, id); if (!d) return null
    const c = byId(db.customers, d.customerId), so = byId(db.orders, d.salesOrderId)
    return { ...base, title: 'Delivery Challan', number: d.code,
      meta: [['Dispatch date', fmtDate(d.date)], ['Sales order', so?.code || '—'], ['Customer PO', so?.customerPO || '—'], ['Transporter', d.transporter], ['Vehicle', d.vehicle || '—'], ['LR number', d.lrNo || '—']],
      parties: [party('Consignee', c, d.address)],
      tables: [{ columns: ['#', 'Description', 'HSN', 'Quantity', 'Unit'], numeric: [3], rows: d.items.map((i, n) => { const p = byId(db.products, i.productId); return [String(n + 1), so?.items.find((x) => x.id === i.soItemId)?.description || p?.name || '', p?.hsn || '', String(i.qty), p?.unit || ''] }) }],
      terms: 'Please check the material on receipt and sign this challan.\n\nReceiver name, signature and date: ____________________' }
  }
  if (kind === 'comparison') {
    const inq = byId(db.inquiries, id); if (!inq) return null
    const c = byId(db.customers, inq.customerId)
    return { ...base, title: 'Supplier Comparison Sheet', number: inq.code, landscape: true, meta: [['Date', fmtDate(today())], ['Customer', c?.company || ''], ['RFQ', inq.rfqRef || '—']],
      tables: inq.items.map((item) => {
        const costing = db.costings.find((x) => x.inquiryItemId === item.id)
        const p = byId(db.products, item.productId)
        const cc = costing && costingCalc(costing)
        return {
          heading: `${p?.name} — required ${item.qty} ${item.unit}${cc ? ` · cost ${inr(cc.landed)} · margin ${costing!.marginPct}% · selling ${inr(cc.final)} (${inr(cc.final / item.qty)} per ${item.unit})` : ''}`,
          columns: ['Supplier', 'Rate', 'Disc %', 'GST %', 'Freight', 'Pack+Other', 'Landed/unit', 'Days', 'Payment', 'Valid till', 'Total', 'Selected'], numeric: [1, 2, 3, 4, 5, 6, 7, 10],
          rows: !db.supplierQuotes.some((q) => q.inquiryItemId === item.id) ? [['No quotations yet', ...Array(11).fill('')]] : db.supplierQuotes.filter((q) => q.inquiryItemId === item.id).map((q) => { const a = quoteCalc(q); return [byId(db.suppliers, q.supplierId)?.company || '', inr(q.unitRate), String(q.discountPct), String(q.gstRate), inr(q.freight), inr(q.packing + q.other), inr(a.unitLanded), String(q.deliveryDays), q.paymentTerms, fmtDate(q.validUntil), inr(a.total), costing?.quoteId === q.id ? 'YES' : ''] }),
        }
      }), terms: 'Landed cost excludes GST. Selection considers specification, quality, delivery time and payment terms, not price alone.' }
  }
  if (kind === 'enquiry') {
    const e = byId(db.enquiries, id); if (!e) return null
    const inq = byId(db.inquiries, e.inquiryId), sup = byId(db.suppliers, e.supplierId)
    return { ...base, title: 'Request for Quotation', number: e.code, meta: [['Date', fmtDate(e.date)], ['Required by', fmtDate(inq?.requiredDate)]],
      parties: [party('To', sup, sup && `${sup.address}, ${sup.city}`)],
      tables: [{ columns: ['#', 'Product', 'Make / Model', 'Specification', 'Qty', 'Unit'], numeric: [4], rows: (inq?.items || []).map((i, n) => [String(n + 1), byId(db.products, i.productId)?.name || '', `${i.brand} ${i.model}`, [i.specs, i.grade, i.size].filter(Boolean).join(', '), String(i.qty), i.unit]) }],
      terms: 'Please quote your best rate with discount, GST, freight, packing, delivery time, payment terms and validity.' }
  }
  const r = byId(db.receipts, id); if (!r) return null
  const c = byId(db.customers, r.customerId), inv = byId(db.invoices, r.invoiceId)
  return { ...base, title: 'Payment Receipt', number: r.code, meta: [['Date', fmtDate(r.date)], ['Mode', r.mode], ['Reference', r.reference || '—'], ['Invoice', inv?.code || '—']],
    parties: [party('Received from', c, c?.billingAddress)], totals: [['Invoice value', inr(inv ? invoiceInfo(db, inv).total : 0)], ['Balance', inr(inv ? invoiceInfo(db, inv).outstanding : 0)], ['Amount Received', inr(r.amount)]], notes: r.notes }
}

/** Standard PDF fonts have no rupee sign, so it is written as "Rs.". */
const pdfText = (s: string) => s.replace(/₹/g, 'Rs. ').replace(/[—–]/g, '-').replace(/[^\x09\x0a\x20-\xff]/g, '')

export async function downloadPdf(m: DocModel) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const pdf = new jsPDF({ orientation: m.landscape ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' })
  const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight(), L = 12
  let y = 16
  const text = (s: string, x: number, size = 9, bold = false, align: 'left' | 'right' = 'left') => {
    pdf.setFont('helvetica', bold ? 'bold' : 'normal'); pdf.setFontSize(size)
    pdf.text(pdfText(s), x, y, { align })
  }
  const need = (h: number) => { if (y + h > H - 12) { pdf.addPage(); y = 16 } }
  const para = (s: string, width: number, size = 8.5) => {
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(size)
    for (const line of pdf.splitTextToSize(pdfText(s), width) as string[]) { need(4); pdf.text(line, L, y); y += 4 }
  }
  pdf.setTextColor(23, 49, 92); text(m.settings.companyName, L, 16, true); text(m.title.toUpperCase(), W - L, 13, true, 'right'); y += 5
  pdf.setTextColor(70); text(m.settings.tagline, L); text(m.number, W - L, 10, true, 'right'); y += 4
  para(`${m.settings.address}\nGSTIN: ${m.settings.gstin} · ${m.settings.phone} · ${m.settings.email}`, W * 0.6)
  pdf.setDrawColor(23, 49, 92); pdf.line(L, y, W - L, y); y += 6
  const top = y
  for (const p of m.parties) {
    text(p.title, L, 8, true); y += 4
    for (const line of p.lines) para(line, W * 0.5)
    y += 2
  }
  const left = y
  y = top
  for (const [k, v] of m.meta) {
    text(k, W * 0.62, 8.5)
    const lines = pdf.splitTextToSize(pdfText(v), W - L - W * 0.62 - 28) as string[]
    for (const line of lines) { pdf.setFont('helvetica', 'bold'); pdf.text(line, W - L, y, { align: 'right' }); y += 4 }
    y += 0.5
  }
  y = Math.max(left, y) + 2
  for (const t of m.tables) {
    if (t.heading) { need(14); para(t.heading, W - 2 * L, 9); y += 1 }
    autoTable(pdf, {
      startY: y, margin: { left: L, right: L }, head: [t.columns.map(pdfText)], body: t.rows.map((r) => r.map(pdfText)),
      styles: { fontSize: 8, cellPadding: 1.6, overflow: 'linebreak' }, headStyles: { fillColor: [23, 49, 92] },
      didParseCell: (c) => { if (t.numeric.includes(c.column.index)) c.cell.styles.halign = 'right' },
    })
    y = (pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6
  }
  for (const [i, [k, v]] of (m.totals || []).entries()) {
    need(6)
    const last = i === m.totals!.length - 1
    text(k, W - L - 70, last ? 11 : 9, last); text(v, W - L, last ? 11 : 9, last, 'right'); y += last ? 8 : 5
  }
  if (m.notes) { para(m.notes, W - 2 * L); y += 3 }
  if (m.terms) { need(12); text('Terms & Conditions', L, 9, true); y += 4; para(m.terms, W - 2 * L) }
  need(22); y += 14; text(`For ${m.settings.companyName}`, W - L, 9, true, 'right'); y += 10; text('Authorised Signatory', W - L, 8.5, false, 'right')
  pdf.save(`${m.number}-${m.title.replace(/[^A-Za-z]+/g, '-')}.pdf`)
}

function Paper({ m }: { m: DocModel }) {
  return (
    <div className={`paper ${m.landscape ? 'landscape' : ''}`}>
      <header>
        <div><h2>{m.settings.companyName}</h2><p>{m.settings.tagline}<br />{m.settings.address}<br />GSTIN: {m.settings.gstin} · {m.settings.phone} · {m.settings.email}</p></div>
        <div className="num"><h3>{m.title}</h3><b>{m.number}</b></div>
      </header>
      <div className="doc-cols">
        <div>{m.parties.map((p) => <div key={p.title} className="party"><small>{p.title}</small>{p.lines.map((l, i) => <div key={i}>{i === 0 ? <b>{l}</b> : l}</div>)}</div>)}</div>
        <table className="doc-meta"><tbody>{m.meta.map(([k, v]) => <tr key={k}><td>{k}</td><td>{v}</td></tr>)}</tbody></table>
      </div>
      {m.tables.map((t, i) => (
        <div key={i}>
          {t.heading && <h4>{t.heading}</h4>}
          <table className="doc-items">
            <thead><tr>{t.columns.map((c, j) => <th key={c} className={t.numeric.includes(j) ? 'num' : ''}>{c}</th>)}</tr></thead>
            <tbody>{t.rows.map((r, n) => <tr key={n}>{r.map((c, j) => <td key={j} className={t.numeric.includes(j) ? 'num' : ''}>{c}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ))}
      {m.totals && <div className="totals">{m.totals.map(([k, v], i) => <div key={k} className={i === m.totals!.length - 1 ? 'grand' : ''}><span>{k}</span><b>{v}</b></div>)}</div>}
      {m.notes && <p className="pre">{m.notes}</p>}
      {m.terms && <div className="terms"><b>Terms &amp; Conditions</b><p className="pre">{m.terms}</p></div>}
      <div className="sign">For {m.settings.companyName}<span>Authorised Signatory</span></div>
    </div>
  )
}

export function DocButton({ kind, id, label = 'Print / PDF', small, variant }: { kind: DocKind; id: string; label?: ReactNode; small?: boolean; variant?: 'primary' | 'ghost' }) {
  const { db, toast } = useApp()
  const [open, setOpen] = useState(false)
  const model = open ? buildDoc(db, kind, id) : null
  return (
    <>
      <Button small={small} variant={variant} icon={<Printer size={14} />} onClick={() => setOpen(true)}>{label}</Button>
      {model && createPortal(
        <div className="doc-overlay">
          <style>{`@page { size: A4 ${model.landscape ? 'landscape' : 'portrait'}; margin: 10mm; }`}</style>
          <div className="doc-bar">
            <b>{model.title} {model.number}</b>
            <div className="grow" />
            <Button icon={<Printer size={15} />} onClick={() => window.print()}>Print</Button>
            <Button variant="primary" icon={<Download size={15} />} onClick={() => downloadPdf(model).then(() => toast('PDF downloaded')).catch((e) => toast(`Could not create the PDF: ${e.message}`, true))}>Download PDF</Button>
            <Button variant="ghost" icon={<X size={16} />} onClick={() => setOpen(false)}>Close</Button>
          </div>
          <Paper m={model} />
        </div>, document.body)}
    </>
  )
}

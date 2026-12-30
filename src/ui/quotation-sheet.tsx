/** The quotation as a formal document. The screen, Print and Download PDF all use this one format. */
import type { DB, Quotation } from '../data/types'
import { byId } from '../domain/actions'
import { docTotals, fmtDate, inr, lineAmounts } from '../domain/calc'
import { useApp } from '../app/store'

/** Standard PDF fonts have no rupee sign, so it is written as "Rs.". */
export const pdfText = (s: string) => s.replace(/₹/g, 'Rs. ').replace(/[—–]/g, '-').replace(/×/g, 'x').replace(/[^\x09\x0a\x20-\xff]/g, '')

/** 123456 → "One Lakh Twenty Three Thousand Four Hundred Fifty Six", as written on Indian quotations. */
function inWords(n: number): string {
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen']
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']
  const small = (x: number) => x < 20 ? ones[x] : `${tens[Math.floor(x / 10)]} ${ones[x % 10]}`.trim()
  const parts: [number, string][] = [[10000000, 'Crore'], [100000, 'Lakh'], [1000, 'Thousand'], [100, 'Hundred']]
  for (const [size, name] of parts) if (n >= size) return `${inWords(Math.floor(n / size))} ${name} ${n % size ? inWords(n % size) : ''}`.trim()
  return small(n)
}

/** Everything written on the quotation, worked out once for the screen and the PDF. */
function content(db: DB, q: Quotation) {
  const us = db.settings, c = byId(db.customers, q.customerId), t = docTotals(q)
  const discounted = q.items.some((l) => l.discountPct)
  const paise = Math.round(t.grand * 100) % 100
  const totals: [string, string][] = [['Subtotal', inr(t.subtotal)]]
  if (t.itemDiscount > 0) totals.push(['Item discounts', inr(-t.itemDiscount)])
  if (t.overallDiscount > 0) totals.push([`Discount (${q.overallDiscountPct}%)`, inr(-t.overallDiscount)])
  if (t.other > 0) totals.push(['Other charges', inr(t.other)])
  totals.push(['GST', inr(t.gst)])
  return {
    us, discounted, totals, grand: inr(t.grand),
    words: `Rupees ${inWords(Math.floor(Math.round(t.grand * 100) / 100)) || 'Zero'}${paise ? ` and ${inWords(paise)} Paise` : ''} Only`,
    contactLine: `GSTIN: ${us.gstin} | Phone: ${us.phone} | Email: ${us.email}`,
    customer: c?.company || '',
    to: [c?.billingAddress, c?.contact && `Attn: ${c.contact}`, c?.mobile && `Mobile: ${c.mobile}`, c?.gstin && `GSTIN: ${c.gstin}`].filter(Boolean) as string[],
    info: [['Quotation No.', q.code], ['Date', fmtDate(q.date)], ['Valid until', fmtDate(q.validUntil)], ['Payment', q.paymentTerms], ['Delivery', q.deliveryTerms || '—']],
    columns: ['Sr.', 'Description of goods', 'HSN', 'Qty', 'Rate', ...(discounted ? ['Disc %'] : []), 'GST %', 'Amount'],
    items: q.items.map((l, n) => {
      const name = byId(db.products, l.productId)?.name || ''
      return {
        id: l.id, name, spec: l.description.replace(`${name} — `, '').replace(name, ''),
        cells: [String(n + 1), '', byId(db.products, l.productId)?.hsn || '', `${l.qty} ${l.unit}`, inr(l.rate), ...(discounted ? [String(l.discountPct || 0)] : []), `${l.gstRate}%`, inr(lineAmounts(l).taxable)],
      }
    }),
  }
}

export function QuotationSheet({ q }: { q: Quotation }) {
  const { db } = useApp()
  const d = content(db, q)
  const span = d.columns.length - 1
  /** The first three columns are text, the rest are figures. */
  const align = (i: number) => i > 2 ? 'num' : ''
  return (
    <article className="sheet">
      <header>
        <div><h2>{d.us.companyName}</h2><p>{d.us.address}</p><p>{d.contactLine}</p></div>
        <h1>QUOTATION</h1>
      </header>
      <section className="sheet-info">
        <div><h4>To</h4><p><b>{d.customer}</b></p>{d.to.map((line) => <p key={line}>{line}</p>)}</div>
        <table><tbody>{d.info.map(([k, v]) => <tr key={k}><th>{k}</th><td>{v}</td></tr>)}</tbody></table>
      </section>
      <div className="table-scroll"><table className="sheet-items">
        <thead><tr>{d.columns.map((c, i) => <th key={c} className={align(i)}>{c}</th>)}</tr></thead>
        <tbody>{d.items.map((l) => <tr key={l.id}>{l.cells.map((v, i) => <td key={i} className={align(i)}>{i === 1 ? <><b>{l.name}</b><small>{l.spec}</small></> : v}</td>)}</tr>)}</tbody>
        <tfoot>
          {d.totals.map(([k, v]) => <tr key={k}><td colSpan={span} className="num">{k}</td><td className="num">{v}</td></tr>)}
          <tr className="grand"><td colSpan={span} className="num">Grand Total</td><td className="num">{d.grand}</td></tr>
        </tfoot>
      </table></div>
      <p className="sheet-words">Amount in words: <b>{d.words}</b></p>
      <section className="sheet-foot">
        <div>
          <h4>Terms &amp; conditions</h4>
          <p>{q.terms}</p>
          {q.notes && <><h4>Notes</h4><p>{q.notes}</p></>}
        </div>
        <div className="sign"><b>For {d.us.companyName}</b><span>Authorised Signatory</span></div>
      </section>
    </article>
  )
}

/** The same quotation drawn into an A4 PDF. */
export async function downloadQuotationPdf(db: DB, q: Quotation) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const d = content(db, q)
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
  const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight(), L = 12, width = W - 2 * L
  const blue: [number, number, number] = [31, 78, 156], line: [number, number, number] = [201, 209, 222], grey: [number, number, number] = [244, 246, 250]
  let y = 18
  const write = (s: string, x: number, size: number, bold = false, color: number | [number, number, number] = 30, align: 'left' | 'right' = 'left') => {
    pdf.setFont('helvetica', bold ? 'bold' : 'normal'); pdf.setFontSize(size)
    if (typeof color === 'number') pdf.setTextColor(color); else pdf.setTextColor(...color)
    pdf.text(pdfText(s), x, y, { align })
  }
  const end = () => (pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY
  const need = (h: number) => { if (y + h > H - 12) { pdf.addPage(); y = 18 } }
  const base = { theme: 'grid' as const, styles: { fontSize: 8.5, cellPadding: 2, textColor: 30, lineColor: line, lineWidth: 0.2 } }

  write(d.us.companyName, L, 17, true, blue); write('QUOTATION', W - L, 15, true, 30, 'right'); y += 6
  write(d.us.address, L, 8.5, false, 100); y += 4.5
  write(d.contactLine, L, 8.5, false, 100); y += 3.5
  pdf.setDrawColor(...blue); pdf.setLineWidth(0.9); pdf.line(L, y, W - L, y); y += 5

  const top = y
  autoTable(pdf, {
    ...base, startY: top, margin: { left: L + width / 2, right: L },
    body: d.info.map((r) => r.map(pdfText)), columnStyles: { 0: { cellWidth: 30, fillColor: grey, fontStyle: 'bold' }, 1: { fontStyle: 'bold' } },
  })
  const rightEnd = end()
  y = top + 5; write('TO', L + 3, 8, true, 100); y += 5.5
  write(d.customer, L + 3, 10, true, blue); y += 5
  for (const item of d.to) {
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8.5)
    for (const part of pdf.splitTextToSize(pdfText(item), width / 2 - 6) as string[]) { write(part, L + 3, 8.5); y += 4.3 }
  }
  const bottom = Math.max(rightEnd, y)
  pdf.setDrawColor(...line); pdf.setLineWidth(0.2); pdf.rect(L, top, width / 2, bottom - top)

  const last = d.columns.length - 1
  const foot = [...d.totals, ['Grand Total', d.grand]].map(([k, v]) => [{ content: pdfText(k), colSpan: last }, pdfText(v)])
  autoTable(pdf, {
    ...base, startY: bottom + 4, margin: { left: L, right: L }, showFoot: 'lastPage',
    head: [d.columns], body: d.items.map((l) => l.cells.map((v, i) => i === 1 ? pdfText(l.spec ? `${l.name}\n${l.spec}` : l.name) : pdfText(v))), foot,
    headStyles: { fillColor: blue, textColor: 255 }, footStyles: { fillColor: grey, textColor: 30, fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 10 }, 1: { cellWidth: 'auto' } },
    didParseCell: (cell) => {
      if (cell.section === 'foot' || cell.column.index > 2) cell.cell.styles.halign = 'right'
      if (cell.section === 'foot' && cell.row.index === foot.length - 1) { cell.cell.styles.fontSize = 10; cell.cell.styles.fillColor = [238, 242, 251] }
    },
  })
  autoTable(pdf, { ...base, startY: end(), margin: { left: L, right: L }, body: [[pdfText(`Amount in words: ${d.words}`)]], styles: { ...base.styles, fontStyle: 'bold' } })

  y = end() + 8
  const block = (title: string, body: string) => {
    need(12); write(title, L, 8, true, 100); y += 4.5
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8.5)
    for (const part of pdf.splitTextToSize(pdfText(body), width * 0.62) as string[]) { need(4.3); write(part, L, 8.5); y += 4.3 }
    y += 3
  }
  block('TERMS & CONDITIONS', q.terms)
  if (q.notes) block('NOTES', q.notes)
  need(28); y += 6
  write(`For ${d.us.companyName}`, W - L, 9, true, 30, 'right'); y += 18
  pdf.setDrawColor(90); pdf.line(W - L - 55, y - 4, W - L, y - 4)
  write('Authorised Signatory', W - L - 27.5 + pdf.getTextWidth('Authorised Signatory') / 2, 8.5, false, 30, 'right')
  pdf.save(`${q.code}-Quotation.pdf`)
}

import type { ReactNode } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import type { DB, Line } from '../data/types'
import { uid } from '../domain/actions'
import { docTotals, inr, lineAmounts, OTHER_GST } from '../domain/calc'
import { Button, SearchSelect } from './ui'
import { LISTS, usual } from '../domain/lists'

export const productOptions = (db: DB, includeInactive = false) =>
  db.products.filter((p) => includeInactive || p.status === 'Active').map((p) => ({ value: p.id, label: p.name, sub: `${p.code} · ${p.brand} · ${p.partNo} · ${p.model} · ${p.specs}` }))
export const GST_RATES = LISTS.gstRates

export function LineEditor({ db, lines, onChange, buying, price, hidePrice, rowAction }: { db: DB; lines: Line[]; onChange: (l: Line[]) => void; buying?: boolean; price?: (productId: string) => Partial<Line>; hidePrice?: boolean; rowAction?: (l: Line) => ReactNode }) {
  const options = productOptions(db)
  const patch = (id: string, p: Partial<Line>) => onChange(lines.map((l) => l.id === id ? { ...l, ...p } : l))
  const num = (l: Line, k: 'qty' | 'rate') => (
    <input type="number" min={0} step="any" className="num" value={l[k] || ''} placeholder="0" onChange={(e) => patch(l.id, { [k]: Number(e.target.value) })} />
  )
  const add = () => onChange([...lines, { id: uid(), productId: '', description: '', unit: usual('units', 'Nos'), qty: 1, rate: 0, discountPct: 0, gstRate: 18, costRate: 0 }])
  return (
    <>
      <div className="table-scroll lines">
        <table>
          <thead><tr><th style={{ minWidth: 260 }}>Product</th><th>Qty</th><th>Unit</th>{!hidePrice && <><th>Unit rate (₹)</th><th className="num">Amount</th></>}{rowAction && <th>Suppliers</th>}<th /></tr></thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.id}>
                <td>
                  <SearchSelect value={l.productId} options={options} placeholder="Search product…" onChange={(v) => {
                    const p = db.products.find((x) => x.id === v)!
                    patch(l.id, { productId: v, description: `${p.name} — ${p.specs}`, unit: p.unit, gstRate: p.gstRate, ...price?.(v) })
                  }} />
                  {/* A product never bought or quoted has no price to fill in, so ask for it here. */}
                  {hidePrice && price && l.productId && !price(l.productId).rate && <label className="ask-price">Price for 1 {l.unit} (₹){num(l, 'rate')}</label>}
                </td>
                <td>{num(l, 'qty')}</td>
                <td>{l.unit}</td>
                {!hidePrice && <><td>{num(l, 'rate')}</td><td className="num">{inr(lineAmounts(l).taxable)}</td></>}
                {rowAction && <td>{l.productId && rowAction(l)}</td>}
                <td><button type="button" className="icon-btn" aria-label="Remove line" onClick={() => onChange(lines.filter((x) => x.id !== l.id))}><Trash2 size={15} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Button small icon={<Plus size={14} />} onClick={add}>Add {buying ? 'item' : 'product'}</Button>
    </>
  )
}

export function Totals({ doc, showProfit, otherLabel = 'Other charges' }: { doc: { items: Line[]; overallDiscountPct?: number; otherCharges?: number }; showProfit?: boolean; otherLabel?: string }) {
  const t = docTotals(doc)
  const rows: [string, number][] = [['Subtotal', t.subtotal]]
  if (t.itemDiscount) rows.push(['Item discounts', -t.itemDiscount])
  if (t.overallDiscount) rows.push([`Overall discount (${doc.overallDiscountPct}%)`, -t.overallDiscount])
  if (t.other) rows.push([otherLabel, t.other])
  rows.push([t.other ? `GST (incl. ${OTHER_GST}% on charges)` : 'GST', t.gst])
  return (
    <div className="totals">
      {rows.map(([k, v]) => <div key={k}><span>{k}</span><b>{inr(v)}</b></div>)}
      <div className="grand"><span>Grand total</span><b>{inr(t.grand)}</b></div>
      {showProfit && t.cost > 0 && <div className="profit"><span>Estimated margin (before expenses)</span><b>{inr(t.profit)} · {t.taxable ? (t.profit / t.taxable * 100).toFixed(1) : 0}%</b></div>}
    </div>
  )
}

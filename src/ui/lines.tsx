import { Plus, Trash2 } from 'lucide-react'
import type { DB, Line } from '../data/types'
import { uid } from '../domain/actions'
import { docTotals, inr, lineAmounts, OTHER_GST } from '../domain/calc'
import { Button, SearchSelect } from './ui'

export const productOptions = (db: DB, includeInactive = false) =>
  db.products.filter((p) => includeInactive || p.status === 'Active').map((p) => ({ value: p.id, label: p.name, sub: `${p.code} · ${p.brand} · ${p.partNo} · ${p.model} · ${p.specs}` }))
export const GST_RATES = [0, 5, 12, 18, 28]

export function LineEditor({ db, lines, onChange, buying, showCost }: { db: DB; lines: Line[]; onChange: (l: Line[]) => void; buying?: boolean; showCost?: boolean }) {
  const options = productOptions(db)
  const patch = (id: string, p: Partial<Line>) => onChange(lines.map((l) => l.id === id ? { ...l, ...p } : l))
  const num = (l: Line, k: 'qty' | 'rate' | 'discountPct') => (
    <input type="number" min={0} step="any" className="num" value={l[k] || ''} placeholder="0" onChange={(e) => patch(l.id, { [k]: Number(e.target.value) })} />
  )
  const add = () => onChange([...lines, { id: uid(), productId: '', description: '', unit: 'Nos', qty: 1, rate: 0, discountPct: 0, gstRate: 18, costRate: 0 }])
  return (
    <>
      <div className="table-scroll lines">
        <table>
          <thead><tr><th style={{ minWidth: 260 }}>Product</th><th>Qty</th><th>Unit</th><th>Unit rate (₹)</th><th>Disc %</th><th>GST %</th>{showCost && <th className="num">Unit cost</th>}<th className="num">Amount</th><th /></tr></thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.id}>
                <td>
                  <SearchSelect value={l.productId} options={options} placeholder="Search product…" onChange={(v) => {
                    const p = db.products.find((x) => x.id === v)!
                    patch(l.id, { productId: v, description: `${p.name} — ${p.specs}`, unit: p.unit, gstRate: p.gstRate })
                  }} />
                  <input value={l.description} placeholder="Description / specification" onChange={(e) => patch(l.id, { description: e.target.value })} />
                </td>
                <td>{num(l, 'qty')}</td>
                <td>{l.unit}</td>
                <td>{num(l, 'rate')}</td>
                <td>{num(l, 'discountPct')}</td>
                <td><select value={l.gstRate} onChange={(e) => patch(l.id, { gstRate: Number(e.target.value) })}>{GST_RATES.map((g) => <option key={g} value={g}>{g}%</option>)}</select></td>
                {showCost && <td className="num">{l.costRate ? inr(l.costRate) : '—'}</td>}
                <td className="num">{inr(lineAmounts(l).taxable)}</td>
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

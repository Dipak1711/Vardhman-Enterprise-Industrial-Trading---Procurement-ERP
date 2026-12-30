/** Up to four cards above a list: how many records, the money in them, and how they split by status. All follow the filters. */
import { CircleCheck, Clock, IndianRupee, Layers, TriangleAlert } from 'lucide-react'
import { inr, sum } from '../domain/calc'
import type { Column, Filter, TableView } from './table'

const NAMES: Record<string, string> = {
  'products-master': 'products', 'products-specifications': 'products', 'products-history': 'products', 'sales-followups': 'follow-ups', 'payment-followups': 'payment follow-ups',
  'job-work': 'job works', machining: 'machining jobs', inventory: 'products in stock', 'material-tracking': 'order lines', 'pending-dispatch': 'lines to dispatch',
}

function look(value: string) {
  if (/overdue|reject|lost|cancel|late|low|short|missed|delay/i.test(value)) return { tone: 'red', Icon: TriangleAlert }
  if (/pending|draft|partial|processing|due|waiting|negotiation|historical|transit|open|inactive/i.test(value)) return { tone: 'amber', Icon: Clock }
  if (/active|paid|received|complete|deliver|accept|convert|valid|done|ready|on time/i.test(value)) return { tone: 'green', Icon: CircleCheck }
  return { tone: 'blue', Icon: Layers }
}

export function TableCards<T>({ name, rows, columns, filters, view }: { name: string; rows: T[]; columns: Column<T>[]; filters: Filter<T>[]; view: TableView<T> }) {
  const { shown, without, selected, select } = view
  if (!rows.length) return null
  // No money card where a sum would mislead: price offers are not money spent, and follow-ups can repeat an invoice.
  const money = ['supplier-quotations', 'payment-followups'].includes(name) ? [] : columns.filter((c) => c.type === 'money' && !c.hide).slice(0, 2)

  // Split by the status column; a list without one is split by its first drop-down.
  const statuses = columns.filter((c) => c.type === 'status' && !c.hide && c.label !== 'Priority')
  const status = statuses.find((c) => c.label === 'Status') || statuses[0]
  const values = (f: Filter<T>, r: T) => ([] as string[]).concat(f.get(r))
  const filter = status ? filters.find((f) => rows.every((r) => !status.get(r) || values(f, r).includes(String(status.get(r))))) : filters[0]
  const of = (r: T) => status ? [String(status.get(r))] : filter ? values(filter, r) : []
  const pool = filter ? without(filter.key) : shown
  const counts = new Map<string, number>()
  for (const r of pool) for (const v of of(r)) if (v && v !== '—') counts.set(v, (counts.get(v) || 0) + 1)
  const split = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 3 - money.length)
  const what = status && status.label !== 'Status' ? status.label : filter && !status ? filter.label : ''

  return (
    <div className="kpis">
      <div className="kpi">
        <div className="kpi-top"><span>Total {NAMES[name] || name.replace(/-/g, ' ')}</span><i><Layers size={15} /></i></div>
        <b>{shown.length}</b>
        <small>{shown.length === rows.length ? 'All records' : `Filtered from ${rows.length}`}</small>
      </div>
      {money.map((c) => (
        <div key={c.label} className="kpi blue">
          <div className="kpi-top"><span>{c.label === 'Total' ? 'Total amount' : `Total ${c.label.toLowerCase()}`}</span><i><IndianRupee size={15} /></i></div>
          <b>{inr(sum(shown, (r) => c.get(r) as number))}</b>
          <small>Of the records below</small>
        </div>
      ))}
      {split.map(([value, n]) => {
        const { tone, Icon } = look(value)
        const on = !!filter && selected[filter.key] === value
        const body = <>
          <div className="kpi-top"><span>{what ? `${what}: ${value}` : value}</span><i><Icon size={15} /></i></div>
          <b>{n}</b>
          <small>{Math.round(n * 100 / (pool.length || 1))}% of records{filter ? on ? ' · click to show all' : ' · click to view' : ''}</small>
        </>
        return filter
          ? <button key={value} type="button" className={`kpi ${tone} ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => select(filter.key, on ? '' : value)}>{body}</button>
          : <div key={value} className={`kpi ${tone}`}>{body}</div>
      })}
    </div>
  )
}

/** Receivables, payables, receipts, due-date tracking and expenses. */
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { IndianRupee, Plus, PhoneCall, AlarmClock, CalendarClock, TrendingUp, TriangleAlert, Wallet, Banknote, Landmark, ScrollText, Smartphone, Undo2 } from 'lucide-react'
import type { DB, Expense } from '../data/types'
import * as A from '../domain/actions'
import { addDays, billInfo, fmtDate, inr, invoiceInfo, sum, today } from '../domain/calc'
import { useApp } from '../app/store'
import { Button, Card, Empty, PageHeader, RLink } from '../ui/ui'
import { DataTable } from '../ui/table'
import { DocButton } from '../ui/documents'
import { cname, FollowUpModal, MasterPage, PAY_MODES, PayModal, ReceiptModal, sname } from './common'
import { LISTS, usual } from '../domain/lists'

export function dueBucket(due: string) {
  const t = today()
  return due < t ? 'Overdue' : due === t ? 'Due today' : due <= addDays(t, 7) ? 'Due this week' : 'Upcoming'
}

export interface Due { id: string; party: string; code: string; link: string; date: string; dueDate: string; total: number; paid: number; outstanding: number; status: string; terms: string; overdueDays: number; kind: 'Receivable' | 'Payable' }

export const receivables = (db: DB): Due[] => db.invoices.filter((i) => !i.cancelled).map((i) => {
  const x = invoiceInfo(db, i)
  return { id: i.id, party: cname(db, i.customerId), code: i.code, link: `/invoices/${i.id}`, date: i.date, dueDate: i.dueDate, total: x.total, paid: x.received, outstanding: x.outstanding, status: x.status, terms: i.paymentTerms, overdueDays: x.overdueDays, kind: 'Receivable' }
})
export const payables = (db: DB): Due[] => db.bills.filter((b) => !b.cancelled).map((b) => {
  const x = billInfo(db, b)
  return { id: b.id, party: sname(db, b.supplierId), code: b.code, link: `/bills/${b.id}`, date: b.date, dueDate: b.dueDate, total: x.total, paid: x.paid, outstanding: x.outstanding, status: x.status, terms: db.suppliers.find((s) => s.id === b.supplierId)?.paymentTerms || '', overdueDays: x.overdueDays, kind: 'Payable' }
})

const byParty = (rows: Due[]) => [...new Set(rows.filter((r) => r.outstanding > 0).map((r) => r.party))].map((party) => {
  const mine = rows.filter((r) => r.party === party)
  return { party, outstanding: sum(mine, (r) => r.outstanding), overdue: sum(mine.filter((r) => r.overdueDays > 0), (r) => r.outstanding) }
}).sort((a, b) => b.outstanding - a.outstanding)

export function PartySummary({ rows, limit }: { rows: Due[]; limit?: number }) {
  const list = byParty(rows).slice(0, limit)
  const max = list[0]?.outstanding || 1
  return list.length ? <div className="bars">{list.map((p) => <div key={p.party}><div><span>{p.party}</span><b>{inr(p.outstanding)}{p.overdue > 0 && <small className="bad"> {inr(p.overdue)} overdue</small>}</b></div><i style={{ width: `${p.outstanding / max * 100}%` }} /></div>)}</div> : <Empty text="Nothing outstanding." />
}

function Ledger({ side }: { side: 'receivable' | 'payable' }) {
  const { db, canEdit } = useApp()
  const [pay, setPay] = useState<string | null>(null)
  const [follow, setFollow] = useState<string | null>(null)
  const rec = side === 'receivable'
  const rows = (rec ? receivables(db) : payables(db)).sort((a, b) => Number(!a.outstanding) - Number(!b.outstanding) || a.dueDate.localeCompare(b.dueDate))
  const open = rows.filter((r) => r.outstanding > 0)
  return (
    <>
      <PageHeader title={rec ? 'Customer Receivables' : 'Supplier Payables'} />
      <DataTable name={side} rows={rows} link={(r) => r.link} date={(r) => r.dueDate}
        summary={({ selected, select }) => (
          <div className="due-cards">
            {([['Total outstanding', 'Open', Wallet], ['Overdue', 'Overdue', TriangleAlert], ['Due today', 'Due today', AlarmClock],
              ['Due this week', 'Due this week', CalendarClock], ['Upcoming', 'Upcoming', TrendingUp]] as const).map(([label, key, Icon]) => {
              const mine = key === 'Open' ? open : open.filter((r) => dueBucket(r.dueDate) === key)
              const value = sum(mine, (r) => r.outstanding)
              const share = value * 100 / (sum(open, (r) => r.outstanding) || 1)
              const on = selected.due === key
              return (
                <button key={label} type="button" className={on ? 'on' : ''} aria-pressed={on} title="Click to filter the table" onClick={() => select('due', on ? '' : key)}>
                  <span className="due-top"><i><Icon size={17} /></i><em>{mine.length} {rec ? 'invoice' : 'bill'}{mine.length === 1 ? '' : 's'}</em></span>
                  <span>{label}</span>
                  <b>{inr(value)}</b>
                  <span className="due-bar"><span style={{ width: `${share}%` }} /></span>
                  <small>{Math.round(share)}% of outstanding</small>
                </button>
              )
            })}
          </div>
        )}
        columns={[
          { label: rec ? 'Invoice' : 'Bill', get: (r) => r.code }, { label: rec ? 'Customer' : 'Supplier', get: (r) => r.party }, { label: rec ? 'Invoice date' : 'Bill date', hide: true, get: (r) => r.date, type: 'date' }, { label: 'Due date', get: (r) => r.dueDate, type: 'date', render: (r) => <>{fmtDate(r.dueDate)}{r.outstanding > 0 && r.overdueDays > 0 && <span className="late">{r.overdueDays} days late</span>}</> },
          { label: 'Terms', hide: true, get: (r) => r.terms }, { label: 'Amount', get: (r) => r.total, type: 'money', total: true }, { label: rec ? 'Received' : 'Paid', get: (r) => r.paid, type: 'money', total: true },
          { label: 'Outstanding', get: (r) => r.outstanding, type: 'money', total: true }, { label: 'Days overdue', hide: true, get: (r) => r.overdueDays, type: 'number' }, { label: 'Status', get: (r) => r.status, type: 'status' },
        ]}
        filters={[{ key: 'status', label: 'Status', get: (r) => r.status }, { key: 'due', label: 'Due', get: (r) => r.outstanding > 0 ? [dueBucket(r.dueDate), 'Open'] : 'Settled' }, { key: 'party', label: rec ? 'Customer' : 'Supplier', get: (r) => r.party }]}
        actions={(r) => r.outstanding > 0 ? <>
          {canEdit(rec ? 'receipts' : 'supplier-payments') && <Button small className="receive" icon={<IndianRupee size={12} />} onClick={() => setPay(r.id)}>{rec ? 'Receive' : 'Pay'}</Button>}
          {rec && canEdit('payment-followups') && <Button small className="follow" title="Follow up" aria-label="Follow up" icon={<PhoneCall size={14} />} onClick={() => setFollow(r.id)} />}
        </> : null} />
      <Card title={rec ? 'Customer-wise outstanding' : 'Supplier-wise outstanding'}><PartySummary rows={rows} /></Card>
      {pay && (rec ? <ReceiptModal invoiceId={pay} onClose={() => setPay(null)} /> : <PayModal billId={pay} onClose={() => setPay(null)} />)}
      {follow && <FollowUpModal preset={{ kind: 'Payment', invoiceId: follow, nextDate: addDays(today(), 2), priority: 'High' }} onClose={() => setFollow(null)} />}
    </>
  )
}
export const Receivables = () => <Ledger side="receivable" />
export const Payables = () => <Ledger side="payable" />

const MODE_ICONS: Record<string, typeof Wallet> = { Cash: Banknote, Cheque: ScrollText, UPI: Smartphone }

export function Receipts() {
  const { db, run, confirm } = useApp()
  const [params] = useSearchParams()
  const [open, setOpen] = useState(!!params.get('new'))
  return (
    <>
      <PageHeader title="Payment Receipts" actions={<Button variant="primary" icon={<Plus size={15} />} onClick={() => setOpen(true)}>Record payment</Button>} />
      <DataTable name="payment-receipts" rows={db.receipts} date={(r) => r.date} link={(r) => r.invoiceId ? `/invoices/${r.invoiceId}` : `/orders/${r.salesOrderId}`}
        summary={({ without, selected, select }) => {
          // The cards follow the customer, date and search filters; clicking one picks a payment mode.
          const list = without('mode')
          const total = sum(list, (r) => r.amount)
          const modes = [...new Set(list.map((r) => r.mode))].map((m) => ({ mode: m, mine: list.filter((r) => r.mode === m) }))
            .sort((a, b) => sum(b.mine, (r) => r.amount) - sum(a.mine, (r) => r.amount)).slice(0, 4)
          return (
            <div className="due-cards modes">
              {[{ mode: '', mine: list }, ...modes].map(({ mode, mine }) => {
                const value = sum(mine, (r) => r.amount)
                const share = value * 100 / (total || 1)
                const on = !!mode && selected.mode === mode
                const Icon = MODE_ICONS[mode] ?? (mode ? Landmark : Wallet)
                return (
                  <button key={mode || 'all'} type="button" className={on ? 'on' : ''} aria-pressed={on} title="Click to filter the table" onClick={() => select('mode', on ? '' : mode)}>
                    <span className="due-top"><i><Icon size={17} /></i><em>{mine.length} receipt{mine.length === 1 ? '' : 's'}</em></span>
                    <span>{mode ? `By ${mode}` : 'Total received'}</span><b>{inr(value)}</b>
                    <span className="due-bar"><span style={{ width: `${share}%` }} /></span>
                    <small>{Math.round(share)}% of received</small>
                  </button>
                )
              })}
            </div>
          )
        }}
        columns={[
          { label: 'Receipt', get: (r) => r.code }, { label: 'Date', get: (r) => r.date, type: 'date' }, { label: 'Customer', get: (r) => cname(db, r.customerId) }, { label: 'Invoice / Order', get: (r) => A.byId(db.invoices, r.invoiceId)?.code || A.byId(db.orders, r.salesOrderId)?.code || '' },
          { label: 'Mode', get: (r) => r.mode, render: (r) => <span className="kind mode">{r.mode}</span> }, { label: 'Reference', get: (r) => r.reference }, { label: 'Amount', get: (r) => r.amount, type: 'money', total: true },
        ]}
        filters={[{ key: 'mode', label: 'Mode', get: (r) => r.mode }, { key: 'customer', label: 'Customer', get: (r) => cname(db, r.customerId) }]}
        actions={(r) => <>
          <DocButton kind="receipt" id={r.id} small label="Print" />
          <Button small className="reverse" icon={<Undo2 size={13} />} onClick={() => confirm({ title: `Reverse ${r.code}?`, message: `${inr(r.amount)} will be added back to the invoice outstanding. Use this only for a wrong entry.`, label: 'Reverse', danger: true, onYes: () => run((d) => A.reverseReceipt(d, r.id), 'Receipt reversed') })}>Reverse</Button>
        </>} />
      {open && <ReceiptModal onClose={() => setOpen(false)} />}
    </>
  )
}

const direction = (r: Due) => r.kind === 'Receivable' ? 'To collect' : 'To pay'

export function DueDates() {
  const { db } = useApp()
  const rows = [...receivables(db), ...payables(db)].filter((r) => r.outstanding > 0).sort((a, b) => a.dueDate.localeCompare(b.dueDate))
  return (
    <>
      <PageHeader title="Due Date Tracking" />
      <DataTable name="due-dates" rows={rows} link={(r) => r.link}
        summary={({ selected, select }) => (
          <div className="due-cards dates">
            {([['Overdue', TriangleAlert], ['Due today', AlarmClock], ['Due this week', CalendarClock], ['Upcoming', TrendingUp]] as const).map(([label, Icon]) => {
              const mine = rows.filter((r) => dueBucket(r.dueDate) === label)
              const collect = sum(mine.filter((r) => r.kind === 'Receivable'), (r) => r.outstanding)
              const pay = sum(mine.filter((r) => r.kind === 'Payable'), (r) => r.outstanding)
              const share = collect * 100 / (collect + pay || 1)
              const on = selected.when === label
              return (
                <button key={label} type="button" className={on ? 'on' : ''} aria-pressed={on} title="Click to filter the table" onClick={() => select('when', on ? '' : label)}>
                  <span className="due-top"><i><Icon size={17} /></i><em>{mine.length} due</em></span>
                  <strong>{label}</strong>
                  <span className="due-line"><span>To collect</span><b className="good">{inr(collect)}</b></span>
                  <span className="due-line"><span>To pay</span><b className="bad">{inr(pay)}</b></span>
                  <span className={`due-bar ${collect + pay ? 'split' : ''}`}><span style={{ width: `${share}%` }} /></span>
                </button>
              )
            })}
          </div>
        )}
        columns={[{ label: 'Document', get: (r) => r.code }, { label: 'Type', get: direction, render: (r) => <span className={`kind ${r.kind === 'Receivable' ? 'in' : 'out'}`}>{direction(r)}</span> }, { label: 'Party', get: (r) => r.party },
          { label: 'Due date', get: (r) => r.dueDate, type: 'date', render: (r) => <>{fmtDate(r.dueDate)}{r.overdueDays > 0 && <span className="late">{r.overdueDays} days late</span>}</> }, { label: 'Outstanding', get: (r) => r.outstanding, type: 'money' }, { label: 'When', get: (r) => dueBucket(r.dueDate), type: 'status' }]}
        filters={[{ key: 'type', label: 'Type', get: direction }, { key: 'when', label: 'When', get: (r) => dueBucket(r.dueDate) }]} />
    </>
  )
}

export function Expenses() {
  const { db } = useApp()
  const CATS = LISTS.expenseCategories
  const order = (e: Expense) => A.byId(db.orders, e.salesOrderId)?.code || ''
  return <MasterPage<Expense> title="Expense Tracking" collection="expenses" noun="expense" prefix="EXP" rows={db.expenses} date={(e) => e.date}
    blank={() => ({ date: today(), category: usual('expenseCategories', 'Transport'), amount: '', salesOrderId: '', mode: 'Bank Transfer', description: '' })}
    fields={[{ key: 'date', label: 'Date', type: 'date', required: true }, { key: 'category', label: 'Category', type: 'select', options: CATS, required: true }, { key: 'amount', label: 'Amount (₹)', type: 'number', required: true }, { key: 'mode', label: 'Paid by', type: 'select', options: [...new Set([...PAY_MODES, 'Bank Transfer'])], required: true }, { key: 'salesOrderId', label: 'Linked sales order (optional)', type: 'search', options: db.orders.map((o) => ({ value: o.id, label: o.code, sub: cname(db, o.customerId) })) }, { key: 'description', label: 'Description', type: 'textarea', required: true }]}
    columns={[{ label: 'Expense', get: (e) => e.code }, { label: 'Date', get: (e) => e.date, type: 'date' }, { label: 'Category', get: (e) => e.category }, { label: 'Description', get: (e) => e.description }, { label: 'Order', get: order, render: (e) => e.salesOrderId ? <RLink to={`/orders/${e.salesOrderId}`}>{order(e)}</RLink> : '—' }, { label: 'Mode', get: (e) => e.mode }, { label: 'Amount', get: (e) => e.amount, type: 'money', total: true }]}
    filters={[{ key: 'category', label: 'Category', get: (e) => e.category }]} />
}

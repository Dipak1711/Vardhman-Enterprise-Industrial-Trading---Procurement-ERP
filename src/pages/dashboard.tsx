/** Dashboard. Every figure is calculated from stored records and links to the matching list. */
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Plus, ShoppingBag, Truck, TrendingUp, Wallet } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { billInfo, docTotals, fmtDate, inr, inrShort, invoiceInfo, monthly, orderProfit, orderProgress, orderStatus, poStatus, prStatus, stockAt, sum, today } from '../domain/calc'
import { useApp } from '../app/store'
import { Badge, Card, Empty, PageHeader, RLink, Tabs } from '../ui/ui'
import { cname, pname, sname } from './common'
import { PartySummary, payables, receivables } from './finance'
import { orderTags } from './sales'
import { pendingEnquiries } from './compare'

function List({ rows, empty }: { rows: { key: string; to: string; title: ReactNode; sub: ReactNode; right?: ReactNode }[]; empty: string }) {
  return rows.length ? <ul className="list">{rows.map((r) => <li key={r.key}><div><RLink to={r.to}>{r.title}</RLink><small>{r.sub}</small></div><div className="right">{r.right}</div></li>)}</ul> : <Empty text={empty} />
}

const rank = (entries: [string, number][]) => {
  const m = new Map<string, number>()
  for (const [k, v] of entries) m.set(k, (m.get(k) || 0) + v)
  return [...m].sort((a, b) => b[1] - a[1]).slice(0, 5)
}

type Metric = { label: string; value: ReactNode; to: string; key: string; tone?: string }

function Group({ title, icon, metrics }: { title: string; icon: ReactNode; metrics: Metric[] }) {
  const { can } = useApp()
  const shown = metrics.filter((m) => can(m.key))
  if (!shown.length) return null
  return <section className="metric-group"><h3>{icon}{title}</h3>{shown.map((m) => <Link key={m.label} to={m.to} className={m.tone || ''}><span>{m.label}</span><b>{m.value}</b></Link>)}</section>
}

export function Dashboard() {
  const { db, can, user, cost } = useApp()
  const t = today()
  const money = can('receivables')
  const orders = db.orders.map((o) => ({ o, status: orderStatus(db, o), tags: orderTags(orderStatus(db, o)) }))
  const tagged = (tag: string) => orders.filter((x) => x.tags.includes(tag))
  const openQuotes = db.quotations.filter((q) => ['Draft', 'Submitted'].includes(q.status))
  const rec = receivables(db).filter((r) => r.outstanding > 0)
  const pay = payables(db).filter((r) => r.outstanding > 0)
  const overdue = rec.filter((r) => r.overdueDays > 0)
  const follow = db.followUps.filter((f) => f.status === 'Open' && f.nextDate && can(f.kind === 'Payment' ? 'payment-followups' : 'followups')).sort((a, b) => a.nextDate.localeCompare(b.nextDate))
  const invoices = db.invoices.filter((i) => !i.cancelled)
  const profit = cost ? sum(db.orders, (o) => orderProfit(db, o).profit) - sum(db.expenses.filter((e) => !e.salesOrderId), (e) => e.amount) : 0
  const chart = monthly(db, 6)
  const thisMonth = chart[chart.length - 1], lastMonth = chart[chart.length - 2]
  const openPrs = db.requisitions.filter((r) => prStatus(db, r) === 'Open')
  const awaiting = db.purchaseOrders.filter((p) => ['Draft', 'Issued', 'Partially Received'].includes(poStatus(db, p))).sort((a, b) => a.expectedDate.localeCompare(b.expectedDate))
  const toReceive = awaiting.filter((p) => poStatus(db, p) !== 'Draft')
  const jobs = db.jobWorks.filter((j) => j.status !== 'Material Received')
  const unanswered = pendingEnquiries(db)
  const readyLines = db.orders.filter((o) => o.approved && !o.cancelled).flatMap((o) => orderProgress(db, o)).filter((p) => p.pending > 0 && stockAt(db, p.item.productId) >= p.pending)
  const followKey = can('followups') ? 'followups' : 'payment-followups'

  const funnel: [string, number, string][] = [
    ['Inquiries', db.inquiries.length, '/inquiries'],
    ['Quoted', db.inquiries.filter((i) => db.quotations.some((q) => q.inquiryId === i.id && q.status !== 'Draft')).length, '/quotations'],
    ['Accepted', db.inquiries.filter((i) => db.quotations.some((q) => q.inquiryId === i.id && q.status === 'Accepted')).length, '/quotations?status=Accepted'],
    ['Ordered', db.inquiries.filter((i) => db.orders.some((o) => o.inquiryId === i.id && !o.cancelled)).length, '/orders'],
  ]
  const actions: [string, string, string][] = [['inquiries', '/inquiries/new', 'New inquiry'], ['quotations', '/quotations/new', 'Quotation'], ['purchase-orders', '/purchase-orders/new', 'Purchase order'], ['receipts', '/receipts?new=1', 'Customer payment']]

  const pending: { key: string; show: boolean; count: number; text: string; to: string }[] = [
    { key: 'approve', show: can('orders'), count: orders.filter((x) => x.status === 'Pending Approval').length, text: 'Sales orders awaiting approval', to: '/orders?status=Pending+Approval' },
    { key: 'submit', show: can('quotations'), count: db.quotations.filter((q) => q.status === 'Draft').length, text: 'Draft quotations to submit', to: '/quotations?status=Draft' },
    { key: 'replies', show: can('supplier-quotes'), count: unanswered.length, text: 'Supplier replies awaited', to: '/supplier-quotes?pending=1' },
    { key: 'prs', show: can('requisitions'), count: openPrs.length, text: 'Requisitions not yet ordered', to: '/requisitions?status=Open' },
    { key: 'late', show: can('purchase-orders'), count: toReceive.filter((p) => p.expectedDate < t).length, text: 'Late supplier deliveries', to: '/purchase-orders?delivery=Supplier+overdue' },
    { key: 'jobs', show: can('jobwork'), count: jobs.length, text: 'Job works in progress', to: '/jobwork' },
    { key: 'follow', show: follow.length > 0, count: follow.filter((f) => f.nextDate <= t).length, text: 'Follow-ups due or missed', to: `/${followKey}` },
  ].filter((p) => p.show && p.count > 0)

  const transactions = [
    ...(can('invoices') ? invoices.map((i) => ({ id: i.id, date: i.date, type: 'Sales invoice', code: i.code, party: cname(db, i.customerId), amount: invoiceInfo(db, i).total, to: `/invoices/${i.id}` })) : []),
    ...(can('receipts') ? db.receipts.map((r) => ({ id: r.id, date: r.date, type: 'Payment received', code: r.code, party: cname(db, r.customerId), amount: r.amount, to: `/invoices/${r.invoiceId}` })) : []),
    ...(can('bills') ? db.bills.map((b) => ({ id: b.id, date: b.date, type: 'Purchase bill', code: b.code, party: sname(db, b.supplierId), amount: billInfo(db, b).total, to: `/bills/${b.id}` })) : []),
    ...(can('supplier-payments') ? db.supplierPayments.map((p) => ({ id: p.id, date: p.date, type: 'Payment made', code: p.code, party: sname(db, p.supplierId), amount: p.amount, to: `/bills/${p.billId}` })) : []),
  ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 7)

  return (
    <>
      <PageHeader title={`Good ${new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 17 ? 'afternoon' : 'evening'}, ${user?.name.split(' ')[0]}`} subtitle={`Business overview as on ${fmtDate(t)}`}
        actions={actions.filter(([k]) => can(k)).map(([, to, label]) => <Link key={label} to={to} className="btn"><Plus size={14} />{label}</Link>)} />
      <Tabs tabs={[
        { key: 'today', label: 'Overview', content: () => <>
          <div className="metric-groups">
            <Group title="Sales" icon={<TrendingUp size={15} />} metrics={[
              { label: 'New inquiries', value: db.inquiries.filter((i) => i.status === 'New').length, to: '/inquiries?status=New', key: 'inquiries' },
              { label: 'Pending quotations', value: openQuotes.length, to: '/quotations?stage=Open', key: 'quotations' },
              { label: 'Confirmed orders', value: tagged('Confirmed').length, to: '/orders?stage=Confirmed', key: 'orders' },
              { label: 'Total sales', value: inrShort(sum(invoices, (i) => invoiceInfo(db, i).total)), to: '/invoices', key: 'receivables' },
            ]} />
            <Group title="Procurement" icon={<ShoppingBag size={15} />} metrics={[
              { label: 'Pending supplier quotations', value: unanswered.length, to: '/supplier-quotes?pending=1', key: 'supplier-quotes' },
              { label: 'Purchase orders', value: db.purchaseOrders.filter((p) => p.status !== 'Cancelled').length, to: '/purchase-orders', key: 'purchase-orders' },
              { label: 'Orders awaiting material', value: tagged('In procurement').length, to: '/orders?stage=In+procurement', key: 'orders' },
              { label: 'Pending receipts', value: toReceive.length, to: '/purchase-orders?delivery=Pending+receipt', key: 'purchase-orders' },
            ]} />
            <Group title="Operations" icon={<Truck size={15} />} metrics={[
              { label: 'Orders in processing', value: tagged('In processing').length, to: '/orders?stage=In+processing', key: 'orders' },
              { label: 'Lines ready for dispatch', value: readyLines.length, to: '/dispatch?readiness=Ready', key: 'dispatch' },
              { label: 'Pending deliveries', value: tagged('Pending delivery').length, to: '/orders?stage=Pending+delivery', key: 'orders' },
            ]} />
            <Group title="Finance" icon={<Wallet size={15} />} metrics={[
              { label: 'Customer outstanding', value: inrShort(sum(rec, (r) => r.outstanding)), to: '/receivables?due=Open', key: 'receivables' },
              { label: 'Overdue payments', value: inrShort(sum(overdue, (r) => r.outstanding)), to: '/receivables?status=Overdue', key: 'receivables', tone: overdue.length ? 'alert' : '' },
              { label: 'Supplier payables', value: inrShort(sum(pay, (r) => r.outstanding)), to: '/payables?due=Open', key: 'payables' },
              { label: 'Follow-ups scheduled', value: follow.length, to: `/${followKey}`, key: followKey },
            ]} />
          </div>

          <div className="grid">
            {money && <Card className="wide" title="Sales vs purchases (excl. GST)" action={can('reports') && <RLink to="/reports/monthly">Monthly report</RLink>}>
              <div className="month-summary">
                <div><span>Sales this month</span><b>{inr(thisMonth.sales)}</b><small>Last month {inrShort(lastMonth.sales)}</small></div>
                <div><span>Purchases this month</span><b>{inr(thisMonth.purchases)}</b><small>Last month {inrShort(lastMonth.purchases)}</small></div>
              </div>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={chart}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e6e9f0" /><XAxis dataKey="month" fontSize={12} tickLine={false} /><YAxis fontSize={12} width={64} tickFormatter={inrShort} axisLine={false} tickLine={false} /><Tooltip formatter={(v) => inr(Number(v))} /><Legend />
                  <Bar dataKey="sales" name="Sales" fill="#1f4e9c" radius={[4, 4, 0, 0]} /><Bar dataKey="purchases" name="Purchases" fill="#8fb0e0" radius={[4, 4, 0, 0]} /></BarChart>
              </ResponsiveContainer>
            </Card>}
            <Card title="Pending activities" flush>
              <List empty="Nothing needs attention." rows={pending.map((p) => ({ key: p.key, to: p.to, title: p.text, sub: '', right: <b>{p.count}</b> }))} />
            </Card>
            {can('inquiries') && <Card title="Recent inquiries" flush action={<RLink to="/inquiries">All</RLink>}>
              <List empty="No inquiries yet." rows={[...db.inquiries].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5).map((i) => ({ key: i.id, to: `/inquiries/${i.id}`, title: cname(db, i.customerId), sub: `${i.code} · ${fmtDate(i.date)} · ${i.items.length} product(s)`, right: <Badge status={i.status} /> }))} />
            </Card>}
            {can('orders') && <Card title="Recent orders" flush action={<RLink to="/orders">All</RLink>}>
              <List empty="No orders yet." rows={[...orders].sort((a, b) => b.o.date.localeCompare(a.o.date)).slice(0, 5).map(({ o, status }) => ({ key: o.id, to: `/orders/${o.id}`, title: cname(db, o.customerId), sub: `${o.code} · ${inr(docTotals(o).grand)}`, right: <Badge status={status} /> }))} />
            </Card>}
            {(can('followups') || can('payment-followups')) && <Card title="Follow-ups" flush>
              <List empty="No follow-ups scheduled." rows={follow.slice(0, 6).map((f) => ({
                key: f.id, to: f.kind === 'Payment' ? `/invoices/${f.invoiceId}` : f.leadId ? `/leads/${f.leadId}` : `/customers/${f.customerId}?tab=follow`,
                title: f.customerId ? cname(db, f.customerId) : db.leads.find((l) => l.id === f.leadId)?.company, sub: `${f.kind} · ${f.notes}`,
                right: <Badge status={f.nextDate < t ? 'Overdue' : f.nextDate === t ? 'Due today' : fmtDate(f.nextDate)} />,
              }))} />
            </Card>}
            {transactions.length > 0 && <Card title="Recent transactions" flush>
              <List empty="No transactions yet." rows={transactions.map((x) => ({ key: x.id, to: x.to, title: x.party, sub: `${x.type} · ${x.code} · ${fmtDate(x.date)}`, right: <b>{inr(x.amount)}</b> }))} />
            </Card>}
          </div>
        </> },
        { key: 'insights', label: 'Business insights', content: () => <>
          {money && can('reports') && <div className="stats"><Link to="/reports/profitability"><span>Profit (invoiced orders less expenses)</span><b className="good">{inrShort(profit)}</b></Link></div>}
          <div className="grid">
        {can('quotations') && <Card title="Inquiry to order conversion">
          <div className="bars">{funnel.map(([label, n, to]) => <Link key={label} to={to}><div><span>{label}</span><b>{n} · {funnel[0][1] ? Math.round(n / funnel[0][1] * 100) : 0}%</b></div><i style={{ width: `${funnel[0][1] ? n / funnel[0][1] * 100 : 0}%` }} /></Link>)}</div>
        </Card>}

        {(can('purchase-orders') || can('grn')) && <Card title="Pending procurement — suppliers to deliver" flush action={<RLink to="/purchase-orders">All</RLink>}>
          {openPrs.length > 0 && <div className="note flat"><RLink to="/requisitions?status=Open">{openPrs.length} requisition(s) not yet ordered</RLink></div>}
          <List empty="Nothing pending from suppliers." rows={awaiting.slice(0, 5).map((p) => ({ key: p.id, to: `/purchase-orders/${p.id}`, title: sname(db, p.supplierId), sub: `${p.code} · due ${fmtDate(p.expectedDate)}`, right: <Badge status={p.expectedDate < t ? 'Overdue' : poStatus(db, p)} /> }))} />
        </Card>}

        {can('jobwork') && <Card title="Processing status" flush action={<RLink to="/jobwork">All</RLink>}>
          <List empty="No material is out for processing." rows={jobs.slice(0, 5).map((j) => ({ key: j.id, to: `/jobwork?q=${j.code}`, title: `${j.process} · ${pname(db, j.productId)}`, sub: `${j.code} · ${sname(db, j.vendorId)} · due ${fmtDate(j.expectedDate)}`, right: <Badge status={j.status} /> }))} />
        </Card>}

        {can('orders') && <Card title="Upcoming deliveries" flush action={<RLink to="/orders?stage=Pending+delivery">All</RLink>}>
          <List empty="No deliveries pending." rows={tagged('Pending delivery').sort((a, b) => a.o.deliveryDate.localeCompare(b.o.deliveryDate)).slice(0, 5).map(({ o, status }) => ({ key: o.id, to: `/orders/${o.id}`, title: cname(db, o.customerId), sub: `${o.code} · deliver by ${fmtDate(o.deliveryDate)}`, right: <Badge status={o.deliveryDate < t ? 'Overdue' : status} /> }))} />
        </Card>}

        {money && <Card title="Overdue customer payments" flush action={<RLink to="/receivables?status=Overdue">All</RLink>}>
          <List empty="No overdue payments." rows={overdue.sort((a, b) => b.overdueDays - a.overdueDays).slice(0, 5).map((r) => ({ key: r.id, to: r.link, title: r.party, sub: `${r.code} · due ${fmtDate(r.dueDate)}`, right: <><b>{inr(r.outstanding)}</b><small className="bad">{r.overdueDays} days</small></> }))} />
        </Card>}

        {money && <Card title="Customer-wise outstanding" action={<RLink to="/receivables">All</RLink>}><PartySummary rows={receivables(db)} limit={5} /></Card>}

        {(money || can('quotations')) && <Card title="Top customers" flush>
          <List empty="No sales yet." rows={rank(db.orders.filter((o) => !o.cancelled).map((o) => [o.customerId, docTotals(o).grand])).map(([id, v]) => ({ key: id, to: `/customers/${id}`, title: cname(db, id), sub: 'Order value', right: <b>{inrShort(v)}</b> }))} />
        </Card>}

        {can('suppliers') && <Card title="Top suppliers" flush>
          <List empty="No purchases yet." rows={rank(db.purchaseOrders.filter((p) => p.status === 'Issued').map((p) => [p.supplierId, docTotals({ items: p.items, otherCharges: p.freight }).grand])).map(([id, v]) => ({ key: id, to: `/suppliers/${id}`, title: sname(db, id), sub: 'Purchase value', right: <b>{inrShort(v)}</b> }))} />
        </Card>}

        {can('products') && <Card title="Frequently purchased products" flush>
          <List empty="No purchases yet." rows={rank(db.purchaseOrders.filter((p) => p.status !== 'Cancelled').flatMap((p) => p.items.map((l) => [l.productId, 1] as [string, number]))).map(([id, n]) => ({ key: id, to: `/products/${id}`, title: pname(db, id), sub: A_unit(db, id), right: <b>{n} order{n > 1 ? 's' : ''}</b> }))} />
        </Card>}

        <Card title="Recent business activity" flush>
          <List empty="No activity yet." rows={db.activities.filter((a) => can(a.link.split(/[/?]/)[1] || 'dashboard')).slice(0, 8).map((a) => ({ key: a.id, to: a.link, title: a.text, sub: `${fmtDate(a.at)} · ${a.by}` }))} />
        </Card>
          </div>
        </> },
      ]} />
    </>
  )
}

const A_unit = (db: ReturnType<typeof useApp>['db'], id: string) => db.products.find((p) => p.id === id)?.code || ''

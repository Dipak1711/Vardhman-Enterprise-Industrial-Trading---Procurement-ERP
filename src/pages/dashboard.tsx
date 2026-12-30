/** Dashboard: the business on one screen. Every figure comes from stored records and opens the matching list. */
import type { CSSProperties, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDownLeft, ArrowUpRight, ChevronRight, ClipboardList, FileText, IndianRupee, Plus, ShoppingCart, Cog, Truck, TrendingUp } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { docTotals, fmtDate, inr, inrShort, invoiceInfo, monthly, orderStatus, ORDER_STATUSES, poStatus, sum, today } from '../domain/calc'
import { useApp } from '../app/store'
import { Badge, Card, Empty, PageHeader, RLink } from '../ui/ui'
import { cname } from './common'
import { payables, receivables } from './finance'
import { AGES, age, STATUS_COLORS } from './report-summary'
import { orderTags } from './sales'

function Kpi({ to, tone, icon, label, value, sub }: { to: string; tone: string; icon: ReactNode; label: string; value: string; sub: ReactNode }) {
  return <Link to={to} className={`dash-kpi ${tone}`}><i>{icon}</i><div><span>{label}</span><b>{value}</b><small>{sub}</small></div></Link>
}

export function Dashboard() {
  const { db, can, canEdit, user } = useApp()
  const t = today()
  const money = can('receivables')

  const orders = db.orders.map((o) => ({ o, status: orderStatus(db, o) })).map((x) => ({ ...x, tags: orderTags(x.status) }))
  const live = orders.filter((x) => x.status !== 'Cancelled')
  const open = live.filter((x) => !['Delivered', 'Completed'].includes(x.status))
  const stages = ORDER_STATUSES.map((name) => ({ name, count: live.filter((x) => x.status === name).length })).filter((s) => s.count)
  const openQuotes = db.quotations.filter((q) => ['Draft', 'Submitted'].includes(q.status))
  const rec = receivables(db).filter((r) => r.outstanding > 0)
  const pay = payables(db).filter((r) => r.outstanding > 0)
  const overdueRec = rec.filter((r) => r.overdueDays > 0), overduePay = pay.filter((r) => r.overdueDays > 0)
  const owed = sum(rec, (r) => r.outstanding), toPay = sum(pay, (r) => r.outstanding)
  const invoices = db.invoices.filter((i) => !i.cancelled)
  const chart = monthly(db, 6)
  const thisMonth = chart[chart.length - 1]
  const toReceive = db.purchaseOrders.filter((p) => ['Issued', 'Partially Received'].includes(poStatus(db, p)))
  const jobs = db.jobWorks.filter((j) => j.status !== 'Material Received')
  const follow = db.followUps.filter((f) => f.status === 'Open' && f.nextDate && f.nextDate <= t && can(f.kind === 'Payment' ? 'payment-followups' : 'followups'))
  const ages = AGES.map((name, i) => ({ name, value: sum(rec.filter((r) => age(r) === name), (r) => r.outstanding), colour: STATUS_COLORS[AGES[i]] }))
  const actions: [string, string, string][] = [['quotations', '/quotations/new', 'New quotation'], ['purchase-orders', '/purchase-orders/new', 'Purchase order'], ['receipts', '/receipts?new=1', 'Customer payment']]

  // The path a sale takes, with what is waiting at each step right now.
  const flow: [string, string, number, string, ReactNode][] = [
    ['quotations', 'Quotations open', openQuotes.length, '/quotations?stage=Open', <FileText size={17} />],
    ['orders', 'Orders running', open.length, '/orders', <ClipboardList size={17} />],
    ['purchase-orders', 'Material to receive', toReceive.length, '/purchase-orders?delivery=Pending+receipt', <ShoppingCart size={17} />],
    ['jobwork', 'In processing', jobs.length, '/jobwork', <Cog size={17} />],
    ['orders', 'To deliver', live.filter((x) => x.tags.includes('Pending delivery')).length, '/orders?stage=Pending+delivery', <Truck size={17} />],
    ['receivables', 'Payments to collect', rec.length, '/receivables?due=Open', <IndianRupee size={17} />],
  ]

  const attention = [
    { show: money, count: overdueRec.length, text: 'Customer payments overdue', to: '/receivables?status=Overdue', tone: 'red' },
    { show: can('payables'), count: overduePay.length, text: 'Supplier bills overdue', to: '/due-dates?side=pay', tone: 'red' },
    { show: can('purchase-orders'), count: toReceive.filter((p) => p.expectedDate < t).length, text: 'Late supplier deliveries', to: '/purchase-orders?delivery=Supplier+overdue', tone: 'amber' },
    { show: can('orders'), count: orders.filter((x) => x.status === 'Pending Approval').length, text: 'Sales orders waiting for approval', to: '/orders?status=Pending+Approval', tone: 'amber' },
    { show: can('quotations'), count: db.quotations.filter((q) => q.status === 'Draft').length, text: 'Draft quotations to send', to: '/quotations?status=Draft', tone: 'blue' },
    { show: follow.length > 0, count: follow.length, text: 'Follow-ups to do today', to: can('followups') ? '/followups' : '/payment-followups', tone: 'blue' },
  ].filter((a) => a.show && a.count > 0)

  const byCustomer = new Map<string, number>()
  for (const i of invoices) byCustomer.set(i.customerId, (byCustomer.get(i.customerId) || 0) + invoiceInfo(db, i).total)
  const top = [...byCustomer].sort((a, b) => b[1] - a[1]).slice(0, 5)

  return (
    <>
      <div className="dash">
      <PageHeader title={`Good ${new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 17 ? 'afternoon' : 'evening'}, ${user?.name.split(' ')[0]}`} subtitle={`Business overview as on ${fmtDate(t)}`}
        actions={actions.filter(([k]) => canEdit(k)).map(([, to, label]) => <Link key={label} to={to} className={`btn ${to.startsWith('/quotations') ? 'primary' : ''}`}><Plus size={14} />{label}</Link>)} />

      <div className="dash-kpis">
        {money && <Kpi to="/invoices" tone="blue" icon={<TrendingUp size={20} />} label="Total sales" value={inrShort(sum(invoices, (i) => invoiceInfo(db, i).total))} sub={`${inrShort(thisMonth.sales)} this month`} />}
        {money && <Kpi to="/receivables?due=Open" tone="green" icon={<ArrowDownLeft size={20} />} label="Money to collect" value={inrShort(owed)} sub={<><em>{inrShort(sum(overdueRec, (r) => r.outstanding))}</em> overdue</>} />}
        {can('payables') && <Kpi to="/due-dates?side=pay" tone="red" icon={<ArrowUpRight size={20} />} label="Money to pay" value={inrShort(toPay)} sub={<><em>{inrShort(sum(overduePay, (r) => r.outstanding))}</em> overdue</>} />}
        {can('orders') && <Kpi to="/orders" tone="violet" icon={<ClipboardList size={20} />} label="Orders running" value={String(open.length)} sub={`${live.length - open.length} delivered`} />}
      </div>

      <Card title="Where the work stands">
        <div className="dash-flow">
          {flow.filter(([k]) => can(k)).map(([, label, count, to, icon], n) => (
            <Link key={label} to={to} className={count ? 'busy' : ''} style={{ '--i': n } as CSSProperties}><i>{icon}</i><b>{count}</b><span>{label}</span></Link>
          ))}
        </div>
      </Card>

      <div className="dash-row wide-left">
        {money && <Card title="Sales and purchases — last 6 months" action={can('reports') && <RLink to="/reports/monthly">Full report</RLink>}>
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={chart} barGap={2} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
              <defs>{[['dash-sales', '#3b8bf0', '#1f64cc'], ['dash-buy', '#ffb27a', '#f47230']].map(([id, top, bottom]) => <linearGradient key={id} id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={top} /><stop offset="1" stopColor={bottom} /></linearGradient>)}</defs>
              <CartesianGrid vertical={false} stroke="#eef1f6" /><XAxis dataKey="month" fontSize={11.5} tickLine={false} axisLine={{ stroke: '#dfe4ee' }} /><YAxis fontSize={11} width={62} tickFormatter={inrShort} axisLine={false} tickLine={false} />
              <Tooltip formatter={(v) => inr(Number(v))} cursor={{ fill: '#f3f6fb' }} contentStyle={{ borderRadius: 10, border: '1px solid #e7eaf1', boxShadow: '0 10px 24px -12px rgb(16 24 40 / .25)', fontSize: 12.5 }} /><Legend verticalAlign="top" align="right" height={26} iconType="circle" iconSize={8} itemSorter={null} />
              <Bar dataKey="sales" name="Sales" fill="url(#dash-sales)" color="#257de0" maxBarSize={20} radius={[6, 6, 0, 0]} /><Bar dataKey="purchases" name="Purchases" fill="url(#dash-buy)" color="#f47230" maxBarSize={20} radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>}
        <Card title="Needs your attention" flush>
          {attention.length ? <ul className="dash-todo">{attention.map((a) => <li key={a.text}><Link to={a.to}><b className={a.tone}>{a.count}</b><span>{a.text}</span><ChevronRight size={15} /></Link></li>)}</ul> : <Empty text="Nothing needs attention." />}
        </Card>
      </div>

      <div className="dash-row">
        {can('orders') && <Card title="Order status" action={<RLink to="/orders">All orders</RLink>}>
          {stages.length ? <>
            <div className="dash-bar" role="img" aria-label={stages.map((s) => `${s.name} ${s.count}`).join(', ')}>
              {stages.map((s) => <Link key={s.name} to={`/orders?status=${encodeURIComponent(s.name)}`} title={`${s.name}: ${s.count}`} style={{ flexGrow: s.count, background: STATUS_COLORS[s.name] }} />)}
            </div>
            <ul className="dash-key">{stages.map((s) => <li key={s.name}><Link to={`/orders?status=${encodeURIComponent(s.name)}`}><i style={{ background: STATUS_COLORS[s.name] }} /><span>{s.name}</span><b>{s.count}</b><small>{Math.round(s.count * 100 / live.length)}%</small></Link></li>)}</ul>
          </> : <Empty text="No orders yet." />}
        </Card>}

        {money && <Card title="Money to collect — how late" action={<RLink to="/receivables">Details</RLink>}>
          {owed > 0 ? <div className="dash-donut">
            <div className="donut-ring">
              <ResponsiveContainer width="100%" height={190}>
                <PieChart>
                  <Pie data={ages.filter((a) => a.value)} dataKey="value" nameKey="name" innerRadius={58} outerRadius={84} stroke="#fff" strokeWidth={2} startAngle={90} endAngle={-270}>
                    {ages.filter((a) => a.value).map((a) => <Cell key={a.name} fill={a.colour} />)}
                  </Pie>
                  <Tooltip formatter={(v) => inr(Number(v))} />
                </PieChart>
              </ResponsiveContainer>
              <div className="donut-total"><b>{inrShort(owed)}</b><small>Total</small></div>
            </div>
            <ul className="dash-key">{ages.map((a) => <li key={a.name}><div><i style={{ background: a.colour }} /><span>{a.name}</span><b>{inrShort(a.value)}</b></div></li>)}</ul>
          </div> : <Empty text="Nothing to collect." />}
        </Card>}
      </div>

      <div className="dash-row">
        {money && <Card title="Top customers" action={<RLink to="/customers">All customers</RLink>}>
          {top.length ? <ul className="dash-top">{top.map(([id, value], n) => <li key={id}><Link to={`/customers/${id}`}><i>{n + 1}</i><span>{cname(db, id)}</span><b>{inrShort(value)}</b><div className="meter"><div style={{ width: `${value * 100 / top[0][1]}%` }} /></div></Link></li>)}</ul> : <Empty text="No sales yet." />}
        </Card>}

        {can('orders') && <Card title="Latest orders" flush action={<RLink to="/orders">All orders</RLink>}>
          {live.length ? <ul className="list">{[...live].sort((a, b) => b.o.date.localeCompare(a.o.date)).slice(0, 5).map(({ o, status }) => (
            <li key={o.id}><div><RLink to={`/orders/${o.id}`}>{cname(db, o.customerId)}</RLink><small>{o.code} · {inr(docTotals(o).grand)}</small></div><div className="right"><Badge status={status} /></div></li>
          ))}</ul> : <Empty text="No orders yet." />}
        </Card>}
      </div>
      </div>
    </>
  )
}

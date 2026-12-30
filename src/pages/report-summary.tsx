/** The overview above every report: four figures, one chart and a top-five list, all following the filters. */
import type { ReactNode } from 'react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { CircleCheck, Clock, IndianRupee, Layers, Percent } from 'lucide-react'
import { inr, inrShort, ORDER_STATUSES, sum } from '../domain/calc'
import type { TableView } from '../ui/table'
import { Card, Empty } from '../ui/ui'

type Row = Record<string, any> & { id: string }
type Calc = (rows: Row[]) => number
interface Kpi { label: string; value: string | number; sub?: string; tone?: Tone }
type Tone = 'grey' | 'green' | 'blue' | 'amber'
interface Spec {
  cards: (rows: Row[]) => Kpi[]
  chart: {
    type: 'bar' | 'column' | 'stacked' | 'donut' | 'area' | 'line'
    title: string; by: string | ((r: Row) => string); series: [string, Calc][]; money?: boolean
    /** Fixed order of the groups; keepAll also shows the empty ones. */
    order?: string[]; keepAll?: boolean
    /** Rows are already in the right order. */
    asIs?: boolean
  }
  rank: { title: string; by: string; value: Calc; show: 'money' | 'count' | 'percent'; sub?: (rows: Row[]) => string; filter?: string }
}

const count: Calc = (rows) => rows.length
const total = (key: string): Calc => (rows) => sum(rows, (r) => Number(r[key]) || 0)
const where = (test: (r: Row) => unknown) => (rows: Row[]) => rows.filter((r) => test(r))
const unique = (rows: Row[], key: string) => new Set(rows.map((r) => r[key])).size
const percent = (part: number, whole: number) => whole ? part * 100 / whole : 0
const pct = (part: number, whole: number) => whole ? `${percent(part, whole).toFixed(1)}%` : '—'
const average = (rows: Row[], key: string) => { const got = rows.filter((r) => r[key] !== '' && r[key] != null); return got.length ? (total(key)(got) / got.length).toFixed(1) : '—' }

const monthName = (key: string) => new Date(`${key}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })
const byMonth = (r: Row) => String(r.date).slice(0, 7)
export const AGES = ['Not yet due', '1–30 days late', '31–60 days late', 'Over 60 days']
export const age = (r: Row) => AGES[!r.overdueDays ? 0 : r.overdueDays <= 30 ? 1 : r.overdueDays <= 60 ? 2 : 3]

const figure = (label: string, value: string | number, sub?: string, tone: Tone = 'grey'): Kpi => ({ label, value, sub, tone })
const rupees = (label: string, value: number, sub?: string, tone: Tone = 'blue') => figure(label, inrShort(value), sub, tone)

const unpaid = (noun: string, owed: string, done: string) => (rows: Row[]) => {
  const late = where((r) => r.overdueDays > 0)(rows)
  return [figure(`Unpaid ${noun}`, rows.length), rupees(owed, total('outstanding')(rows)), rupees('Overdue', total('outstanding')(late), `${late.length} ${noun}`, 'amber'), rupees(done, total('paid')(rows), 'Part payments', 'green')]
}

export const SUMMARIES: Record<string, Spec> = {
  'lead-conversion': {
    cards: (rows) => {
      const won = where((r) => r.converted === 'Yes')(rows)
      const open = where((r) => r.converted !== 'Yes' && r.status !== 'Lost')(rows)
      return [figure('Total Leads', rows.length), figure('Converted', won.length, 'Became customers', 'green'), figure('Conversion Rate', pct(won.length, rows.length), undefined, 'blue'),
        figure('Open Pipeline', open.length, `${where((r) => r.status === 'Negotiation')(open).length} in negotiation`, 'amber')]
    },
    chart: { type: 'column', title: 'Leads by Source', by: 'source', series: [['Total', count], ['Converted', (rows) => where((r) => r.converted === 'Yes')(rows).length]] },
    rank: { title: 'Salesperson Conversion', by: 'person', show: 'percent', filter: 'person', value: (rows) => percent(where((r) => r.converted === 'Yes')(rows).length, rows.length), sub: (rows) => `${rows.length} leads` },
  },
  quotations: {
    cards: (rows) => {
      const won = where((r) => r.status === 'Accepted')(rows), lost = where((r) => r.status === 'Rejected')(rows)
      return [figure('Quotations', rows.length), rupees('Quoted Value', total('value')(rows)), rupees('Accepted Value', total('value')(won), `${won.length} accepted`, 'green'), figure('Win Rate', pct(won.length, won.length + lost.length), 'Of decided quotations', 'amber')]
    },
    chart: { type: 'donut', title: 'Quotations by Status', by: 'status', series: [['Quotations', count]] },
    rank: { title: 'Top Customers', by: 'customer', value: total('value'), show: 'money', filter: 'customer' },
  },
  'customer-sales': {
    cards: (rows) => [figure('Invoices', rows.length), rupees('Total Sales', total('total')(rows), 'Including GST'), rupees('GST', total('gst')(rows), undefined, 'amber'), rupees('Average Invoice', rows.length ? total('total')(rows) / rows.length : 0, undefined, 'green')],
    chart: { type: 'area', title: 'Sales Trend', by: byMonth, series: [['Sales', total('total')]], money: true },
    rank: { title: 'Top Customers', by: 'customer', value: total('total'), show: 'money', filter: 'customer' },
  },
  'product-sales': {
    cards: (rows) => [rupees('Sales Value', total('value')(rows), 'Excluding GST'), figure('Products Sold', unique(rows, 'product'), undefined, 'green'), figure('Customers', unique(rows, 'customer')), figure('Invoice Lines', rows.length, undefined, 'amber')],
    chart: { type: 'bar', title: 'Sales by Category', by: 'category', series: [['Sales', total('value')]], money: true },
    rank: { title: 'Top Products', by: 'product', value: total('value'), show: 'money', filter: 'product' },
  },
  purchases: {
    cards: (rows) => {
      const live = where((r) => r.status !== 'Cancelled')(rows), pending = where((r) => r.status !== 'Received')(live)
      return [figure('Purchase Orders', live.length), rupees('Purchase Value', total('total')(live)), rupees('GST', total('gst')(live), undefined, 'green'), figure('Still Pending', pending.length, `${inrShort(total('total')(pending))} to receive`, 'amber')]
    },
    chart: { type: 'column', title: 'Purchases by Month', by: byMonth, series: [['Purchases', total('total')]], money: true },
    rank: { title: 'Top Suppliers', by: 'supplier', value: total('total'), show: 'money', filter: 'supplier' },
  },
  'rate-comparison': {
    cards: (rows) => [figure('Rates Received', rows.length), figure('Suppliers', unique(rows, 'supplier'), undefined, 'blue'), figure('Products', unique(rows, 'product'), undefined, 'green'), figure('Avg. Delivery', `${average(rows, 'days')} days`, undefined, 'amber')],
    chart: { type: 'donut', title: 'Rates by Category', by: 'category', series: [['Rates', count]] },
    rank: { title: 'Most Quoting Suppliers', by: 'supplier', value: count, show: 'count', filter: 'supplier' },
  },
  'supplier-performance': {
    cards: (rows) => [figure('Suppliers', rows.length), rupees('Order Value', total('value')(rows)), figure('Avg. On-time', `${average(rows, 'ontime')}%`, undefined, 'green'), figure('Avg. Rating', average(rows, 'rating'), 'Out of 5', 'amber')],
    chart: { type: 'bar', title: 'Order Value by Category', by: 'category', series: [['Order value', total('value')]], money: true },
    rank: { title: 'Top Suppliers', by: 'name', value: total('value'), show: 'money' },
  },
  'order-status': {
    cards: (rows) => {
      const live = where((r) => r.status !== 'Cancelled')(rows), done = where((r) => ['Delivered', 'Completed'].includes(r.status))(live)
      return [figure('Sales Orders', live.length), rupees('Order Value', total('value')(live)), figure('Delivered', done.length, pct(done.length, live.length), 'green'), figure('In Progress', live.length - done.length, undefined, 'amber')]
    },
    chart: { type: 'column', title: 'Orders by Stage', by: 'status', series: [['Orders', count]], order: ORDER_STATUSES },
    rank: { title: 'Top Customers', by: 'customer', value: total('value'), show: 'money', filter: 'customer' },
  },
  delivery: {
    cards: (rows) => {
      const done = where((r) => r.actual)(rows), onTime = where((r) => r.actual <= r.expected)(done)
      return [figure('Challans', rows.length), figure('Delivered', done.length, undefined, 'green'), figure('On Time', pct(onTime.length, done.length), `${onTime.length} of ${done.length}`, 'blue'), figure('Not Yet Delivered', rows.length - done.length, undefined, 'amber')]
    },
    chart: { type: 'donut', title: 'Deliveries by Result', by: (r) => String(r.result).replace(' (overdue)', '').replace('On time: done', 'On time'), series: [['Challans', count]] },
    rank: { title: 'Transporters', by: 'transporter', value: count, show: 'count', filter: 'transporter' },
  },
  'job-work': {
    cards: (rows) => [figure('Job Works', rows.length), rupees('Total Cost', total('total')(rows)), rupees('Transport', total('transport')(rows), undefined, 'amber'), figure('Still Open', where((r) => !['Completed', 'Material Received'].includes(r.status))(rows).length, undefined, 'green')],
    chart: { type: 'stacked', title: 'Cost by Process', by: 'process', series: [['Processing', total('processing')], ['Transport', total('transport')]], money: true },
    rank: { title: 'Vendors', by: 'vendor', value: total('total'), show: 'money', filter: 'vendor' },
  },
  'customer-outstanding': {
    cards: unpaid('invoices', 'To Receive', 'Received'),
    chart: { type: 'column', title: 'How Old Are the Dues', by: age, series: [['Outstanding', total('outstanding')]], money: true, order: AGES, keepAll: true },
    rank: { title: 'Highest Dues', by: 'party', value: total('outstanding'), show: 'money', filter: 'customer' },
  },
  'supplier-payables': {
    cards: unpaid('bills', 'To Pay', 'Paid'),
    chart: { type: 'donut', title: 'Payable by Status', by: 'status', series: [['Outstanding', total('outstanding')]], money: true },
    rank: { title: 'Highest Payables', by: 'party', value: total('outstanding'), show: 'money', filter: 'supplier' },
  },
  profitability: {
    cards: (rows) => [figure('Invoiced Orders', rows.length), rupees('Revenue', total('revenue')(rows), 'Excluding GST'), rupees('Profit', total('profit')(rows), undefined, 'green'), figure('Margin', pct(total('profit')(rows), total('revenue')(rows)), undefined, 'amber')],
    chart: { type: 'line', title: 'Revenue and Profit Trend', by: byMonth, series: [['Revenue', total('revenue')], ['Profit', total('profit')]], money: true },
    rank: { title: 'Most Profitable Orders', by: 'code', value: total('profit'), show: 'money', sub: (rows) => rows[0].customer },
  },
  monthly: {
    cards: (rows) => [rupees('Sales', total('sales')(rows), 'Excluding GST'), rupees('Purchases', total('purchases')(rows), undefined, 'amber'), rupees('Sales − Purchases', total('net')(rows), undefined, total('net')(rows) < 0 ? 'amber' : 'green'), figure('Months', rows.length)],
    chart: { type: 'column', title: 'Sales and Purchases by Month', by: 'month', series: [['Sales', total('sales')], ['Purchases', total('purchases')]], money: true, asIs: true },
    rank: { title: 'Sales by Financial Year', by: 'year', value: total('sales'), show: 'money', filter: 'year' },
  },
}

// Categorical order from the data-viz reference palette, checked for colour-blind separation.
const COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac']
const OTHER = '#9aa3b2'
/** A status keeps the colour of its meaning: green finished, yellow being worked on, orange waiting, red a problem. */
export const STATUS_COLORS: Record<string, string> = {
  'Pending Approval': '#9aa3b2', 'Approved': '#257de0', 'Purchase Pending': '#f47230', 'Partially Purchased': '#f79d5c', 'Material Received': '#00a3a3',
  'Processing': '#f2b705', 'Ready for Dispatch': '#257de0', 'Partially Dispatched': '#6a4ce2', 'Dispatched': '#4a3aa7',
  'Delivered': '#4cbb80', 'Completed': '#0f8a4b', 'Cancelled': '#d64545',
  'Accepted': '#0f8a4b', 'Submitted': '#257de0', 'Draft': '#9aa3b2', 'Superseded': '#c3c9d4', 'Rejected': '#d64545',
  'On time': '#0f8a4b', 'In Transit': '#257de0', 'Prepared': '#f2b705', 'Delayed': '#d64545',
  'Overdue': '#d64545', 'Unpaid': '#f2b705', 'Partially Paid': '#257de0', 'Paid': '#0f8a4b',
  'Not yet due': '#0f8a4b', '1–30 days late': '#f2b705', '31–60 days late': '#f47230', 'Over 60 days': '#d64545',
}
const ICONS: Record<Tone, ReactNode> = { grey: <Layers size={15} />, blue: <IndianRupee size={15} />, green: <CircleCheck size={15} />, amber: <Clock size={15} /> }

function grouped(rows: Row[], by: string | ((r: Row) => string)) {
  const map = new Map<string, Row[]>()
  for (const r of rows) { const name = typeof by === 'function' ? by(r) : String(r[by] || 'Other'); map.set(name, [...(map.get(name) || []), r]) }
  return [...map]
}

/** Turns the rows into the points the chart draws: months in date order, stages in flow order, otherwise largest first. */
function chartData(rows: Row[], { type, by, series, order, keepAll, asIs }: Spec['chart']) {
  const groups = new Map(grouped(rows, by))
  let names = [...groups.keys()]
  const months = by === byMonth
  if (months && names.length) {
    // Every month between the first and the last, so a quiet month shows as zero.
    names.sort()
    const [from, to] = [names[0], names[names.length - 1]]
    names = []
    for (let [y, m] = from.split('-').map(Number); ; m === 12 ? (y++, m = 1) : m++) {
      const key = `${y}-${String(m).padStart(2, '0')}`
      names.push(key)
      if (key >= to) break
    }
  }
  if (order) names = keepAll ? order : order.filter((n) => groups.has(n))
  const points = names.map((name) => ({ name: months ? monthName(name) : name, ...Object.fromEntries(series.map(([label, calc]) => [label, calc(groups.get(name) || [])])) }) as Record<string, any>)
  if (months || asIs) return points.slice(-12)
  if (order) return points
  const first = series[0][0]
  points.sort((a, b) => b[first] - a[first])
  if (type !== 'donut') return points.slice(0, 8)
  // A ring stays readable with five slices; the rest are added together.
  return points.length > 5 ? [...points.slice(0, 4), { name: 'All others', [first]: points.slice(4).reduce((n, p) => n + p[first], 0) }] : points
}

/** Splits a name at the space that leaves the two lines most even. */
function twoLines(name: string) {
  const words = name.split(' ')
  if (words.length < 2 || name.length <= 10) return [name]
  const cuts = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')])
  return cuts.sort((a, b) => Math.max(a[0].length, a[1].length) - Math.max(b[0].length, b[1].length))[0]
}

function TwoLineName({ x, y, payload }: { x?: number; y?: number; payload?: { value: string } }) {
  return (
    <text x={x} y={y} textAnchor="middle" fill="#666" fontSize={10.5}>
      {twoLines(String(payload?.value ?? '')).map((line, i) => <tspan key={i} x={x} dy={i ? 13 : 11}>{line}</tspan>)}
    </text>
  )
}

function Chart({ spec, rows, names }: { spec: Spec['chart']; rows: Row[]; /** Every group, so a filter never repaints one. */ names: string[] }) {
  const { type, series, money } = spec
  const data = chartData(rows, spec)
  const format = (n: number) => money ? inr(n) : String(n)
  const axis = (n: number) => money ? inrShort(n) : String(n)
  if (!data.length) return <Empty text="Nothing to show." />

  const tooltip = <Tooltip formatter={(v) => format(Number(v))} cursor={type === 'line' || type === 'area' ? { stroke: '#c5ccd8' } : { fill: '#f1f4f9' }} />
  const legend = series.length > 1 && <Legend verticalAlign="top" align="right" height={24} itemSorter={null} iconType="circle" iconSize={8} />
  const grid = <CartesianGrid horizontal={type !== 'bar'} vertical={type === 'bar'} stroke="#e9ecf2" />
  const valueAxis = { fontSize: 11, tickFormatter: axis, tickLine: false, axisLine: false, allowDecimals: false }
  const nameAxis = { dataKey: 'name', fontSize: 11, tickLine: false, interval: 0 } as const
  const margin = { top: 6, right: 28, bottom: 0, left: 0 }

  if (type === 'donut') {
    const key = series[0][0]
    const whole = data.reduce((n, p) => n + p[key], 0)
    // Each group keeps its own colour; one ranked past the palette takes a colour not on screen.
    const taken = new Set(data.map((p) => names.indexOf(p.name)))
    const free = COLORS.filter((_, i) => !taken.has(i))
    const extra = data.filter((p) => p.name !== 'All others' && names.indexOf(p.name) >= COLORS.length).map((p) => p.name)
    const colour = (name: string) => name === 'All others' ? OTHER : STATUS_COLORS[name] ?? COLORS[names.indexOf(name)] ?? free[extra.indexOf(name)] ?? OTHER
    return (
      <div className="donut">
        <div className="donut-ring">
          <ResponsiveContainer width="100%" height={210}>
            <PieChart>
              <Pie data={data} dataKey={key} nameKey="name" innerRadius={62} outerRadius={92} stroke="#fff" strokeWidth={2} startAngle={90} endAngle={-270}>
                {data.map((p) => <Cell key={p.name} fill={colour(p.name)} />)}
              </Pie>
              <Tooltip formatter={(v) => format(Number(v))} />
            </PieChart>
          </ResponsiveContainer>
          <div className="donut-total"><b>{axis(whole)}</b><small>Total</small></div>
        </div>
        <ul>{data.map((p) => <li key={p.name}><i style={{ background: colour(p.name) }} /><span>{p.name}</span><b>{axis(p[key])}</b><small>{Math.round(percent(p[key], whole))}%</small></li>)}</ul>
      </div>
    )
  }

  return (
    <ResponsiveContainer width="100%" height={type === 'column' ? 236 : 220}>
      {type === 'line' ? (
        <LineChart data={data} margin={margin}>{grid}<XAxis {...nameAxis} /><YAxis {...valueAxis} width={62} />{tooltip}{legend}
          {series.map(([label], i) => <Line key={label} dataKey={label} type="monotone" stroke={COLORS[i]} strokeWidth={2} dot={{ r: 4, fill: COLORS[i] }} />)}
        </LineChart>
      ) : type === 'area' ? (
        <AreaChart data={data} margin={margin}>{grid}<XAxis {...nameAxis} /><YAxis {...valueAxis} width={62} />{tooltip}{legend}
          {series.map(([label], i) => <Area key={label} dataKey={label} type="monotone" stroke={COLORS[i]} strokeWidth={2} fill={COLORS[i]} fillOpacity={0.14} dot={{ r: 4, fill: COLORS[i] }} />)}
        </AreaChart>
      ) : type === 'bar' ? (
        <BarChart data={data} layout="vertical" margin={margin}>{grid}<XAxis type="number" {...valueAxis} />
          <YAxis type="category" {...nameAxis} width={138} tickFormatter={(v: string) => v.length > 18 ? v.slice(0, 17) + '…' : v} />{tooltip}{legend}
          {series.map(([label], i) => <Bar key={label} dataKey={label} fill={COLORS[i]} maxBarSize={16} radius={[0, 4, 4, 0]} />)}
        </BarChart>
      ) : (
        <BarChart data={data} margin={margin} barGap={2}>{grid}<XAxis {...nameAxis} height={38} tick={<TwoLineName />} /><YAxis {...valueAxis} width={money ? 62 : 32} />{tooltip}{legend}
          {series.map(([label], i) => <Bar key={label} dataKey={label} stackId={type === 'stacked' ? 'all' : undefined} fill={COLORS[i]} maxBarSize={type === 'stacked' ? 46 : series.length > 1 ? 14 : 38}
            stroke={type === 'stacked' ? '#fff' : undefined} strokeWidth={type === 'stacked' ? 2 : 0} radius={type === 'stacked' && i < series.length - 1 ? 0 : [4, 4, 0, 0]}>
            {series.length === 1 && data.map((p) => <Cell key={p.name} fill={STATUS_COLORS[p.name] ?? COLORS[i]} />)}
          </Bar>)}
        </BarChart>
      )}
    </ResponsiveContainer>
  )
}

export function Summary({ report, view, all, cardsOnly }: { report: string; view: TableView<Row>; all: Row[]; /** Leave out the chart and the top-five list. */ cardsOnly?: boolean }) {
  const { cards, chart, rank } = SUMMARIES[report]
  const { shown, selected, select } = view
  const names = grouped(all, chart.by).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])).map(([name]) => name)
  const top = grouped(rank.filter ? view.without(rank.filter) : shown, rank.by)
    .map(([name, rows]) => ({ name, value: rank.value(rows), sub: rank.sub?.(rows) })).sort((a, b) => b.value - a.value).slice(0, 5)
  const max = rank.show === 'percent' ? 100 : Math.max(1, ...top.map((t) => t.value))
  return (
    <>
      <div className="kpis">
        {cards(shown).map((k) => (
          <div key={k.label} className={`kpi ${k.tone}`}>
            <div className="kpi-top"><span>{k.label}</span><i>{k.label.includes('Rate') || k.label === 'Margin' || k.label === 'On Time' ? <Percent size={15} /> : ICONS[k.tone!]}</i></div>
            <b>{k.value}</b>
            <small>{k.sub || '\u00a0'}</small>
          </div>
        ))}
      </div>
      {!cardsOnly && <div className="overview">
        <Card title={chart.title}>
          <Chart spec={chart} rows={shown} names={names} />
        </Card>
        <Card title={rank.title}>
          {top.map((t) => {
            const on = !!rank.filter && selected[rank.filter] === t.name
            const body = <>
              <span title={t.name}>{t.name}{t.sub && <small> · {t.sub}</small>}</span>
              <b>{rank.show === 'money' ? inrShort(t.value) : rank.show === 'percent' ? `${Math.round(t.value)}%` : t.value}</b>
              <div className="meter"><div style={{ width: `${Math.max(0, t.value) * 100 / max}%` }} /></div>
            </>
            return rank.filter
              ? <button key={t.name} type="button" className={`rank ${on ? 'on' : ''}`} aria-pressed={on} title="Click to filter the table" onClick={() => select(rank.filter!, on ? '' : t.name)}>{body}</button>
              : <div key={t.name} className="rank">{body}</div>
          })}
          {!top.length && <Empty text="Nothing to show." />}
        </Card>
      </div>}
    </>
  )
}

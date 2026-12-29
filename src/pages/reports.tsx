/** Every report is a filterable table with date range and CSV export. */
import { Link, useParams } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { DB } from '../data/types'
import * as A from '../domain/actions'
import { docTotals, inr, inrShort, lineAmounts, monthly, orderProfit, orderStatus, poStatus, poTotals, quoteCalc, sum } from '../domain/calc'
import { useApp } from '../app/store'
import { Card, PageHeader } from '../ui/ui'
import { DataTable, type Column, type Filter } from '../ui/table'
import { cname, ename, LEAD_STATUSES, pname, sname } from './common'
import { supplierStats } from './masters'
import { payables, receivables } from './finance'

type Row = Record<string, any> & { id: string }
interface Report { key: string; title: string; about: string; build: (db: DB) => { rows: Row[]; columns: Column<Row>[]; filters?: Filter<Row>[]; date?: boolean } }

const col = (label: string, k: string, type?: Column<Row>['type'], total?: boolean): Column<Row> => ({ label, get: (r) => r[k] ?? '', type, total })
const fil = (key: string, label: string, k: string): Filter<Row> => ({ key, label, get: (r) => r[k] })
const category = (db: DB, productId: string) => A.byId(db.categories, A.byId(db.products, productId)?.categoryId)?.name || 'Other'
const invoiceLines = (db: DB) => db.invoices.filter((i) => !i.cancelled).flatMap((i) => i.items.map((l) => ({ i, l })))

export const REPORTS: Report[] = [
  { key: 'lead-conversion', title: 'Lead Conversion', about: 'Leads by source, salesperson and outcome', build: (db) => ({
    rows: db.leads.map((l) => ({ id: l.id, code: l.code, date: l.createdAt, company: l.company, source: l.source, person: ename(db, l.salesId), status: l.status, converted: l.customerId || l.status === 'Converted' ? 'Yes' : 'No' })),
    columns: [col('Lead', 'code'), col('Created', 'date', 'date'), col('Company', 'company'), col('Source', 'source'), col('Salesperson', 'person'), col('Status', 'status', 'status'), col('Converted', 'converted')],
    filters: [{ key: 'status', label: 'Status', get: (r) => r.status, options: LEAD_STATUSES }, fil('source', 'Source', 'source'), fil('converted', 'Converted', 'converted')], date: true }) },
  { key: 'inquiries', title: 'Inquiry Report', about: 'Inquiries by status and customer', build: (db) => ({
    rows: db.inquiries.map((i) => ({ id: i.id, code: i.code, date: i.date, customer: cname(db, i.customerId), source: i.source, items: i.items.length, person: ename(db, i.salesId), status: i.status })),
    columns: [col('Inquiry', 'code'), col('Date', 'date', 'date'), col('Customer', 'customer'), col('Source', 'source'), col('Products', 'items', 'number', true), col('Salesperson', 'person'), col('Status', 'status', 'status')],
    filters: [fil('status', 'Status', 'status'), fil('customer', 'Customer', 'customer')], date: true }) },
  { key: 'quotations', title: 'Quotation Report', about: 'Quoted value and outcome', build: (db) => ({
    rows: db.quotations.map((q) => ({ id: q.id, code: q.code, date: q.date, customer: cname(db, q.customerId), value: docTotals(q).grand, margin: docTotals(q).profit, status: q.status })),
    columns: [col('Quotation', 'code'), col('Date', 'date', 'date'), col('Customer', 'customer'), col('Value', 'value', 'money', true), col('Est. margin', 'margin', 'money', true), col('Status', 'status', 'status')],
    filters: [fil('status', 'Status', 'status'), fil('customer', 'Customer', 'customer')], date: true }) },
  { key: 'rate-comparison', title: 'Supplier Rate Comparison', about: 'Every supplier rate by product', build: (db) => ({
    rows: db.supplierQuotes.map((q) => { const a = quoteCalc(q); return { id: q.id, date: q.date, product: pname(db, q.productId), category: category(db, q.productId), supplier: sname(db, q.supplierId), qty: q.qty, rate: q.unitRate, landed: a.unitLanded, days: q.deliveryDays, terms: q.paymentTerms, selected: db.costings.some((c) => c.quoteId === q.id) ? 'Selected' : '' } }),
    columns: [col('Date', 'date', 'date'), col('Product', 'product'), col('Supplier', 'supplier'), col('Qty', 'qty', 'number'), col('Rate', 'rate', 'money'), col('Landed / unit', 'landed', 'money'), col('Days', 'days', 'number'), col('Terms', 'terms'), col('Chosen', 'selected', 'status')],
    filters: [fil('product', 'Product', 'product'), fil('supplier', 'Supplier', 'supplier'), fil('category', 'Category', 'category')], date: true }) },
  { key: 'customer-sales', title: 'Customer Sales', about: 'Invoiced sales per invoice and customer', build: (db) => ({
    rows: db.invoices.filter((i) => !i.cancelled).map((i) => { const t = docTotals(i); return { id: i.id, date: i.date, code: i.code, customer: cname(db, i.customerId), industry: A.byId(db.customers, i.customerId)?.industry, taxable: t.taxable + t.other, gst: t.gst, total: t.grand } }),
    columns: [col('Date', 'date', 'date'), col('Invoice', 'code'), col('Customer', 'customer'), col('Industry', 'industry'), col('Taxable', 'taxable', 'money', true), col('GST', 'gst', 'money', true), col('Total', 'total', 'money', true)],
    filters: [fil('customer', 'Customer', 'customer'), fil('industry', 'Industry', 'industry')], date: true }) },
  { key: 'purchases', title: 'Purchase Report', about: 'Purchase orders by supplier', build: (db) => ({
    rows: db.purchaseOrders.map((p) => { const t = poTotals(p); return { id: p.id, date: p.date, code: p.code, supplier: sname(db, p.supplierId), taxable: t.taxable + t.other, gst: t.gst, total: t.grand, status: poStatus(db, p) } }),
    columns: [col('Date', 'date', 'date'), col('PO', 'code'), col('Supplier', 'supplier'), col('Taxable', 'taxable', 'money', true), col('GST', 'gst', 'money', true), col('Total', 'total', 'money', true), col('Status', 'status', 'status')],
    filters: [fil('supplier', 'Supplier', 'supplier'), fil('status', 'Status', 'status')], date: true }) },
  { key: 'product-sales', title: 'Product-wise Sales', about: 'Quantity and value sold per product', build: (db) => ({
    rows: invoiceLines(db).map(({ i, l }) => ({ id: i.id + l.id, date: i.date, product: pname(db, l.productId), category: category(db, l.productId), customer: cname(db, i.customerId), qty: l.qty, unit: l.unit, value: lineAmounts(l).taxable })),
    columns: [col('Date', 'date', 'date'), col('Product', 'product'), col('Category', 'category'), col('Customer', 'customer'), col('Qty', 'qty', 'number'), col('Unit', 'unit'), col('Value', 'value', 'money', true)],
    filters: [fil('product', 'Product', 'product'), fil('category', 'Category', 'category'), fil('customer', 'Customer', 'customer')], date: true }) },
  { key: 'supplier-performance', title: 'Supplier Performance', about: 'Orders, punctuality, rejections and rating', build: (db) => ({
    rows: db.suppliers.map((s) => { const x = supplierStats(db, s.id); return { id: s.id, name: s.company, category: s.category, rating: s.rating, quotes: x.quotes, orders: x.orders, value: x.value, ontime: x.onTimePct ?? '', reject: x.rejectPct ?? '' } }).filter((r) => r.quotes || r.orders),
    columns: [col('Supplier', 'name'), col('Category', 'category'), col('Rating', 'rating', 'number'), col('Quotations', 'quotes', 'number'), col('Orders', 'orders', 'number', true), col('Order value', 'value', 'money', true), col('On-time %', 'ontime', 'number'), col('Rejected %', 'reject', 'number')],
    filters: [fil('category', 'Category', 'category')] }) },
  { key: 'order-status', title: 'Order Status', about: 'Where each sales order stands', build: (db) => ({
    rows: db.orders.map((o) => ({ id: o.id, date: o.date, code: o.code, customer: cname(db, o.customerId), delivery: o.deliveryDate, value: docTotals(o).grand, status: orderStatus(db, o) })),
    columns: [col('Date', 'date', 'date'), col('Order', 'code'), col('Customer', 'customer'), col('Delivery by', 'delivery', 'date'), col('Value', 'value', 'money', true), col('Status', 'status', 'status')],
    filters: [fil('status', 'Status', 'status'), fil('customer', 'Customer', 'customer')], date: true }) },
  { key: 'job-work', title: 'Job Work Cost', about: 'Outside processing and transport cost', build: (db) => ({
    rows: db.jobWorks.map((j) => ({ id: j.id, date: j.sentDate, code: j.code, order: A.byId(db.orders, j.salesOrderId)?.code, product: pname(db, j.productId), vendor: sname(db, j.vendorId), process: j.process, processing: j.processCost, transport: j.transportCost, total: j.processCost + j.transportCost, status: j.status })),
    columns: [col('Sent', 'date', 'date'), col('Job work', 'code'), col('Order', 'order'), col('Product', 'product'), col('Vendor', 'vendor'), col('Process', 'process'), col('Processing', 'processing', 'money', true), col('Transport', 'transport', 'money', true), col('Total', 'total', 'money', true), col('Status', 'status', 'status')],
    filters: [fil('vendor', 'Vendor', 'vendor'), fil('process', 'Process', 'process')], date: true }) },
  { key: 'delivery', title: 'Delivery Report', about: 'Challans, transporters and punctuality', build: (db) => ({
    rows: db.dispatches.map((d) => ({ id: d.id, date: d.date, code: d.code, customer: cname(db, d.customerId), transporter: d.transporter, expected: d.expectedDate, actual: d.actualDate, result: d.actualDate ? (d.actualDate <= d.expectedDate ? 'On time: done' : 'Delayed (overdue)') : d.status, qty: sum(d.items, (i) => i.qty) })),
    columns: [col('Date', 'date', 'date'), col('Challan', 'code'), col('Customer', 'customer'), col('Transporter', 'transporter'), col('Quantity', 'qty', 'number'), col('Expected', 'expected', 'date'), col('Delivered', 'actual', 'date'), col('Result', 'result', 'status')],
    filters: [fil('customer', 'Customer', 'customer'), fil('transporter', 'Transporter', 'transporter')], date: true }) },
  { key: 'customer-outstanding', title: 'Customer Outstanding', about: 'Unpaid and overdue invoices', build: (db) => ({
    rows: receivables(db).filter((r) => r.outstanding > 0).map((r) => ({ ...r })),
    columns: [col('Customer', 'party'), col('Invoice', 'code'), col('Date', 'date', 'date'), col('Due', 'dueDate', 'date'), col('Amount', 'total', 'money', true), col('Received', 'paid', 'money', true), col('Outstanding', 'outstanding', 'money', true), col('Days overdue', 'overdueDays', 'number'), col('Status', 'status', 'status')],
    filters: [fil('customer', 'Customer', 'party'), fil('status', 'Status', 'status')], date: true }) },
  { key: 'supplier-payables', title: 'Supplier Payables', about: 'Bills still to be paid', build: (db) => ({
    rows: payables(db).filter((r) => r.outstanding > 0).map((r) => ({ ...r })),
    columns: [col('Supplier', 'party'), col('Bill', 'code'), col('Date', 'date', 'date'), col('Due', 'dueDate', 'date'), col('Amount', 'total', 'money', true), col('Paid', 'paid', 'money', true), col('Outstanding', 'outstanding', 'money', true), col('Status', 'status', 'status')],
    filters: [fil('supplier', 'Supplier', 'party'), fil('status', 'Status', 'status')], date: true }) },
  { key: 'profitability', title: 'Profitability', about: 'Actual profit on invoiced orders, excluding GST', build: (db) => ({
    rows: db.orders.filter((o) => db.invoices.some((i) => i.salesOrderId === o.id && !i.cancelled)).map((o) => ({ id: o.id, date: o.date, code: o.code, customer: cname(db, o.customerId), ...orderProfit(db, o) })),
    columns: [col('Order date', 'date', 'date'), col('Order', 'code'), col('Customer', 'customer'), col('Revenue', 'revenue', 'money', true), col('Material', 'material', 'money', true), col('Freight', 'freight', 'money', true), col('Processing', 'processing', 'money', true), col('Expenses', 'expenses', 'money', true), col('Profit', 'profit', 'money', true), col('Margin %', 'marginPct', 'number')],
    filters: [fil('customer', 'Customer', 'customer')], date: true }) },
  { key: 'monthly', title: 'Monthly / Yearly Sales & Purchase', about: 'Invoiced sales against purchase bills', build: (db) => ({
    rows: monthly(db, 24).filter((m) => m.sales || m.purchases).map((m) => { const [y, mm] = m.key.split('-').map(Number); const s = mm >= 4 ? y : y - 1; return { id: m.key, month: m.month, year: `FY ${s}-${String(s + 1).slice(2)}`, sales: m.sales, purchases: m.purchases, net: m.sales - m.purchases } }),
    columns: [col('Month', 'month'), col('Financial year', 'year'), col('Sales', 'sales', 'money', true), col('Purchases', 'purchases', 'money', true), col('Sales − purchases', 'net', 'money', true)],
    filters: [fil('year', 'Financial year', 'year')] }) },
]

export function Reports() {
  const { db } = useApp()
  const { key } = useParams()
  const report = REPORTS.find((r) => r.key === key) || REPORTS[0]
  const { rows, columns, filters, date } = report.build(db)
  return (
    <>
      <PageHeader title="Reports" subtitle="Choose a report, filter it and export to CSV" />
      <div className="report">
        <nav className="report-list" aria-label="Reports">{REPORTS.map((r) => <Link key={r.key} to={`/reports/${r.key}`} className={r === report ? 'on' : ''}>{r.title}</Link>)}</nav>
        <div>
          <div className="report-title"><h2>{report.title}</h2><p>{report.about}</p></div>
          {report.key === 'monthly' && <Card title="Last 12 months (excluding GST)">
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={monthly(db, 12)}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e6e9f0" /><XAxis dataKey="month" fontSize={12} /><YAxis fontSize={12} width={70} tickFormatter={inrShort} /><Tooltip formatter={(v) => inr(Number(v))} /><Legend />
                <Bar dataKey="sales" name="Sales" fill="#1f4e9c" radius={[4, 4, 0, 0]} /><Bar dataKey="purchases" name="Purchases" fill="#8fb0e0" radius={[4, 4, 0, 0]} /></BarChart>
            </ResponsiveContainer>
          </Card>}
          <DataTable key={report.key} name={`report-${report.key}`} rows={rows} columns={columns} filters={filters} date={date ? (r) => r.date : undefined} pageSize={25} />
        </div>
      </div>
    </>
  )
}

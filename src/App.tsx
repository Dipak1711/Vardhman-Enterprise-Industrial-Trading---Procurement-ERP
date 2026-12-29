import { Component, type ReactNode } from 'react'
import { HashRouter, Route, Routes, useLocation } from 'react-router-dom'
import { ShieldAlert } from 'lucide-react'
import { AppProvider, repo, useApp } from './app/store'
import { Layout } from './app/Layout'
import { Login } from './app/Login'
import { Card, Empty } from './ui/ui'
import { Dashboard } from './pages/dashboard'
import { Categories, CustomerDetail, Customers, Employees, LeadDetail, Leads, NotFound, ProductDetail, Products, SupplierDetail, Suppliers } from './pages/masters'
import { Inquiries, InquiryDetail, InquiryEditor } from './pages/inquiries'
import { FollowUps, InvoiceDetail, Invoices, OrderEditor, Orders, QuotationDetail, QuotationEditor, Quotations } from './pages/sales'
import { OrderDetail } from './pages/order'
import { CompareList, ComparePage, SupplierQuotes } from './pages/compare'
import { BillDetail, Bills, GrnDetail, Grns, PODetail, POEditor, PurchaseOrders, Requisitions, SupplierPayments } from './pages/procurement'
import { ChallanDetail, Challans, DispatchBoard, Inventory, JobWorkPage, Movements, Tracking } from './pages/operations'
import { DueDates, Expenses, Payables, Receipts, Receivables } from './pages/finance'
import { Reports } from './pages/reports'
import { Backup, CompanySettings, DemoData, DocumentSettings, Roles } from './pages/admin'

const ROUTES: [string, ReactNode][] = [
  ['/', <Dashboard />],
  ['/leads', <Leads />], ['/leads/:id', <LeadDetail />],
  ['/customers', <Customers />], ['/customers/:id', <CustomerDetail />],
  ['/inquiries', <Inquiries />], ['/inquiries/new', <InquiryEditor />], ['/inquiries/:id', <InquiryDetail />], ['/inquiries/:id/edit', <InquiryEditor />],
  ['/quotations', <Quotations />], ['/quotations/new', <QuotationEditor />], ['/quotations/:id', <QuotationDetail />], ['/quotations/:id/edit', <QuotationEditor />],
  ['/orders', <Orders />], ['/orders/new', <OrderEditor />], ['/orders/:id', <OrderDetail />], ['/orders/:id/edit', <OrderEditor />],
  ['/invoices', <Invoices />], ['/invoices/:id', <InvoiceDetail />],
  ['/followups', <FollowUps kind="Sales" />],
  ['/suppliers', <Suppliers />], ['/suppliers/:id', <SupplierDetail />],
  ['/supplier-quotes', <SupplierQuotes />],
  ['/compare', <CompareList />], ['/compare/:id', <ComparePage />],
  ['/requisitions', <Requisitions />],
  ['/purchase-orders', <PurchaseOrders />], ['/purchase-orders/new', <POEditor />], ['/purchase-orders/:id', <PODetail />], ['/purchase-orders/:id/edit', <POEditor />],
  ['/grn', <Grns />], ['/grn/:id', <GrnDetail />],
  ['/bills', <Bills />], ['/bills/:id', <BillDetail />],
  ['/supplier-payments', <SupplierPayments />],
  ['/products', <Products />], ['/products/:id', <ProductDetail />],
  ['/categories', <Categories />], ['/specifications', <Products mode="specifications" />], ['/history', <Products mode="history" />],
  ['/inventory', <Inventory />], ['/movements', <Movements />],
  ['/jobwork', <JobWorkPage />], ['/machining', <JobWorkPage machining />], ['/tracking', <Tracking />], ['/dispatch', <DispatchBoard />],
  ['/challans', <Challans />], ['/challans/:id', <ChallanDetail />],
  ['/receivables', <Receivables />], ['/payables', <Payables />], ['/receipts', <Receipts />], ['/payment-followups', <FollowUps kind="Payment" />], ['/due-dates', <DueDates />], ['/expenses', <Expenses />],
  ['/reports', <Reports />], ['/reports/:key', <Reports />],
  ['/employees', <Employees />], ['/roles', <Roles />], ['/settings', <CompanySettings />], ['/document-settings', <DocumentSettings />], ['/backup', <Backup />], ['/demo-data', <DemoData />],
]

class ErrorBoundary extends Component<{ children: ReactNode }, { error: string }> {
  state = { error: '' }
  static getDerivedStateFromError(e: Error) { return { error: e.message } }
  render() {
    if (!this.state.error) return this.props.children
    return <div className="card crash"><h2>Something went wrong on this screen</h2><p>{this.state.error}</p>
      <button className="btn primary" onClick={() => { location.hash = '#/'; location.reload() }}>Go to dashboard</button>
      <button className="btn" onClick={() => { if (window.confirm('Reset all data to the demo set?')) { repo.reset(); location.reload() } }}>Reset demo data</button></div>
  }
}

/** Switching tabs must not remount the page; changing filters from a link should. */
const stable = (search: string) => {
  const p = new URLSearchParams(search)
  for (const k of ['tab', 'item', 'qt']) p.delete(k)
  return p.toString()
}

function Pages() {
  const { can, user } = useApp()
  const location = useLocation()
  if (!user) return <Login />
  const key = location.pathname.split('/')[1] || 'dashboard'
  const denied = !can(key) || (user.role !== 'Owner' && user.role !== 'Sales' && /^\/(orders|inquiries)\/(new|[^/]+\/edit)/.test(location.pathname))
  return (
    <Layout>
      <ErrorBoundary key={location.pathname}>
        {denied
          ? <Card><div className="denied"><ShieldAlert size={32} /><Empty text={`Your role (${user.role}) does not have access to this page.`} /></div></Card>
          // Remount when the address changes so forms and filters start fresh.
          : <div key={location.pathname + '?' + stable(location.search)}>
              <Routes>{ROUTES.map(([path, element]) => <Route key={path} path={path} element={element} />)}<Route path="*" element={<NotFound />} /></Routes>
            </div>}
      </ErrorBoundary>
    </Layout>
  )
}

export default function App() {
  return <ErrorBoundary><AppProvider><HashRouter><Pages /></HashRouter></AppProvider></ErrorBoundary>
}

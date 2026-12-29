/** Demonstration-level access control only: everything runs in the browser and is not real security. */
import type { Role } from '../data/types.ts'

export interface NavItem { key: string; path: string; label: string }
export const NAV: { group: string; items: NavItem[] }[] = ([
  ['Dashboard', [['dashboard', 'Dashboard']]],
  ['Sales & CRM', [['leads', 'Leads'], ['customers', 'Customers'], ['inquiries', 'Inquiries / RFQs'], ['quotations', 'Quotations'], ['orders', 'Sales Orders'], ['invoices', 'Sales Invoices'], ['followups', 'Follow-ups']]],
  ['Procurement', [['suppliers', 'Suppliers'], ['supplier-quotes', 'Supplier Quotations'], ['compare', 'Rate Comparison'], ['requisitions', 'Requisitions'], ['purchase-orders', 'Purchase Orders'], ['grn', 'Goods Receipt'], ['bills', 'Purchase Bills'], ['supplier-payments', 'Supplier Payments']]],
  ['Products & Inventory', [['products', 'Product Master'], ['categories', 'Categories'], ['specifications', 'Specifications'], ['history', 'Product History'], ['inventory', 'Inventory'], ['movements', 'Stock Movements']]],
  ['Operations & Delivery', [['jobwork', 'Job Work / Processing'], ['machining', 'Machining / Fabrication'], ['tracking', 'Material Tracking'], ['dispatch', 'Dispatch'], ['challans', 'Delivery Challans']]],
  ['Finance', [['receivables', 'Customer Receivables'], ['payables', 'Supplier Payables'], ['receipts', 'Payment Receipts'], ['payment-followups', 'Payment Follow-ups'], ['due-dates', 'Due Dates'], ['expenses', 'Expenses']]],
  ['Reports', [['reports', 'Reports']]],
  ['Settings', [['employees', 'Employees'], ['roles', 'Roles & Permissions'], ['settings', 'Company Settings'], ['document-settings', 'Document Settings'], ['backup', 'Backup & Restore'], ['demo-data', 'Demo Data']]],
] as [string, [string, string][]][]).map(([group, items]) => ({
  group, items: items.map(([key, label]) => ({ key, label, path: key === 'dashboard' ? '/' : `/${key}` })),
}))

const products = ['products', 'categories', 'specifications', 'history']
export const ACCESS: Record<Role, string[] | '*'> = {
  Owner: '*',
  Sales: ['dashboard', 'leads', 'customers', 'inquiries', 'quotations', 'orders', 'followups', ...products],
  Purchase: ['dashboard', 'inquiries', 'suppliers', 'supplier-quotes', 'compare', 'requisitions', 'purchase-orders', 'grn', 'bills', ...products],
  Accounts: ['dashboard', 'invoices', 'bills', 'receivables', 'payables', 'receipts', 'supplier-payments', 'payment-followups', 'due-dates', 'expenses', 'reports'],
  Operations: ['dashboard', 'orders', 'grn', 'inventory', 'movements', 'jobwork', 'machining', 'tracking', 'dispatch', 'challans', ...products],
}
export const allowed = (role: Role, key: string) => ACCESS[role] === '*' || ACCESS[role].includes(key)
export const seesCost = (role: Role) => role === 'Owner' || role === 'Purchase' || role === 'Accounts'

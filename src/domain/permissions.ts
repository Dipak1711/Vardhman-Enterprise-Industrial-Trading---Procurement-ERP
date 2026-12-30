/** Demonstration-level access control only: everything runs in the browser and is not real security. */
import type { Level, Role, RoleAccess, Settings } from '../data/types.ts'

export interface NavItem { key: string; path: string; label: string }
export const NAV: { group: string; items: NavItem[] }[] = ([
  ['Dashboard', [['dashboard', 'Dashboard']]],
  ['Sales & CRM', [['leads', 'Leads'], ['customers', 'Customers'], ['quotations', 'Quotations'], ['orders', 'Sales Orders'], ['invoices', 'Sales Invoices'], ['followups', 'Follow-ups']]],
  ['Procurement', [['suppliers', 'Suppliers'], ['supplier-quotes', 'Supplier Quotations'], ['purchase-orders', 'Purchase Orders'], ['grn', 'Goods Receipt'], ['bills', 'Purchase Bills'], ['supplier-payments', 'Supplier Payments']]],
  ['Products & Inventory', [['products', 'Product Master'], ['categories', 'Categories'], ['specifications', 'Specifications'], ['history', 'Product History'], ['inventory', 'Inventory'], ['movements', 'Stock Movements']]],
  ['Operations & Delivery', [['jobwork', 'Job Work / Processing'], ['machining', 'Machining / Fabrication'], ['tracking', 'Material Tracking'], ['dispatch', 'Dispatch'], ['challans', 'Delivery Challans']]],
  ['Finance', [['receivables', 'Customer Receivables'], ['payables', 'Supplier Payables'], ['receipts', 'Payment Receipts'], ['payment-followups', 'Payment Follow-ups'], ['due-dates', 'Due Dates'], ['expenses', 'Expenses']]],
  ['Reports', [['reports', 'Reports']]],
  ['Settings', [['employees', 'Employees'], ['access', 'Access Control'], ['lists', 'Drop-down Lists'], ['settings', 'Company Settings'], ['document-settings', 'Document Settings'], ['backup', 'Backup & Restore']]],
] as [string, [string, string][]][]).map(([group, items]) => ({
  group, items: items.map(([key, label]) => ({ key, label, path: key === 'dashboard' ? '/' : `/${key}` })),
}))

const products = ['products', 'categories', 'specifications', 'history']
export const ACCESS: Record<Role, string[] | '*'> = {
  Owner: '*',
  Sales: ['dashboard', 'leads', 'customers', 'quotations', 'orders', 'followups', ...products],
  Purchase: ['dashboard', 'suppliers', 'supplier-quotes', 'purchase-orders', 'grn', 'bills', ...products],
  Accounts: ['dashboard', 'invoices', 'bills', 'receivables', 'payables', 'receipts', 'supplier-payments', 'payment-followups', 'due-dates', 'expenses', 'reports'],
  Operations: ['dashboard', 'orders', 'grn', 'inventory', 'movements', 'jobwork', 'machining', 'tracking', 'dispatch', 'challans', ...products],
}

/** Pages with nothing to change: they can only be hidden or read. */
export const VIEW_ONLY = ['reports', 'tracking', 'due-dates']
/** Pages whose access the Owner can set. Settings stays with the Owner, so nobody can give themselves more. */
export const CONFIGURABLE = NAV.filter((g) => g.group !== 'Dashboard' && g.group !== 'Settings')

export function standardAccess(role: Role): RoleAccess {
  const pages: Record<string, Level> = {}
  for (const i of CONFIGURABLE.flatMap((g) => g.items)) {
    const open = ACCESS[role] === '*' || ACCESS[role].includes(i.key)
    pages[i.key] = !open ? 'hidden' : VIEW_ONLY.includes(i.key) ? 'read' : 'write'
  }
  return { pages, cost: role === 'Owner' || role === 'Purchase' || role === 'Accounts' }
}

export const accessOf = (s: Settings, role: Role): RoleAccess => (role !== 'Owner' && s.access?.[role]) || standardAccess(role)

export function levelOf(s: Settings, role: Role, key: string): Level {
  if (role === 'Owner' || key === 'dashboard') return 'write'
  return accessOf(s, role).pages[key] ?? 'hidden'
}

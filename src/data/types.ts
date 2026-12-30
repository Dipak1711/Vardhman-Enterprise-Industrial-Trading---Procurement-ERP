export type Role = 'Owner' | 'Sales' | 'Purchase' | 'Accounts' | 'Operations'

export type Level = 'hidden' | 'read' | 'write'
export interface RoleAccess { pages: Record<string, Level>; cost: boolean }

export interface Attachment { name: string; type: string; data: string }

export interface Employee { id: string; code: string; name: string; role: Role; email: string; mobile: string; active: boolean }

export interface Lead {
  id: string; code: string; company: string; contact: string; mobile: string; email: string
  address: string; city: string; state: string; country: string; industry: string; source: string
  salesId: string; priority: string; status: string; nextFollowUp: string; notes: string
  customerId?: string; createdAt: string
  /** What the lead asked for: product and quantity only, priced later on the quotation. */
  items?: Line[]
}

export interface Customer {
  id: string; code: string; company: string; contact: string; mobile: string; email: string; gstin: string
  billingAddress: string; shippingAddress: string; city: string; state: string; country: string; industry: string
  paymentTerms: string; creditLimit: number; salesId: string; status: string; notes: string
  documents: Attachment[]
}

export interface Supplier {
  id: string; code: string; company: string; contact: string; mobile: string; email: string; address: string
  city: string; state: string; country: string; gstin: string; category: string; productIds: string[]
  paymentTerms: string; bankName: string; accountNo: string; ifsc: string; rating: number; status: string; notes: string
}

export interface Category { id: string; name: string; subcategories: string }

export interface Product {
  id: string; code: string; name: string; categoryId: string; subcategory: string; brand: string; manufacturer: string
  model: string; partNo: string; specs: string; grade: string; dimensions: string; unit: string; hsn: string
  gstRate: number; description: string; preferredSupplierIds: string[]; status: string; reorderLevel: number
  documents?: Attachment[]
}

export interface InquiryItem {
  id: string; productId: string; brand: string; manufacturer: string; model: string; specs: string; grade: string
  size: string; unit: string; qty: number; requiredDate: string; targetPrice: number; remarks: string
}

export interface Inquiry {
  id: string; code: string; date: string; customerId: string; leadId?: string; contact: string; rfqRef: string
  source: string; salesId: string; requiredDate: string; priority: string; status: string; remarks: string
  attachments: Attachment[]; items: InquiryItem[]; history: { at: string; text: string }[]
}

export interface SupplierEnquiry { id: string; code: string; inquiryId: string; supplierId: string; date: string }

export interface SupplierQuote {
  id: string; code: string; supplierId: string; inquiryId?: string; inquiryItemId?: string; productId: string
  ref: string; date: string; qty: number; unitRate: number; discountPct: number; gstRate: number
  freight: number; packing: number; other: number; deliveryDays: number; paymentTerms: string
  validUntil: string; remarks: string; attachments: Attachment[]; copiedFromId?: string
}

/** A saved comparison + costing sheet for one inquiry product. Cost figures are snapshots. */
export interface Costing {
  id: string; code: string; date: string; inquiryId: string; inquiryItemId: string; productId: string
  quoteId: string; supplierId: string; qty: number; basic: number; discount: number; freight: number
  packing: number; otherCharges: number; gst: number; processingCost: number; otherExpense: number
  marginPct: number; customerDiscountPct: number; reason: string
}

export interface Line {
  id: string; productId: string; description: string; unit: string; qty: number; rate: number
  discountPct: number; gstRate: number; costRate: number; supplierId?: string; soItemId?: string; prId?: string
}

export interface Quotation {
  id: string; code: string; baseCode: string; revision: number; date: string; customerId: string; inquiryId?: string
  validUntil: string; paymentTerms: string; deliveryTerms: string; currency: string; items: Line[]
  overallDiscountPct: number; otherCharges: number; notes: string; terms: string
  status: 'Draft' | 'Submitted' | 'Accepted' | 'Rejected' | 'Superseded'
}

export interface SalesOrder {
  id: string; code: string; customerId: string; quotationId?: string; inquiryId?: string; date: string
  customerPO: string; deliveryDate: string; items: Line[]; overallDiscountPct: number; otherCharges: number
  paymentTerms: string; shippingAddress: string; instructions: string; approved: boolean; cancelled: boolean
}

export interface Requisition {
  id: string; code: string; date: string; salesOrderId: string; soItemId: string; productId: string; qty: number
  supplierId: string; requiredDate: string; priority: string; cancelled: boolean
}

export interface PurchaseOrder {
  id: string; code: string; supplierId: string; salesOrderId?: string; date: string; expectedDate: string
  items: Line[]; freight: number; paymentTerms: string; deliveryAddress: string; notes: string
  status: 'Draft' | 'Issued' | 'Cancelled'
}

export interface GrnItem { poItemId: string; productId: string; received: number; accepted: number; rejected: number }
export interface Grn {
  id: string; code: string; poId: string; supplierId: string; date: string; location: string
  items: GrnItem[]; remarks: string
}

export interface Bill {
  id: string; code: string; supplierInvoiceNo: string; supplierId: string; poId: string; grnId: string
  date: string; dueDate: string; taxable: number; tax: number; cancelled: boolean
}

export interface SupplierPayment {
  id: string; code: string; supplierId: string; billId: string; date: string; mode: string
  amount: number; reference: string; notes: string
}

export interface JobWork {
  id: string; code: string; salesOrderId: string; productId: string; qty: number; vendorId: string; process: string
  location: string; sentDate: string; expectedDate: string; processCost: number; transportCost: number
  returnedQty: number; returnDate: string; status: string; remarks: string
}

export interface Dispatch {
  id: string; code: string; salesOrderId: string; customerId: string; date: string; location: string
  transporter: string; vehicle: string; lrNo: string; items: { soItemId: string; productId: string; qty: number }[]
  address: string; expectedDate: string; actualDate: string; status: string
}

export interface Invoice {
  id: string; code: string; customerId: string; salesOrderId: string; date: string; dueDate: string
  paymentTerms: string; items: Line[]; overallDiscountPct: number; otherCharges: number; cancelled: boolean
}

export interface Receipt {
  id: string; code: string; customerId: string; invoiceId: string; date: string; mode: string
  amount: number; reference: string; notes: string
  /** Set when money is taken before the invoice exists; invoiceId is then empty. */
  salesOrderId?: string
}

export interface FollowUp {
  id: string; kind: 'Sales' | 'Payment'; leadId?: string; customerId?: string; invoiceId?: string
  date: string; mode: string; nextDate: string; assignedId: string; priority: string; status: string; notes: string
}

export interface Expense {
  id: string; code: string; date: string; category: string; amount: number; salesOrderId?: string
  mode: string; description: string
}

export interface StockEntry {
  id: string; date: string; productId: string; type: 'Opening' | 'Adjustment In' | 'Material Issue' | 'Transfer'
  qty: number; location: string; toLocation?: string; salesOrderId?: string; remarks: string
}

export interface Activity { id: string; at: string; text: string; link: string; by: string }

export interface Settings {
  companyName: string; tagline: string; address: string; gstin: string; phone: string; email: string
  bankName: string; accountNo: string; ifsc: string
  quoteTerms: string; poTerms: string; invoiceTerms: string; deliveryTerms: string; quoteValidDays: number
  defaultMarginPct: number
  /** Owner's changes to role access and drop-down choices; absent means the built-in ones. */
  access?: Partial<Record<Role, RoleAccess>>
  lists?: Partial<Record<string, string[]>>
}

export interface DB {
  version: number
  settings: Settings
  counters: Record<string, number>
  employees: Employee[]; leads: Lead[]; customers: Customer[]; suppliers: Supplier[]
  categories: Category[]; products: Product[]; inquiries: Inquiry[]; enquiries: SupplierEnquiry[]
  supplierQuotes: SupplierQuote[]; costings: Costing[]; quotations: Quotation[]; orders: SalesOrder[]
  requisitions: Requisition[]; purchaseOrders: PurchaseOrder[]; grns: Grn[]; bills: Bill[]
  supplierPayments: SupplierPayment[]; jobWorks: JobWork[]; dispatches: Dispatch[]; invoices: Invoice[]
  receipts: Receipt[]; followUps: FollowUp[]; expenses: Expense[]; stockEntries: StockEntry[]; activities: Activity[]
}

export type Collection = {
  [K in keyof DB]: DB[K] extends { id: string }[] ? K : never
}[keyof DB]

export const COLLECTIONS: Collection[] = [
  'employees', 'leads', 'customers', 'suppliers', 'categories', 'products', 'inquiries', 'enquiries',
  'supplierQuotes', 'costings', 'quotations', 'orders', 'requisitions', 'purchaseOrders', 'grns', 'bills',
  'supplierPayments', 'jobWorks', 'dispatches', 'invoices', 'receipts', 'followUps', 'expenses',
  'stockEntries', 'activities',
]

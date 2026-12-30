/** The drop-down choices the Owner can edit in Settings → Drop-down Lists. */
export const DEFAULT_LISTS = {
  paymentTerms: ['Advance', '50% Advance, 50% on Delivery', 'On Delivery', '7 Days', '15 Days', '30 Days', '45 Days', '60 Days'],
  payModes: ['NEFT', 'RTGS', 'IMPS', 'UPI', 'Cheque', 'Cash', 'Demand Draft'],
  leadSources: ['Website', 'Referral', 'IndiaMART', 'Exhibition', 'Cold Call', 'LinkedIn', 'Visit', 'Existing Customer', 'Other'],
  industries: ['Chemicals', 'Pharmaceuticals', 'Automotive', 'Sugar', 'Construction', 'Cement', 'Food Processing', 'Textiles', 'Power', 'Packaging', 'Steel', 'Paper', 'Ceramics', 'Dairy', 'Plastics', 'Marine', 'Logistics', 'Renewable Energy', 'Cold Storage', 'Other'],
  supplierCategories: ['Mechanical', 'Electrical', 'Automation', 'Civil', 'Consumables', 'Safety', 'Tools', 'Machinery', 'General', 'Job Work'],
  units: ['Nos', 'Set', 'Mtr', 'Kg', 'Ton', 'Ltr', 'Box', 'Bag', 'Drum', 'Pair', 'Roll', 'Sqm', 'Lot'],
  gstRates: ['0', '5', '12', '18', '28'],
  locations: ['Main Store', 'Bhiwandi Warehouse', 'Site Yard'],
  processTypes: ['Machining', 'Fabrication', 'Cutting', 'Grinding', 'Coating', 'Finishing', 'Other'],
  expenseCategories: ['Transport', 'Loading & Unloading', 'Packing', 'Travel', 'Office', 'Commission', 'Other'],
  followUpModes: ['Phone', 'Email', 'Visit', 'WhatsApp', 'Meeting'],
}
export type ListKey = keyof typeof DEFAULT_LISTS

export const LIST_LABELS: Record<ListKey, string> = {
  paymentTerms: 'Payment terms', payModes: 'Payment modes', leadSources: 'Lead sources', industries: 'Industries',
  supplierCategories: 'Supplier categories', units: 'Units', gstRates: 'GST rates (%)', locations: 'Store locations',
  processTypes: 'Job work process types', expenseCategories: 'Expense categories', followUpModes: 'Follow-up modes',
}

/** Live lists. They are refilled in place, so every form that holds one sees the Owner's choices. */
export const LISTS = Object.fromEntries(Object.entries(DEFAULT_LISTS).map(([k, v]) => [k, [...v]])) as Record<ListKey, string[]>

export function applyLists(saved: Partial<Record<ListKey, string[]>> = {}) {
  for (const k of Object.keys(DEFAULT_LISTS) as ListKey[]) {
    const next = saved[k]?.length ? saved[k]! : DEFAULT_LISTS[k]
    LISTS[k].splice(0, LISTS[k].length, ...next)
  }
}

/** A form's starting value: the usual choice, or the first one if the Owner removed it. */
export const usual = (key: ListKey, value: string) => LISTS[key].includes(value) ? value : LISTS[key][0]

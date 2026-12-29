/** Lookups, option lists and the dialogs shared by several modules. */
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import type { Collection, DB, FollowUp } from '../data/types'
import * as A from '../domain/actions'
import { billInfo, inr, invoiceInfo, today } from '../domain/calc'
import { useApp } from '../app/store'
import { Button, PageHeader, type Option } from '../ui/ui'
import { DataTable, type Column, type Filter } from '../ui/table'
import { FormModal, type Field, type Values } from '../ui/form'

export const INDUSTRIES = ['Chemicals', 'Pharmaceuticals', 'Automotive', 'Sugar', 'Construction', 'Cement', 'Food Processing', 'Textiles', 'Power', 'Packaging', 'Steel', 'Paper', 'Ceramics', 'Dairy', 'Plastics', 'Marine', 'Logistics', 'Renewable Energy', 'Cold Storage', 'Other']
export const STATES = ['Andhra Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Odisha', 'Punjab', 'Rajasthan', 'Tamil Nadu', 'Telangana', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Other / Outside India']
export const COUNTRIES = ['India', 'United Arab Emirates', 'Saudi Arabia', 'Oman', 'China', 'Germany', 'Italy', 'Japan', 'Singapore', 'United Kingdom', 'United States', 'Other']
export const CITIES = ['Ahmedabad', 'Ankleshwar', 'Bengaluru', 'Bharuch', 'Bhiwandi', 'Chennai', 'Coimbatore', 'Delhi', 'Durgapur', 'Hyderabad', 'Kolkata', 'Mumbai', 'Navi Mumbai', 'Pune', 'Raipur', 'Satna', 'Surat', 'Thane', 'Vadodara', 'Vapi']
export const UNITS = ['Nos', 'Set', 'Mtr', 'Kg', 'Ton', 'Ltr', 'Box', 'Bag', 'Drum', 'Pair', 'Roll', 'Sqm', 'Lot']
export const PRIORITIES = ['High', 'Medium', 'Low']
export const LEAD_SOURCES = ['Website', 'Referral', 'IndiaMART', 'Exhibition', 'Cold Call', 'LinkedIn', 'Visit', 'Existing Customer', 'Other']
export const LEAD_STATUSES = ['New', 'Contacted', 'Qualified', 'Inquiry Received', 'Quotation Submitted', 'Negotiation', 'Converted', 'Lost']
export const INQUIRY_STATUSES = ['New', 'Under Review', 'Supplier Enquiry', 'Costing in Progress', 'Quotation Ready', 'Quotation Submitted', 'Negotiation', 'Approved', 'Rejected', 'Converted to Order']
export const PAY_MODES = ['NEFT', 'RTGS', 'IMPS', 'UPI', 'Cheque', 'Cash', 'Demand Draft']
export const LOCATIONS = ['Main Store', 'Bhiwandi Warehouse', 'Site Yard']
export const PROCESS_TYPES = ['Machining', 'Fabrication', 'Cutting', 'Grinding', 'Coating', 'Finishing', 'Other']
export const JOB_STATUSES = ['Pending', 'Material Sent', 'Processing', 'Partially Completed', 'Completed', 'Material Received']

export const cname = (db: DB, id?: string) => A.byId(db.customers, id)?.company || '—'
export const sname = (db: DB, id?: string) => A.byId(db.suppliers, id)?.company || '—'
export const pname = (db: DB, id?: string) => A.byId(db.products, id)?.name || '—'
export const ename = (db: DB, id?: string) => A.byId(db.employees, id)?.name || '—'

export const customerOptions = (db: DB): Option[] => db.customers.filter((c) => c.status === 'Active').map((c) => ({ value: c.id, label: c.company, sub: `${c.code} · ${c.city} · ${c.contact}` }))
export const supplierOptions = (db: DB): Option[] => db.suppliers.filter((s) => s.status === 'Active').map((s) => ({ value: s.id, label: s.company, sub: `${s.code} · ${s.city} · ${s.category}` }))
export const employeeOptions = (db: DB): Option[] => db.employees.filter((e) => e.active).map((e) => ({ value: e.id, label: `${e.name} (${e.role})` }))
export const salesOptions = (db: DB): Option[] => db.employees.filter((e) => e.active && (e.role === 'Sales' || e.role === 'Owner')).map((e) => ({ value: e.id, label: e.name }))
export const orderOptions = (db: DB): Option[] => db.orders.filter((o) => !o.cancelled && o.approved).map((o) => ({ value: o.id, label: o.code, sub: cname(db, o.customerId) }))

/* ---------- money dialogs ---------- */
export function ReceiptModal({ invoiceId, onClose }: { invoiceId?: string; onClose: () => void }) {
  const { db, run } = useApp()
  const open = db.invoices.filter((i) => invoiceInfo(db, i).outstanding > 0)
  const fields: Field[] = [
    { key: 'invoiceId', label: 'Invoice', type: 'search', required: true, span: true, options: open.map((i) => ({ value: i.id, label: `${i.code} — ${cname(db, i.customerId)}`, sub: `Outstanding ${inr(invoiceInfo(db, i).outstanding)}` })), fill: (id) => ({ amount: invoiceInfo(db, A.byId(db.invoices, id)!).outstanding }) },
    { key: 'date', label: 'Payment date', type: 'date', required: true },
    { key: 'mode', label: 'Payment mode', type: 'select', options: PAY_MODES, required: true },
    { key: 'amount', label: 'Amount (₹)', type: 'number', required: true },
    { key: 'reference', label: 'Transaction reference' },
    { key: 'notes', label: 'Notes', type: 'textarea' },
  ]
  const inv = A.byId(db.invoices, invoiceId)
  return <FormModal title="Record customer payment" fields={fields} onClose={onClose} submitLabel="Record payment"
    initial={{ invoiceId: invoiceId || '', date: today(), mode: 'NEFT', amount: inv ? invoiceInfo(db, inv).outstanding : '', reference: '', notes: '' }}
    intro={(v) => { const i = A.byId(db.invoices, v.invoiceId); if (!i) return null; const x = invoiceInfo(db, i); return <div className="note">Invoice {inr(x.total)} · Received {inr(x.received)} · <b>Outstanding {inr(x.outstanding)}</b></div> }}
    onSubmit={(v) => !!run((d) => A.receivePayment(d, v as any), 'Payment recorded')} />
}

export function PayModal({ billId, onClose }: { billId?: string; onClose: () => void }) {
  const { db, run } = useApp()
  const open = db.bills.filter((b) => billInfo(db, b).outstanding > 0)
  const bill = A.byId(db.bills, billId)
  const fields: Field[] = [
    { key: 'billId', label: 'Purchase bill', type: 'search', required: true, span: true, options: open.map((b) => ({ value: b.id, label: `${b.code} — ${sname(db, b.supplierId)}`, sub: `${b.supplierInvoiceNo} · Outstanding ${inr(billInfo(db, b).outstanding)}` })), fill: (id) => ({ amount: billInfo(db, A.byId(db.bills, id)!).outstanding }) },
    { key: 'date', label: 'Payment date', type: 'date', required: true },
    { key: 'mode', label: 'Payment mode', type: 'select', options: PAY_MODES, required: true },
    { key: 'amount', label: 'Amount (₹)', type: 'number', required: true },
    { key: 'reference', label: 'Transaction reference' },
    { key: 'notes', label: 'Notes', type: 'textarea' },
  ]
  return <FormModal title="Record supplier payment" fields={fields} onClose={onClose} submitLabel="Record payment"
    initial={{ billId: billId || '', date: today(), mode: 'NEFT', amount: bill ? billInfo(db, bill).outstanding : '', reference: '', notes: '' }}
    onSubmit={(v) => !!run((d) => A.paySupplier(d, v as any), 'Supplier payment recorded')} />
}

/* ---------- follow-ups ---------- */
export function FollowUpModal({ record, preset, onClose }: { record?: FollowUp; preset?: Partial<FollowUp>; onClose: () => void }) {
  const { db, run, user } = useApp()
  const kind = record?.kind || preset?.kind || 'Sales'
  const fields: Field[] = [
    ...(kind === 'Payment'
      ? [{ key: 'invoiceId', label: 'Invoice', type: 'search', required: true, span: true, options: db.invoices.filter((i) => !i.cancelled).map((i) => ({ value: i.id, label: `${i.code} — ${cname(db, i.customerId)}`, sub: `Outstanding ${inr(invoiceInfo(db, i).outstanding)}` })) } as Field]
      : [{ key: 'customerId', label: 'Customer', type: 'search', options: customerOptions(db), show: (v: Values) => !v.leadId } as Field,
        { key: 'leadId', label: 'Lead', type: 'search', options: db.leads.map((l) => ({ value: l.id, label: l.company, sub: l.code })), show: (v: Values) => !v.customerId } as Field]),
    { key: 'date', label: 'Contacted on', type: 'date', required: true },
    { key: 'mode', label: 'Mode', type: 'select', options: ['Phone', 'Email', 'Visit', 'WhatsApp', 'Meeting'], required: true },
    { key: 'nextDate', label: 'Next follow-up date', type: 'date', required: kind === 'Payment' },
    { key: 'assignedId', label: 'Assigned to', type: 'select', options: employeeOptions(db), required: true },
    { key: 'priority', label: 'Priority', type: 'select', options: PRIORITIES, required: true },
    { key: 'status', label: 'Status', type: 'select', options: ['Open', 'Done'], required: true },
    { key: 'notes', label: 'Discussion notes', type: 'textarea', required: true },
  ]
  const initial = record || { kind, date: today(), mode: 'Phone', nextDate: '', assignedId: user?.id, priority: 'Medium', status: 'Open', notes: '', customerId: '', leadId: '', invoiceId: '', ...preset }
  return <FormModal title={record ? 'Update follow-up' : `Add ${kind === 'Payment' ? 'payment ' : ''}follow-up`} fields={fields} initial={initial} onClose={onClose}
    onSubmit={(v) => !!run((d) => {
      const rec = { ...v, id: record?.id || A.uid(), kind } as FollowUp
      if (kind === 'Payment') rec.customerId = A.must(A.byId(d.invoices, rec.invoiceId), 'Invoice').customerId
      else if (!rec.customerId && !rec.leadId) throw new Error('Select a customer or a lead.')
      A.upsert(d.followUps, rec)
      const lead = A.byId(d.leads, rec.leadId)
      if (lead) { lead.nextFollowUp = rec.status === 'Open' ? rec.nextDate : ''; if (lead.status === 'New') lead.status = 'Contacted' }
    }, 'Follow-up saved')} />
}

/* ---------- generic master-data page ---------- */
export function useRemove() {
  const { run, confirm } = useApp()
  return (collection: Collection, id: string, label: string, after?: () => void) => confirm({
    title: `Delete ${label}?`, message: 'This cannot be undone. Records linked to business history cannot be deleted.', label: 'Delete', danger: true,
    onYes: () => { if (run((d) => A.removeRecord(d, collection, id), `${label} deleted`)) after?.() },
  })
}

/** Saves a master record, assigning its code and refusing obvious duplicates. */
export function saveMaster(d: DB, collection: Collection, values: Values, prefix?: string, dupKey?: string) {
  const list = d[collection] as unknown as Values[]
  const rec = { ...values, id: values.id || A.uid() } as Values
  if (dupKey) {
    const clash = list.find((x) => x.id !== rec.id && String(x[dupKey]).trim().toLowerCase() === String(rec[dupKey]).trim().toLowerCase())
    if (clash) throw new Error(`Possible duplicate: "${clash[dupKey]}" already exists${clash.code ? ` as ${clash.code}` : ''}.`)
  }
  const isNew = !list.some((x) => x.id === rec.id)
  if (prefix && !rec.code) rec.code = A.nextCode(d, prefix)
  A.upsert(list as { id: string }[], rec as { id: string })
  if (collection === 'employees' && !d.employees.some((e) => e.active && e.role === 'Owner')) throw new Error('At least one active Owner is required.')
  if (isNew) A.log(d, `${rec.code || ''} ${rec.company || rec.name} added`.trim(), `/${collection === 'categories' ? 'categories' : collection}`)
  return rec.id as string
}

export function MasterPage<T extends { id: string }>({ title, subtitle, collection, noun, rows, columns, filters, fields, blank, prefix, dupKey, link, date, searchText, readOnly }: {
  title: string; subtitle: string; collection: Collection; noun: string; rows: T[]; columns: Column<T>[]; filters?: Filter<T>[]; fields: Field[]; blank: () => Values
  prefix?: string; dupKey?: string; link?: (r: T) => string; date?: (r: T) => string; searchText?: (r: T) => string; readOnly?: boolean
}) {
  const { run } = useApp()
  const remove = useRemove()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const [editing, setEditing] = useState<Values | null>(() => params.get('new') ? blank() : null)
  return (
    <>
      <PageHeader title={title} subtitle={subtitle} actions={!readOnly && <Button variant="primary" icon={<Plus size={15} />} onClick={() => setEditing(blank())}>Add {noun}</Button>} />
      <DataTable rows={rows} columns={columns} filters={filters} link={link} date={date} searchText={searchText} name={collection}
        actions={readOnly ? undefined : (r) => <>
          <button className="icon-btn" aria-label="Edit" title="Edit" onClick={() => setEditing({ ...(r as unknown as Values) })}><Pencil size={15} /></button>
          <button className="icon-btn" aria-label="Delete" title="Delete" onClick={() => remove(collection, r.id, noun)}><Trash2 size={15} /></button>
        </>} />
      {editing && <FormModal title={editing.id ? `Edit ${noun}` : `Add ${noun}`} fields={fields} initial={editing} onClose={() => setEditing(null)}
        onSubmit={(v) => {
          const r = run((d) => saveMaster(d, collection, v, prefix, dupKey), `${noun[0].toUpperCase() + noun.slice(1)} saved`)
          if (r && !v.id && link) nav(link({ ...v, id: r.value } as unknown as T))
          return !!r
        }} />}
    </>
  )
}

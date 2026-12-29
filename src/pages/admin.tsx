/** Roles, company & document settings, backup/restore and demo data. */
import { useRef } from 'react'
import { Check, Download, RotateCcw, Upload } from 'lucide-react'
import { COLLECTIONS, type Role, type Settings } from '../data/types'
import { parseDB } from '../data/storage'
import { PAYMENT_TERMS, today } from '../domain/calc'
import { allowed, NAV } from '../domain/permissions'
import { repo, useApp } from '../app/store'
import { Button, Card, PageHeader } from '../ui/ui'
import { FormFields, useForm, type Field } from '../ui/form'
import { downloadFile } from '../ui/table'

export function Roles() {
  const roles: Role[] = ['Owner', 'Sales', 'Purchase', 'Accounts', 'Operations']
  return (
    <>
      <PageHeader title="Roles & Permissions" subtitle="What each role can open" />
      <div className="note warn">This demo stores everything in your browser. Role restrictions only hide screens and actions; they are <b>demonstration-level security, not production-grade authorization</b>. A live system must enforce permissions on a server.</div>
      <Card flush><div className="table-scroll"><table className="matrix">
        <thead><tr><th>Module</th>{roles.map((r) => <th key={r}>{r}</th>)}</tr></thead>
        <tbody>{NAV.flatMap((g) => g.items).map((i) => <tr key={i.key}><td>{i.label}</td>{roles.map((r) => <td key={r}>{allowed(r, i.key) ? <Check size={15} className="good" aria-label="Allowed" /> : <span className="muted">—</span>}</td>)}</tr>)}</tbody>
      </table></div></Card>
    </>
  )
}

function SettingsForm({ title, subtitle, fields }: { title: string; subtitle: string; fields: Field[] }) {
  const { db, run, toast } = useApp()
  const form = useForm(fields, { ...db.settings })
  const save = () => {
    if (!form.check()) return toast('Please correct the highlighted fields.', true)
    run((d) => { d.settings = { ...d.settings, ...Object.fromEntries(fields.map((f) => [f.key, form.values[f.key]])) } as Settings }, 'Settings saved')
  }
  return (
    <>
      <PageHeader title={title} subtitle={subtitle} />
      <Card><FormFields fields={fields} values={form.values} errors={form.errors} set={form.set} /><div className="actions"><Button variant="primary" onClick={save}>Save settings</Button></div></Card>
    </>
  )
}

export const CompanySettings = () => <SettingsForm title="Company Settings" subtitle="Used on every printed document" fields={[
  { key: 'companyName', label: 'Company name', required: true, section: 'Company' }, { key: 'tagline', label: 'Business line', section: 'Company' },
  { key: 'gstin', label: 'GSTIN', type: 'gstin', section: 'Company' }, { key: 'phone', label: 'Phone', type: 'tel', section: 'Company' }, { key: 'email', label: 'Email', type: 'email', section: 'Company' },
  { key: 'address', label: 'Address', type: 'textarea', required: true, section: 'Company' },
  { key: 'bankName', label: 'Bank name', section: 'Bank details' }, { key: 'accountNo', label: 'Account number', section: 'Bank details' }, { key: 'ifsc', label: 'IFSC', section: 'Bank details' },
  { key: 'defaultMarginPct', label: 'Default profit margin (%)', type: 'number', section: 'Defaults' },
]} />

export const DocumentSettings = () => <SettingsForm title="Document Settings" subtitle={`Default terms and validity. Payment terms available: ${PAYMENT_TERMS.join(', ')}`} fields={[
  { key: 'quoteValidDays', label: 'Quotation validity (days)', type: 'number', required: true },
  { key: 'deliveryTerms', label: 'Default delivery terms' },
  { key: 'quoteTerms', label: 'Quotation & sales order terms', type: 'textarea' },
  { key: 'poTerms', label: 'Purchase order terms', type: 'textarea' },
  { key: 'invoiceTerms', label: 'Invoice terms', type: 'textarea' },
]} />

const size = () => `${Math.round(JSON.stringify(repo.getSnapshot()).length / 1024)} KB`

export function Backup() {
  const { db, toast, confirm } = useApp()
  const file = useRef<HTMLInputElement>(null)
  const exportBackup = () => {
    downloadFile(`vardhman-erp-backup-${today()}.json`, JSON.stringify(db, null, 2), 'application/json')
    toast('Backup file downloaded')
  }
  const restore = async (f?: File) => {
    if (!f) return
    try {
      const data = parseDB(await f.text())
      confirm({ title: 'Restore this backup?', message: `${f.name} contains ${data.customers.length} customers, ${data.quotations.length} quotations and ${data.orders.length} sales orders. All current data will be replaced.`, label: 'Restore', danger: true,
        onYes: () => { try { repo.replace(data); toast('Backup restored') } catch (e) { toast((e as Error).message, true) } } })
    } catch (e) {
      toast(`Nothing was changed. ${(e as Error).message}`, true)
    }
  }
  return (
    <>
      <PageHeader title="Backup & Restore" subtitle="Your data lives only in this browser. Export a backup regularly." />
      <div className="split">
        <Card title="Export backup"><p>Downloads all records, settings and attachments as one JSON file ({size()}).</p><Button variant="primary" icon={<Download size={14} />} onClick={exportBackup}>Export backup</Button></Card>
        <Card title="Import / restore"><p>Choose a backup file. It is checked before anything is replaced.</p>
          <Button icon={<Upload size={14} />} onClick={() => file.current?.click()}>Choose backup file</Button>
          <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => { restore(e.target.files?.[0]); e.target.value = '' }} /></Card>
      </div>
    </>
  )
}

export function DemoData() {
  const { db, toast, confirm } = useApp()
  return (
    <>
      <PageHeader title="Demo Data" subtitle={`Sample records for demonstration. Current size ${size()}.`} />
      <Card title="Records"><div className="counts">{COLLECTIONS.filter((c) => !['inquiries', 'enquiries', 'costings'].includes(c)).map((c) => <div key={c}><b>{db[c].length}</b><span>{c.replace(/[A-Z]/g, (m) => ' ' + m.toLowerCase())}</span></div>)}</div></Card>
      <Card title="Reset demo data">
        <p>Removes everything you have entered and reloads the original sample business, with dates relative to today.</p>
        <Button variant="danger" icon={<RotateCcw size={14} />} onClick={() => confirm({ title: 'Reset all data?', message: 'All changes made in this browser will be lost. Export a backup first if you need them.', label: 'Reset data', danger: true, onYes: () => { try { repo.reset(); toast('Demo data restored') } catch (e) { toast((e as Error).message, true) } } })}>Reset demo data</Button>
      </Card>
    </>
  )
}

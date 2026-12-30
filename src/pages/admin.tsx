/** Access control, drop-down lists, company & document settings, backup/restore. */
import { useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Download, Eye, EyeOff, Lock, Pencil, Plus, RotateCcw, Save, Trash2, Upload } from 'lucide-react'
import { type Level, type Role, type RoleAccess, type Settings } from '../data/types'
import { parseDB } from '../data/storage'
import { PAYMENT_TERMS, today } from '../domain/calc'
import { accessOf, CONFIGURABLE, standardAccess, VIEW_ONLY } from '../domain/permissions'
import { DEFAULT_LISTS, LIST_LABELS, type ListKey } from '../domain/lists'
import { repo, useApp } from '../app/store'
import { Button, Card, PageHeader } from '../ui/ui'
import { FormFields, useForm, type Field } from '../ui/form'
import { downloadFile } from '../ui/table'

const EDITABLE_ROLES: Role[] = ['Sales', 'Purchase', 'Accounts', 'Operations']
const LEVELS: { value: Level; label: string; icon: typeof Eye }[] = [
  { value: 'hidden', label: 'Hidden', icon: EyeOff }, { value: 'read', label: 'Read', icon: Eye }, { value: 'write', label: 'Write', icon: Pencil },
]

function Segmented({ value, options, onChange, label }: { value: string; options: { value: string; label: string; icon: typeof Eye }[]; onChange: (v: string) => void; label: string }) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map((o) => <button key={o.value} type="button" role="radio" aria-checked={value === o.value} className={value === o.value ? 'on' : ''} onClick={() => onChange(o.value)}><o.icon size={14} />{o.label}</button>)}
    </div>
  )
}

export function AccessControl() {
  const { db, run } = useApp()
  const [role, setRole] = useState<Role>('Sales')
  const [drafts, setDrafts] = useState<Partial<Record<Role, RoleAccess>>>({})
  const current = drafts[role] ?? accessOf(db.settings, role)
  const changed = EDITABLE_ROLES.filter((r) => drafts[r] && JSON.stringify(drafts[r]) !== JSON.stringify(accessOf(db.settings, r)))
  const edit = (next: RoleAccess) => setDrafts((d) => ({ ...d, [role]: next }))
  const levelFor = (key: string, level: Level): Level => level === 'write' && VIEW_ONLY.includes(key) ? 'read' : level
  const pages = CONFIGURABLE.flatMap((g) => g.items)
  const setAll = (level: Level) => edit({ ...current, pages: Object.fromEntries(pages.map((i) => [i.key, levelFor(i.key, level)])) })
  const save = () => { if (run((d) => { d.settings.access = { ...d.settings.access, ...drafts } }, 'Access saved')) setDrafts({}) }
  return (
    <>
      <PageHeader title="Access Control" />
      <Card className="access">
        <div className="note"><Lock size={14} /> <b>Owner</b> always has full access and cannot be changed.</div>
        <div className="role-tabs">{EDITABLE_ROLES.map((r) => <button key={r} type="button" className={r === role ? 'on' : ''} onClick={() => setRole(r)}>{r}</button>)}</div>
        <div className="acc-sum">
          <span>{[...LEVELS].reverse().map((l) => <b key={l.value}>{pages.filter((i) => current.pages[i.key] === l.value).length} {l.label}</b>)}</span>
          <Button small variant="ghost" icon={<RotateCcw size={14} />} onClick={() => edit(standardAccess(role))}>Reset to standard</Button>
        </div>
        <div className="acc-head"><h3>Pages</h3><span>Set all: {LEVELS.map((l) => <Button key={l.value} small variant="ghost" onClick={() => setAll(l.value)}>{l.label}</Button>)}</span></div>
        {CONFIGURABLE.map((g) => (
          <div className="acc-sec" key={g.group}>
            <h4>{g.group}</h4>
            {g.items.map((i) => (
              <div className="acc-row" key={i.key}>
                <b>{i.label}</b>
                <Segmented label={`${i.label} for ${role}`} value={current.pages[i.key] ?? 'hidden'} options={LEVELS.filter((l) => l.value !== 'write' || !VIEW_ONLY.includes(i.key))}
                  onChange={(v) => edit({ ...current, pages: { ...current.pages, [i.key]: v as Level } })} />
              </div>
            ))}
          </div>
        ))}
        <div className="acc-head"><h3>Sensitive information</h3></div>
        <div className="acc-sec"><div className="acc-row"><b>Purchase cost and margin</b>
          <Segmented label={`Purchase cost for ${role}`} value={current.cost ? 'show' : 'hide'} options={[{ value: 'hide', label: 'Hidden', icon: EyeOff }, { value: 'show', label: 'Visible', icon: Eye }]} onChange={(v) => edit({ ...current, cost: v === 'show' })} />
        </div></div>
        {changed.length > 0 && <div className="sticky-actions"><span>Unsaved changes for <b>{changed.join(', ')}</b></span><Button onClick={() => setDrafts({})}>Discard</Button><Button variant="primary" icon={<Save size={14} />} onClick={save}>Save changes</Button></div>}
      </Card>
    </>
  )
}

export function DropdownLists() {
  const [key, setKey] = useState<ListKey>('paymentTerms')
  return (
    <>
      <PageHeader title="Drop-down Lists" />
      <div className="lists">
        <nav aria-label="Lists">{(Object.keys(LIST_LABELS) as ListKey[]).map((k) => <button key={k} type="button" className={k === key ? 'on' : ''} onClick={() => setKey(k)}>{LIST_LABELS[k]}</button>)}</nav>
        <ListEditor key={key} listKey={key} />
      </div>
    </>
  )
}

function ListEditor({ listKey }: { listKey: ListKey }) {
  const { db, run, toast } = useApp()
  const saved = db.settings.lists?.[listKey] ?? DEFAULT_LISTS[listKey]
  const [items, setItems] = useState<string[]>(() => [...saved])
  const [draft, setDraft] = useState('')
  const number = listKey === 'gstRates'
  const dirty = JSON.stringify(items) !== JSON.stringify(saved)
  // A store location that already holds records cannot be renamed or removed, or its stock would disappear.
  const inUse = new Set(listKey === 'locations' ? [...db.grns, ...db.dispatches, ...db.jobWorks, ...db.stockEntries].flatMap((r) => [r.location, 'toLocation' in r ? r.toLocation : '']) : [])
  const add = () => {
    if (!draft.trim()) return
    setItems((l) => [...l, draft.trim()])
    setDraft('')
  }
  const move = (i: number, step: number) => setItems((l) => { const n = [...l];[n[i], n[i + step]] = [n[i + step], n[i]]; return n })
  const save = (list: string[]) => {
    const clean = list.map((x) => x.trim()).filter(Boolean)
    if (!clean.length) return toast('Keep at least one choice.', true)
    if (new Set(clean.map((x) => x.toLowerCase())).size !== clean.length) return toast('The same choice is listed twice.', true)
    if (number && clean.some((x) => !(Number(x) >= 0))) return toast('GST rates must be numbers.', true)
    if (run((d) => { d.settings.lists = { ...d.settings.lists, [listKey]: clean } }, 'List saved')) setItems(clean)
  }
  return (
    <Card title={LIST_LABELS[listKey]}>
      {items.map((item, i) => (
        <div className="opt-row" key={i}>
          <span>{i + 1}</span>
          <input aria-label={`Choice ${i + 1}`} value={item} disabled={inUse.has(item)} title={inUse.has(item) ? 'Used in saved records' : undefined} onChange={(e) => setItems((l) => l.map((x, k) => k === i ? e.target.value : x))} />
          <Button small variant="ghost" className="move" title="Move up" disabled={i === 0} onClick={() => move(i, -1)} icon={<ArrowUp size={14} />} />
          <Button small variant="ghost" className="move" title="Move down" disabled={i === items.length - 1} onClick={() => move(i, 1)} icon={<ArrowDown size={14} />} />
          <Button small variant="ghost" className="remove" title={inUse.has(item) ? 'Used in saved records' : 'Remove'} disabled={inUse.has(item) || items.length === 1} onClick={() => setItems((l) => l.filter((_, k) => k !== i))} icon={<Trash2 size={14} />} />
        </div>
      ))}
      <div className="opt-add"><input type={number ? 'number' : 'text'} placeholder="New choice" value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} /><Button icon={<Plus size={14} />} onClick={add}>Add</Button></div>
      <div className="actions">
        <Button variant="ghost" icon={<RotateCcw size={14} />} onClick={() => { setItems([...DEFAULT_LISTS[listKey]]); save([...DEFAULT_LISTS[listKey], ...saved.filter((x) => inUse.has(x) && !DEFAULT_LISTS[listKey].includes(x))]) }}>Reset to built-in</Button>
        <Button disabled={!dirty} onClick={() => setItems([...saved])}>Discard</Button>
        <Button variant="primary" disabled={!dirty} onClick={() => save(items)}>Save list</Button>
      </div>
    </Card>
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

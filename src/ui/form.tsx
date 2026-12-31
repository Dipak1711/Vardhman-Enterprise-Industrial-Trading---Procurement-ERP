/** Schema-driven forms with validation, used by every module. */
import { Fragment, useCallback, useRef, useState, type ReactNode } from 'react'
import { Paperclip, X } from 'lucide-react'
import type { Attachment } from '../data/types'
import { useApp } from '../app/store'
import { Button, Modal, MultiSelect, SearchSelect, type Option } from './ui'
import { LineEditor } from './lines'

export type Values = Record<string, any>
export interface Field {
  key: string
  label: string
  type?: 'text' | 'number' | 'date' | 'email' | 'tel' | 'gstin' | 'select' | 'search' | 'multi' | 'textarea' | 'files' | 'checkbox' | 'products'
  options?: (string | Option)[] | ((v: Values) => (string | Option)[])
  required?: boolean
  section?: string
  hint?: string
  span?: boolean
  readOnly?: boolean
  placeholder?: string | ((v: Values) => string)
  show?: (v: Values) => boolean
  /** Full-width help shown under this field. */
  below?: (v: Values, set: (patch: Values) => void) => ReactNode
  /** Extra values to set when this field changes (auto-fill). */
  fill?: (value: any, v: Values) => Values
}

export const opts = (list: (string | Option)[]): Option[] => list.map((o) => typeof o === 'string' ? { value: o, label: o } : o)

export function validate(fields: Field[], v: Values) {
  const errors: Record<string, string> = {}
  for (const f of fields) {
    if (f.show && !f.show(v)) continue
    const x = v[f.key]
    const empty = x === undefined || x === null || x === '' || (Array.isArray(x) && !x.length)
    if (f.required && empty) errors[f.key] = `${f.label} is required`
    else if (empty) continue
    else if (f.type === 'email' && !/^\S+@\S+\.\S+$/.test(x)) errors[f.key] = 'Enter a valid email address'
    else if (f.type === 'tel' && !/^(\+91[\s-]?)?[0-9][0-9\s-]{7,13}$/.test(x)) errors[f.key] = 'Enter a valid phone number'
    else if (f.type === 'gstin' && !/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(x)) errors[f.key] = 'GSTIN should be 15 characters, e.g. 27AABCD1234E1Z5'
    else if (f.type === 'number' && (!Number.isFinite(Number(x)) || Number(x) < 0)) errors[f.key] = 'Enter a number, zero or more'
  }
  return errors
}

export function FileInput({ value = [], onChange }: { value?: Attachment[]; onChange: (v: Attachment[]) => void }) {
  const { toast } = useApp()
  const add = (files: FileList | null) => {
    for (const file of Array.from(files || [])) {
      if (file.size > 300 * 1024) { toast(`${file.name} is larger than 300 KB. This demo keeps attachments in browser storage.`, true); continue }
      const r = new FileReader()
      r.onload = () => onChange([...latest.current, { name: file.name, type: file.type, data: String(r.result) }])
      r.readAsDataURL(file)
    }
  }
  const latest = useRef(value)
  latest.current = value
  return (
    <div className="files">
      {value.map((a, i) => (
        <span key={i} className="chip">
          <Paperclip size={13} /><a href={a.data} download={a.name}>{a.name}</a>
          <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label={`Remove ${a.name}`}><X size={13} /></button>
        </span>
      ))}
      <input type="file" multiple onChange={(e) => { add(e.target.files); e.target.value = '' }} />
    </div>
  )
}

export function FormFields({ fields, values, errors, set }: { fields: Field[]; values: Values; errors: Record<string, string>; set: (patch: Values) => void }) {
  const { db } = useApp()
  const sections: [string, Field[]][] = []
  for (const f of fields) {
    if (f.show && !f.show(values)) continue
    const name = f.section || ''
    const s = sections.find((x) => x[0] === name)
    if (s) s[1].push(f); else sections.push([name, [f]])
  }
  return (
    <>
      {sections.map(([name, list]) => (
        <fieldset key={name}>
          {name && <legend>{name}</legend>}
          <div className="form-grid">
            {list.map((f) => {
              const value = values[f.key] ?? (f.type === 'multi' || f.type === 'products' ? [] : '')
              const change = (x: any) => set({ [f.key]: x, ...f.fill?.(x, values) })
              const options = opts(typeof f.options === 'function' ? f.options(values) : f.options || [])
              const bad = errors[f.key] ? 'invalid' : ''
              const placeholder = typeof f.placeholder === 'function' ? f.placeholder(values) : f.placeholder
              let input: ReactNode
              if (f.type === 'select') input = (
                <select className={bad} value={value} disabled={f.readOnly} onChange={(e) => change(e.target.value)}>
                  <option value="">{placeholder || 'Select…'}</option>
                  {value !== '' && !options.some((o) => o.value === String(value)) && <option value={value}>{value}</option>}
                  {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>)
              else if (f.type === 'search') input = <SearchSelect value={value} options={options} onChange={change} placeholder={placeholder} invalid={!!bad} disabled={f.readOnly} />
              else if (f.type === 'multi') input = <MultiSelect value={value} options={options} onChange={change} />
              else if (f.type === 'textarea') input = <textarea className={bad} rows={3} value={value} readOnly={f.readOnly} onChange={(e) => change(e.target.value)} />
              else if (f.type === 'products') input = <LineEditor db={db} lines={value} onChange={change} hidePrice />
              else if (f.type === 'files') input = <FileInput value={values[f.key]} onChange={change} />
              else if (f.type === 'checkbox') input = <input type="checkbox" checked={!!value} onChange={(e) => change(e.target.checked)} />
              else input = (
                <input
                  className={bad} readOnly={f.readOnly} value={value} step="any" min={f.type === 'number' ? 0 : undefined}
                  type={f.type === 'gstin' ? 'text' : f.type || 'text'}
                  onChange={(e) => change(f.type === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : f.type === 'gstin' ? e.target.value.toUpperCase() : e.target.value)}
                />)
              return (
                <Fragment key={f.key}><div className={`field ${f.span || ['textarea', 'multi', 'files', 'products'].includes(f.type || '') ? 'span' : ''}`}>
                  <label>{f.label}{f.required && <b> *</b>}</label>
                  {input}
                  {errors[f.key] ? <em>{errors[f.key]}</em> : f.hint && <small>{f.hint}</small>}
                </div>
                {f.below && <div className="field span">{f.below(values, set)}</div>}
                </Fragment>
              )
            })}
          </div>
        </fieldset>
      ))}
    </>
  )
}

export function useForm(fields: Field[], initial: Values) {
  const [values, setValues] = useState<Values>(initial)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const set = useCallback((patch: Values) => {
    setValues((v) => ({ ...v, ...patch }))
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !(k in patch))))
  }, [])
  const check = () => {
    const e = validate(fields, values)
    setErrors(e)
    return !Object.keys(e).length
  }
  return { values, errors, set, check }
}

/** onSubmit returns true when saved; the dialog then closes. */
export function FormModal({ title, fields, initial, onSubmit, onClose, submitLabel = 'Save', intro, wide }: {
  title: string; fields: Field[]; initial: Values; onSubmit: (v: Values) => boolean; onClose: () => void; submitLabel?: string; intro?: ReactNode | ((v: Values) => ReactNode); wide?: boolean
}) {
  const form = useForm(fields, initial)
  const { toast } = useApp()
  const done = useRef(false)
  const submit = () => {
    if (done.current) return
    if (!form.check()) return toast('Please correct the highlighted fields.', true)
    if (onSubmit(form.values)) { done.current = true; onClose() }
  }
  return (
    <Modal title={title} onClose={onClose} size={wide || fields.length > 8 ? 'wide' : ''} footer={<>
      <Button onClick={onClose}>Cancel</Button>
      <Button variant="primary" onClick={submit}>{submitLabel}</Button>
    </>}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); submit() }}>
        {typeof intro === 'function' ? intro(form.values) : intro}
        <FormFields fields={fields} values={form.values} errors={form.errors} set={form.set} />
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}

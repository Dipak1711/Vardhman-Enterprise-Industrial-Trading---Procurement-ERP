/** Searchable, filterable, sortable table with CSV and PDF export of the rows on show. Filters can be preset from the URL (?status=Overdue). */
import { useContext, useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ChevronDown, ChevronUp, Eye, FileSpreadsheet, FileText, Search } from 'lucide-react'
import { fmtDate, inr, sum, today } from '../domain/calc'
import { useApp } from '../app/store'
import { pdfText } from './quotation-sheet'
import { Badge, Button, Empty, InTab } from './ui'
import { TableCards } from './table-cards'

export interface Column<T> {
  label: string
  get: (r: T) => string | number
  render?: (r: T) => ReactNode
  type?: 'money' | 'date' | 'status' | 'number'
  total?: boolean
  /** Not shown in the table; still searchable and exported. */
  hide?: boolean
}
export interface Filter<T> { key: string; label: string; get: (r: T) => string | string[]; options?: string[] }

/** What a panel above the table needs: the rows on show, and a way to filter them. */
export interface TableView<T> {
  shown: T[]
  /** Rows matching every filter except this one, so a panel can keep listing its other choices. */
  without: (key: string) => T[]
  selected: Record<string, string>
  select: (key: string, value: string) => void
}

export function downloadFile(name: string, content: string, mime: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const csvCell = (v: string | number) => {
  let s = String(v ?? '')
  if (typeof v === 'string' && /^[=+\-@]/.test(s)) s = "'" + s // stop spreadsheet formula injection
  return `"${s.replace(/"/g, '""')}"`
}

export function DataTable<T extends { id: string }>({ rows, columns, filters = [], date, link: target, actions, name, searchText, empty = 'No records found.', pageSize = 15, heading, summary, title: exportTitle }: {
  rows: T[]; columns: Column<T>[]; filters?: Filter<T>[]; date?: (r: T) => string; link?: (r: T) => string; actions?: (r: T) => ReactNode
  name: string; searchText?: (r: T) => string; empty?: string; pageSize?: number
  /** Title shown above the filters. */
  heading?: ReactNode
  summary?: (view: TableView<T>) => ReactNode
  /** Title printed on the PDF, when the page title does not say which list it is. */
  title?: string
}) {
  const [params] = useSearchParams()
  const { can, db } = useApp()
  const inTab = useContext(InTab)
  // The page header's top-right corner, once the page is on screen.
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  useEffect(() => { setSlot(inTab ? null : document.getElementById('page-exports')) }, [inTab])
  const nav = useNavigate()
  const [q, setQ] = useState(params.get('q') || params.get('order') || '')
  const [sel, setSel] = useState<Record<string, string>>(() => Object.fromEntries(filters.map((f) => [f.key, params.get(f.key) || ''])))
  const [from, setFrom] = useState(params.get('from') || '')
  const [to, setTo] = useState(params.get('to') || '')
  const [sort, setSort] = useState<{ i: number; dir: 1 | -1 } | null>(null)
  const [page, setPage] = useState(0)

  const link = target && rows.length && can(target(rows[0]).split(/[/?]/)[1] || 'dashboard') ? target : undefined
  const values = (f: Filter<T>, r: T) => ([] as string[]).concat(f.get(r))
  const matching = (skip?: string) => rows.filter((r) => {
    if (q && !`${columns.map((c) => c.get(r)).join(' ')} ${searchText?.(r) || ''}`.toLowerCase().includes(q.toLowerCase())) return false
    if (filters.some((f) => f.key !== skip && sel[f.key] && !values(f, r).includes(sel[f.key]))) return false
    const d = date?.(r)
    return !d || ((!from || d >= from) && (!to || d <= to))
  })
  let shown = matching()
  if (sort) {
    const get = columns[sort.i].get
    shown = [...shown].sort((a, b) => {
      const x = get(a), y = get(b)
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * sort.dir
    })
  }
  const pages = Math.max(1, Math.ceil(shown.length / pageSize))
  const at = Math.min(page, pages - 1)
  const visible = columns.map((c, i) => ({ c, i })).filter((x) => !x.c.hide)
  const totals = visible.some((x) => x.c.total) && shown.length > 0

  const exportCsv = () => {
    const lines = [columns.map((c) => csvCell(c.label)), ...shown.map((r) => columns.map((c) => csvCell(c.get(r))))]
    downloadFile(`${name}-${today()}.csv`, '\ufeff' + lines.map((l) => l.join(',')).join('\r\n'), 'text/csv;charset=utf-8')
  }
  const exportPdf = async () => {
    const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
    const words = name.replace(/^report-/, '').replace(/-/g, ' ').replace(/\b\w/g, (x) => x.toUpperCase())
    const title = exportTitle || (!heading && slot?.dataset.title) || words
    const used = [
      ...filters.filter((f) => sel[f.key]).map((f) => `${f.label}: ${sel[f.key]}`),
      q && `Search: ${q}`, from && `From: ${fmtDate(from)}`, to && `To: ${fmtDate(to)}`,
    ].filter(Boolean).join('   ')
    const cell = (c: Column<T>, v: string | number) => pdfText(c.type === 'money' ? inr(v as number) : c.type === 'date' ? fmtDate(v as string) : String(v ?? ''))
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(15); pdf.text(pdfText(db.settings.companyName), 12, 15)
    pdf.setFontSize(11); pdf.text(pdfText(title), 12, 22)
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8.5)
    pdf.text(pdfText(`${fmtDate(today())}   ${shown.length} record${shown.length === 1 ? '' : 's'}${used ? `   ${used}` : ''}`), 12, 27)
    autoTable(pdf, {
      startY: 31, margin: { left: 12, right: 12 },
      head: [columns.map((c) => pdfText(c.label))],
      body: shown.map((r) => columns.map((c) => cell(c, c.get(r)))),
      foot: columns.some((c) => c.total) ? [columns.map((c, i) => c.total ? cell(c, sum(shown, (r) => c.get(r) as number)) : i === 0 ? 'Total' : '')] : undefined,
      showFoot: 'lastPage',
      styles: { fontSize: 8, cellPadding: 1.8, overflow: 'linebreak' }, headStyles: { fillColor: [23, 49, 92] }, footStyles: { fillColor: [238, 242, 248], textColor: 20 },
      didParseCell: (c) => { const t = columns[c.column.index]?.type; if (t === 'money' || t === 'number') c.cell.styles.halign = 'right' },
    })
    pdf.save(`${name}-${today()}.pdf`)
  }
  const show = (c: Column<T>, r: T) => {
    if (c.render) return c.render(r)
    const v = c.get(r)
    if (c.type === 'money') return inr(v as number)
    if (c.type === 'date') return fmtDate(v as string)
    if (c.type === 'status') return v ? <Badge status={String(v)} /> : '—'
    return v === '' ? '—' : v
  }
  const exports = <>
    <span className="export-btn"><Button icon={<FileSpreadsheet size={16} />} onClick={exportCsv} disabled={!shown.length} title="Download for Excel">Excel</Button></span>
    <span className="export-btn"><Button icon={<FileText size={16} />} onClick={exportPdf} disabled={!shown.length} title="Download PDF">PDF</Button></span>
  </>
  const right = (c: Column<T>) => c.type === 'money' || c.type === 'number' ? 'num' : ''

  const select = (key: string, value: string) => { setSel((now) => ({ ...now, [key]: value })); setPage(0) }

  return (
    <>
    {slot && createPortal(exports, slot)}
    {summary ? summary({ shown, without: matching, selected: sel, select })
      : !inTab && <TableCards name={name} rows={rows} columns={columns} filters={filters} view={{ shown, without: matching, selected: sel, select }} />}
    <div className="table-card" data-name={name}>
      {heading && <div className="table-head">{heading}{!slot && <div className="actions">{exports}</div>}</div>}
      <div className="toolbar">
        <div className="search-box"><Search size={15} /><input placeholder="Search…" value={q} onChange={(e) => { setQ(e.target.value); setPage(0) }} /></div>
        {filters.map((f) => (
          <select key={f.key} aria-label={f.label} value={sel[f.key]} onChange={(e) => { setSel({ ...sel, [f.key]: e.target.value }); setPage(0) }}>
            <option value="">{f.label}: All</option>
            {(f.options || [...new Set(rows.flatMap((r) => values(f, r)))].filter(Boolean).sort()).map((o) => <option key={o}>{o}</option>)}
          </select>
        ))}
        {date && <div className="date-range">
          <label className="inline">From <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(0) }} /></label>
          <label className="inline">To <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(0) }} /></label>
        </div>}
        {(q || from || to || Object.values(sel).some(Boolean)) && <Button variant="ghost" small onClick={() => { setQ(''); setFrom(''); setTo(''); setSel({}); setPage(0) }}>Clear</Button>}
        <div className="grow" />
        {!heading && !slot && exports}
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              {visible.map(({ c, i }) => (
                <th key={c.label} className={right(c)} aria-sort={sort?.i === i ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined} onClick={() => setSort(sort?.i === i ? { i, dir: sort.dir === 1 ? -1 : 1 } : { i, dir: 1 })}>
                  {c.label}{sort?.i === i && (sort.dir === 1 ? <ChevronUp size={12} /> : <ChevronDown size={12} />)}
                </th>
              ))}
              {(actions || link) && <th className="num" />}
            </tr>
          </thead>
          <tbody>
            {shown.slice(at * pageSize, (at + 1) * pageSize).map((r) => (
              <tr key={r.id} className={link ? 'click' : ''} onClick={(e) => {
                if (link && !(e.target as HTMLElement).closest('a,button,input,select,.overlay')) nav(link(r))
              }}>
                {visible.map(({ c }, n) => <td key={c.label} className={`${right(c)} ${n === 0 || c.type === 'date' || /^[A-Z]{2,3}-[\d-]+$/.test(String(c.get(r))) ? 'keep' : ''}`}>{n === 0 && link ? <a href={`#${link(r)}`}>{show(c, r)}</a> : show(c, r)}</td>)}
                {(actions || link) && <td className="num"><div className="row-actions">{link && <button className="icon-btn" title="View details" aria-label="View details" onClick={() => nav(link(r))}><Eye size={15} /></button>}{actions?.(r)}</div></td>}
              </tr>
            ))}
          </tbody>
          {totals && (
            <tfoot><tr>
              {visible.map(({ c }, n) => <td key={c.label} className={right(c)}>{c.total ? (c.type === 'money' ? inr(sum(shown, (r) => c.get(r) as number)) : sum(shown, (r) => c.get(r) as number)) : n === 0 ? 'Total' : ''}</td>)}
              {(actions || link) && <td />}
            </tr></tfoot>
          )}
        </table>
        {!shown.length && <Empty text={empty} />}
      </div>
      <div className="pager">
        <span>{shown.length} record{shown.length === 1 ? '' : 's'}</span>
        {pages > 1 && <div>
          <Button small disabled={at === 0} onClick={() => setPage(at - 1)}>Previous</Button>
          <span>Page {at + 1} of {pages}</span>
          <Button small disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>Next</Button>
        </div>}
      </div>
    </div>
    </>
  )
}

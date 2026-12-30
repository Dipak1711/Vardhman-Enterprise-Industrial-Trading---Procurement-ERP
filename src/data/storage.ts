/**
 * Persistence layer. UI code only talks to Repository; to move to Supabase or another
 * backend, provide a different StorageAdapter (or a Repository with the same methods).
 */
import { COLLECTIONS, type DB } from './types.ts'

export const DB_VERSION = 1
export const DB_KEY = 'vardhman-erp:db'

export interface StorageAdapter {
  read(key: string): string | null
  write(key: string, value: string): void
}

export const localAdapter: StorageAdapter = {
  read: (k) => localStorage.getItem(k),
  write: (k, v) => localStorage.setItem(k, v),
}

/** Returns the parsed database, or throws with a readable reason. */
export function parseDB(raw: string): DB {
  let data: any
  try { data = JSON.parse(raw) } catch { throw new Error('The file is not valid JSON.') }
  if (!data || typeof data !== 'object' || data.version !== DB_VERSION) throw new Error('This is not a compatible ERP backup.')
  if (!data.settings?.companyName || typeof data.counters !== 'object' || !data.counters) throw new Error('Company settings or numbering data is missing.')
  for (const c of COLLECTIONS) {
    if (!Array.isArray(data[c])) throw new Error(`Section "${c}" is missing or damaged.`)
    if (data[c].some((r: any) => !r || typeof r.id !== 'string')) throw new Error(`Section "${c}" contains an invalid record.`)
  }
  return upgrade(data as DB)
}

/** Puts data saved by an earlier build back on the five roles, and repairs an old follow-up assignee. */
function upgrade(db: DB): DB {
  const extra = ['emp-qc', 'emp-operator', 'emp-viewer', 'emp-supervisor']
  db.employees = db.employees.filter((e) => !extra.includes(e.id))
  for (const e of db.employees) {
    const role = e.role as string
    if (role === 'Director') e.role = 'Owner'
    else if (['Plant Head', 'QC', 'Operator', 'Viewer', 'Supervisor'].includes(role)) e.role = 'Operations'
    if (e.email.endsWith('@vardhman.local')) e.email = `${e.name.split(' ')[0].toLowerCase()}@vardhman.example.com`
  }
  for (const f of db.followUps) if (f.assignedId === 'emp-accounts4') f.assignedId = 'emp-accounts'
  // There is no separate issue step: a purchase order is live as soon as it is created.
  for (const po of db.purchaseOrders) if (po.status === 'Draft') po.status = 'Issued'
  return db
}

export class Repository {
  private adapter: StorageAdapter
  private seed: () => DB
  private listeners = new Set<() => void>()
  private state: DB
  notice = ''

  constructor(adapter: StorageAdapter, seed: () => DB) {
    this.adapter = adapter
    this.seed = seed
    this.state = this.load()
  }

  private load(): DB {
    const raw = this.adapter.read(DB_KEY)
    if (raw) {
      try { return parseDB(raw) } catch (e) {
        // Keep the damaged copy so nothing is lost, then start from demo data.
        try { this.adapter.write(`${DB_KEY}:damaged-${Date.now()}`, raw) } catch { /* storage full */ }
        this.notice = `Saved data could not be read (${(e as Error).message}) Demo data was loaded; the damaged copy was kept in browser storage.`
      }
    }
    const db = upgrade(this.seed())
    try { this.persist(db) } catch (e) { this.notice = (e as Error).message }
    return db
  }

  private persist(db: DB) {
    try { this.adapter.write(DB_KEY, JSON.stringify(db)) } catch {
      throw new Error('Could not save: browser storage is full or blocked. Remove large attachments or export a backup.')
    }
  }

  getSnapshot = () => this.state

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }

  /** All-or-nothing update: if the change or the save throws, nothing is modified. */
  transaction<T>(change: (draft: DB) => T): T {
    const draft = structuredClone(this.state)
    const result = change(draft)
    this.persist(draft)
    this.commit(draft)
    return result
  }

  replace(db: DB) {
    this.persist(db)
    this.commit(db)
  }

  reset() { this.replace(upgrade(this.seed())) }

  /** Re-read after another browser tab saved. */
  reload() {
    const raw = this.adapter.read(DB_KEY)
    if (!raw) return
    try { this.commit(parseDB(raw)) } catch { /* ignore partial writes */ }
  }

  private commit(db: DB) {
    this.state = db
    this.listeners.forEach((l) => l())
  }
}

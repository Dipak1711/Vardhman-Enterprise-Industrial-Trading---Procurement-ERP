import { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { AlertCircle, CheckCircle2, X } from 'lucide-react'
import type { DB, Employee } from '../data/types'
import { DB_KEY, Repository, localAdapter } from '../data/storage'
import { seed } from '../data/seed'
import { setActor } from '../domain/actions'
import { accessOf, levelOf } from '../domain/permissions'
import { applyLists } from '../domain/lists'

export const repo = new Repository(localAdapter, seed)
const USER_KEY = 'vardhman-erp:user'

interface ConfirmOptions { title: string; message: string; label?: string; danger?: boolean; onYes: () => void }
interface AppState {
  db: DB
  user?: Employee
  login: (id: string | null) => void
  /** May open the page. */
  can: (key: string) => boolean
  /** May also change things on it. */
  canEdit: (key: string) => boolean
  cost: boolean
  /** Runs a data change atomically. Returns null (and shows the reason) if it fails. */
  run: <T>(change: (d: DB) => T, success?: string) => { value: T } | null
  toast: (text: string, error?: boolean) => void
  confirm: (o: ConfirmOptions) => void
}

const Ctx = createContext<AppState>(null!)
export const useApp = () => useContext(Ctx)

export function AppProvider({ children }: { children: ReactNode }) {
  const db = useSyncExternalStore(repo.subscribe, repo.getSnapshot)
  const [userId, setUserId] = useState(() => localStorage.getItem(USER_KEY))
  const [toasts, setToasts] = useState<{ id: number; text: string; error: boolean }[]>([])
  const [ask, setAsk] = useState<ConfirmOptions | null>(null)
  const user = db.employees.find((e) => e.id === userId && e.active)
  setActor(user?.name || 'System')
  applyLists(db.settings.lists)
  const level = (key: string) => user ? levelOf(db.settings, user.role, key) : 'hidden'

  const toast = useCallback((text: string, error = false) => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t.slice(-3), { id, text, error }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), error ? 7000 : 3500)
  }, [])

  useEffect(() => {
    if (repo.notice) toast(repo.notice, true)
    const sync = (e: StorageEvent) => { if (e.key === DB_KEY) repo.reload() }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [toast])

  const value: AppState = {
    db, user,
    login: (id) => {
      if (id) localStorage.setItem(USER_KEY, id); else localStorage.removeItem(USER_KEY)
      setUserId(id)
    },
    can: (key) => level(key) !== 'hidden',
    canEdit: (key) => level(key) === 'write',
    cost: !!user && accessOf(db.settings, user.role).cost,
    run: (change, success) => {
      // Safety net for read-only pages, whichever button was used.
      if (level(location.hash.split(/[/?]/)[1] || 'dashboard') === 'read') { toast('View only: your role cannot change this page.', true); return null }
      try {
        const result = repo.transaction(change)
        if (success) toast(success)
        return { value: result }
      } catch (e) {
        toast((e as Error).message, true)
        return null
      }
    },
    toast,
    confirm: setAsk,
  }

  return (
    <Ctx.Provider value={value}>
      {children}
      {ask && (
        <div className="overlay confirm-overlay">
          <div className="modal small" role="alertdialog">
            <div className="modal-head"><h3>{ask.title}</h3></div>
            <div className="modal-body"><p>{ask.message}</p></div>
            <div className="modal-foot">
              <button className="btn" onClick={() => setAsk(null)}>Cancel</button>
              <button className={`btn ${ask.danger ? 'danger' : 'primary'}`} onClick={() => { setAsk(null); ask.onYes() }}>{ask.label || 'Confirm'}</button>
            </div>
          </div>
        </div>
      )}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.error ? 'error' : ''}`}>
            {t.error ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
            <span>{t.text}</span>
            <button onClick={() => setToasts((all) => all.filter((x) => x.id !== t.id))} aria-label="Dismiss"><X size={14} /></button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  )
}

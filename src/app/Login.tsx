import { useState, type FormEvent } from 'react'
import { Eye, EyeOff, Lock, Mail } from 'lucide-react'
import type { Role } from '../data/types'
import { useApp } from './store'

const ROLES: { role: Role; password: string; about: string }[] = [
  { role: 'Owner', password: 'Own@12345', about: 'Full access, including finance and profit' },
  { role: 'Sales', password: 'Sales@12345', about: 'Leads, customers, quotations, orders' },
  { role: 'Purchase', password: 'Pur@12345', about: 'Suppliers, rates, purchasing' },
  { role: 'Accounts', password: 'Acc@12345', about: 'Invoices, payments, financial reports' },
  { role: 'Operations', password: 'Opr@12345', about: 'Stock, job work, dispatch' },
]

export function Login() {
  const { db, login } = useApp()
  const emailFor = (role: Role) => db.employees.find((e) => e.active && e.role === role)?.email || ''
  const passwordFor = (role: Role) => ROLES.find((r) => r.role === role)!.password
  const [role, setRole] = useState<Role>('Owner')
  const [email, setEmail] = useState(() => emailFor('Owner'))
  const [password, setPassword] = useState(() => passwordFor('Owner'))
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')

  const pick = (r: Role) => { setRole(r); setEmail(emailFor(r)); setPassword(passwordFor(r)); setError('') }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const user = db.employees.find((x) => x.active && x.email.toLowerCase() === email.trim().toLowerCase())
    if (!user || password !== passwordFor(user.role)) return setError('Incorrect email or password.')
    location.hash = '#/'
    login(user.id)
  }

  return (
    <div className="login">
      <div className="login-card">
        <div className="login-brand">
          <i>VE</i>
          <h1>{db.settings.companyName}</h1>
          <span>SECURE ACCESS</span>
          <hr />
          <p>Industrial trading &amp; procurement — quotation to payment</p>
        </div>
        <form className="login-form" onSubmit={submit} noValidate>
          <h2>Sign in</h2>
          <p>Login with demo credentials.</p>
          <div className="role-tabs" role="tablist" aria-label="Demo role">
            {ROLES.map((r) => <button type="button" role="tab" aria-selected={r.role === role} title={r.about} className={r.role === role ? 'on' : ''} key={r.role} onClick={() => pick(r.role)}>{r.role}</button>)}
          </div>
          <label htmlFor="login-email">Email</label>
          <div className="login-input"><Mail size={17} /><input id="login-email" type="email" autoComplete="username" value={email} onChange={(e) => { setEmail(e.target.value); setError('') }} /></div>
          <label htmlFor="login-password">Password</label>
          <div className="login-input">
            <Lock size={17} /><input id="login-password" type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => { setPassword(e.target.value); setError('') }} />
            <button type="button" className="icon-btn" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>{show ? <EyeOff size={17} /> : <Eye size={17} />}</button>
          </div>
          {error && <div className="login-error" role="alert">{error}</div>}
          <button type="submit" className="btn primary login-submit">Sign In</button>
          <div className="demo-box">
            <b>Demo credentials ({role})</b>
            <span>Email: <strong>{emailFor(role) || 'no active user for this role'}</strong></span>
            <span>Password: <strong>{passwordFor(role)}</strong></span>
            <small>{ROLES.find((r) => r.role === role)!.about}. Demo only; this is not real security.</small>
          </div>
        </form>
      </div>
    </div>
  )
}

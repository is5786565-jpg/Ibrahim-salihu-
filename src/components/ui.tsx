import { useId, type ComponentProps, type ReactNode } from 'react'
import { Link, Navigate, NavLink, useLocation } from 'react-router'
import { COUNTRIES, COUNTRY_CODE_BY_NAME } from '../lib/format'
import { useLanguage } from '../lib/i18n'
import { useSession } from '../lib/session'

const PATHS = {
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm5 12 4.5 4.5',
  spark: 'M12 3l2 6.5L20.5 12 14 14.5 12 21l-2-6.5L3.5 12 10 9.5 12 3Z',
  bookmark: 'M6.5 4h11v16.5L12 16.5l-5.5 4V4Z',
  person: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM4.5 20.5c.8-4 3.7-5.5 7.5-5.5s6.7 1.5 7.5 5.5',
  home: 'M4 11l8-7 8 7v9h-5.5v-6h-5v6H4v-9Z',
  out: 'M9 5H5v14h14v-4M13 5h6v6M19 5l-9 9',
  menu: 'M4 7h16M4 12h16M4 17h16',
  close: 'M6 6l12 12M18 6L6 18',
}
export const Icon = ({ name, size = 20, fill }: { name: keyof typeof PATHS; size?: number; fill?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
)

/** The gold seal appears only next to something a GIG WORLD admin has verified. */
export const Seal = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="seal">
    <path fill="#F2B632" d="M12 1.5l2.7 2 3.3-.2 1 3.2 2.8 1.8-1.1 3.2 1.1 3.2-2.8 1.8-1 3.2-3.3-.2-2.7 2-2.7-2-3.3.2-1-3.2-2.8-1.8 1.1-3.2-1.1-3.2L5 6.5l1-3.2 3.3.2 2.7-2Z" />
    <path fill="none" stroke="#081838" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" d="M8 11.7l2.7 2.7 5.2-5.4" />
  </svg>
)

export const Loading = ({ rows = 3 }: { rows?: number }) => (
  <div className="skeleton" role="status" aria-label="Loading">
    {Array.from({ length: rows }, (_, i) => <div key={i}><span /><span /><span /></div>)}
  </div>
)

export const Notice = ({ tone = 'info', children }: { tone?: 'info' | 'error' | 'good'; children: ReactNode }) => (
  <div className={`notice ${tone}`} role={tone === 'error' ? 'alert' : 'status'}>{children}</div>
)

export const Failed = ({ children, retry }: { children: ReactNode; retry: () => void }) => (
  <Notice tone="error">{children} <button className="text-button" onClick={retry}>Try again</button></Notice>
)

export const Empty = ({ title, children, to, action }: { title: string; children: ReactNode; to?: string; action?: string }) => (
  <div className="empty">
    <h2>{title}</h2>
    <p>{children}</p>
    {to && <Link className="button" to={to}>{action}</Link>}
  </div>
)

export function Field({ label, hint, children }: { label: string; hint?: string; children: (props: { id: string; 'aria-describedby'?: string }) => ReactNode }) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-describedby': hint ? `${id}-hint` : undefined })}
      {hint && <small id={`${id}-hint`}>{hint}</small>}
    </div>
  )
}

export function CountrySelect({ empty, ...props }: ComponentProps<'select'> & { empty: string }) {
  const { language } = useLanguage()
  const displayNames = new Intl.DisplayNames([language === 'ha' ? 'ha-NG' : language], { type: 'region' })
  const value = props.value ?? props.defaultValue
  return (
    <select {...props}>
      <option value="">{empty}</option>
      {typeof value === 'string' && value && !COUNTRIES.includes(value) && <option>{value}</option>}
      {COUNTRIES.map((c) => {
        const code = COUNTRY_CODE_BY_NAME.get(c)
        return <option key={c} value={c}>{code ? displayNames.of(code) ?? c : c}</option>
      })}
    </select>
  )
}

export const Tabs = ({ base, items, label }: { base: string; label: string; items: [path: string, text: string][] }) => (
  <nav className="tabs" aria-label={label}>
    {items.map(([path, text]) => <NavLink key={path} end to={path ? `${base}/${path}` : base}>{text}</NavLink>)}
  </nav>
)

export function RequireSignIn({ children }: { children: ReactNode }) {
  const { ready, user } = useSession()
  const { pathname, search } = useLocation()
  if (!ready) return <div className="wrap page"><Loading /></div>
  if (!user) return <Navigate to={`/sign-in?next=${encodeURIComponent(pathname + search)}`} replace />
  return children
}

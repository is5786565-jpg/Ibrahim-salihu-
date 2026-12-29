import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { ago, daysFromNow, deadlineText, formatDate, host, isStale, safeUrl } from '../lib/format'
import { useSession } from '../lib/session'
import { KIND_LABEL, type Opportunity } from '../lib/types'
import { Icon, Seal } from './ui'

/** The three things every listing must carry: status, last check and official source. */
export function CheckStrip({ item }: { item: Opportunity }) {
  const url = safeUrl(item.official_url)
  return (
    <dl className="checks">
      <div><dt>Status</dt><dd><Seal />Verified{item.verified_at && ` ${formatDate(item.verified_at)}`}</dd></div>
      <div>
        <dt>Last checked</dt>
        <dd className={item.last_checked_at && isStale(item.last_checked_at) ? 'stale' : ''}>{item.last_checked_at ? ago(item.last_checked_at) : 'Not recorded'}</dd>
      </div>
      <div><dt>Official source</dt><dd>{url && <a href={url} target="_blank" rel="noopener noreferrer">{host(url)}<Icon name="out" size={15} /></a>}</dd></div>
    </dl>
  )
}

export function SaveButton({ item, wide }: { item: { id: string; title: string }; wide?: boolean }) {
  const { user, saved, toggleSaved } = useSession()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const on = saved.has(item.id)
  async function click() {
    if (!user) return navigate(`/sign-in?next=${encodeURIComponent(`/opportunities/${item.id}`)}`)
    setBusy(true)
    setFailed(false)
    await toggleSaved(item.id).catch(() => setFailed(true))
    setBusy(false)
  }
  const text = failed ? 'Not saved, try again' : on ? 'Saved' : 'Save'
  return (
    <button className={wide ? 'button outline' : 'save'} aria-pressed={on} aria-label={wide ? undefined : `${text}: ${item.title}`} disabled={busy} onClick={click}>
      <Icon name="bookmark" fill={on} />{(wide || failed) && text}
    </button>
  )
}

export function OpportunityRow({ item, children }: { item: Opportunity; children?: ReactNode }) {
  const soon = item.deadline && daysFromNow(item.deadline) <= 14
  return (
    <article className="row">
      <div className="row-top">
        <div>
          <p className="row-meta"><b>{KIND_LABEL[item.kind]}</b><span>{item.country || 'Country not stated'}</span>{item.remote_allowed && <span>Remote allowed</span>}</p>
          <h3><Link to={`/opportunities/${item.id}`}>{item.title}</Link></h3>
          <p className="provider">{item.provider_name}</p>
        </div>
        <div className="row-side"><span className={soon ? 'deadline soon' : 'deadline'}>{deadlineText(item.deadline)}</span><SaveButton item={item} /></div>
      </div>
      {children}
      <CheckStrip item={item} />
    </article>
  )
}

import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { SubmissionForm } from '../components/SubmissionForm'
import { Empty, Failed, Field, Icon, Loading, Notice, RequireSignIn, Seal, Tabs } from '../components/ui'
import { ago, deadlineText, errorText, formatDate, host, isStale, money, safeUrl, today, useAsync, usePageTitle } from '../lib/format'
import { useSession } from '../lib/session'
import { supabase } from '../lib/supabase'
import { KIND_LABEL, type Institution, type Opportunity, type Submission } from '../lib/types'
import { useLanguage } from '../lib/i18n'

export default function Admin() {
  usePageTitle('Admin')
  const { tab = '' } = useParams()
  const { isAdmin } = useSession()
  return (
    <RequireSignIn>
      <div className="wrap page">
        {!isAdmin ? <Empty title="Admins only" to="/" action="Go to home">Your account does not have admin access.</Empty> : (
          <>
            <h1>Admin dashboard</h1>
            <Tabs base="/admin" label="Admin" items={[['', 'Overview'], ['review', 'Review queue'], ['add', 'Add opportunity'], ['listings', 'Listings'], ['institutions', 'Institutions'], ['billing', 'Subscriptions'], ['activity', 'Activity']]} />
            {tab === 'review' ? <Review /> : tab === 'add' ? <Add /> : tab === 'listings' ? <Listings /> : tab === 'institutions' ? <InstitutionReview /> : tab === 'billing' ? <BillingTab /> : tab === 'activity' ? <Activity /> : <Overview />}
          </>
        )}
      </div>
    </RequireSignIn>
  )
}

const Url = ({ href }: { href: string | null }) => {
  const url = safeUrl(href)
  return url ? <a href={url} target="_blank" rel="noopener noreferrer">{host(url)}<Icon name="out" size={15} /></a> : <>Not given</>
}

function Overview() {
  const result = useAsync(async () => {
    const monthAgo = new Date(Date.now() - 30 * 86400000).toISOString()
    const now = new Date().toISOString()
    const count = (table: string) => supabase.from(table).select('*', { count: 'exact', head: true })
    const all = await Promise.all([
      count('opportunity_submissions').eq('review_status', 'under_review'),
      count('partner_profiles').eq('verification_status', 'pending'),
      count('opportunities').eq('status', 'verified').or(`deadline.is.null,deadline.gte.${today()}`),
      count('opportunities').eq('status', 'verified').lt('last_checked_at', monthAgo).or(`deadline.is.null,deadline.gte.${today()}`),
      count('partner_profiles').eq('verification_status', 'verified'),
      count('user_subscriptions').eq('status', 'active').gt('expires_at', now),
      count('profiles'),
    ])
    const failed = all.find((r) => r.error)
    if (failed) throw failed.error
    return all.map((r) => r.count ?? 0)
  }, [])
  if (result.error) return <Failed retry={result.reload}>{result.error}</Failed>
  if (!result.data) return <Loading rows={2} />
  const [review, pending, live, stale, institutions, subscribers, users] = result.data
  return (
    <>
      <h2>Needs attention</h2>
      <ul className="todo">
        <li><Link to="/admin/review"><b>{review}</b>{review === 1 ? 'opportunity' : 'opportunities'} to review</Link></li>
        <li><Link to="/admin/institutions"><b>{pending}</b>{pending === 1 ? 'institution' : 'institutions'} to review</Link></li>
        <li><Link to="/admin/listings"><b>{stale}</b>{stale === 1 ? 'listing' : 'listings'} not checked for a month</Link></li>
      </ul>
      <h2>Platform</h2>
      <dl className="totals"><div><dt>Live listings</dt><dd>{live}</dd></div><div><dt>Verified institutions</dt><dd>{institutions}</dd></div><div><dt>Paid subscribers</dt><dd>{subscribers}</dd></div><div><dt>Users</dt><dd>{users}</dd></div></dl>
    </>
  )
}

function Review() {
  const result = useAsync(async () => {
    const { data, error } = await supabase.from('opportunity_submissions').select('*').eq('review_status', 'under_review').order('created_at').limit(100)
    if (error) throw error
    return data as Submission[]
  }, [])
  const [message, setMessage] = useState('')
  if (result.error) return <Failed retry={result.reload}>{result.error}</Failed>
  if (!result.data) return <Loading />
  return (
    <>
      {message && <Notice tone="good">{message}</Notice>}
      {!result.data.length && <Empty title="The queue is empty" to="/admin/add" action="Add an opportunity">New submissions from verified institutions appear here.</Empty>}
      {result.data.map((s) => <ReviewItem key={s.id} item={s} reload={result.reload} done={(text) => { setMessage(text); result.reload() }} />)}
    </>
  )
}

const AI_STATUS: Record<Submission['ai_status'], string> = {
  pending: 'Not run yet', checking: 'Running', verified: 'Evidence supports it', needs_review: 'Not enough evidence', rejected: 'Evidence contradicts it', error: 'Check failed',
}

function ReviewItem({ item: s, reload, done }: { item: Submission; reload: () => void; done: (message: string) => void }) {
  const { translate } = useLanguage()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [checked, setChecked] = useState(false)
  const [notes, setNotes] = useState('')

  async function runAi() {
    setBusy('ai')
    setError('')
    const { data, error } = await supabase.functions.invoke('clever-handler', { body: { submission_id: s.id } })
    if (error) {
      const detail = await (error as { context?: Response }).context?.json?.().catch(() => null)
      setError(`${translate('AI check failed:')} ${detail?.error ?? errorText(error)}`)
    } else if (!data?.success) setError(`${translate('AI check failed:')} ${data?.error ?? translate('No result')}`)
    setBusy('')
    reload()
  }
  async function decide(approve: boolean) {
    setBusy('decide')
    setError('')
    const { error } = await supabase.rpc('gig_review_opportunity_submission', { p_submission_id: s.id, p_approve: approve, p_review_notes: notes.trim() || null })
    setBusy('')
    if (error) setError(errorText(error))
    else done(approve ? `“${s.title}” is now public.` : `“${s.title}” was rejected.`)
  }
  return (
    <article className="row review">
      <p className="row-meta"><b>{KIND_LABEL[s.kind]}</b><span>{s.country || 'Country not stated'}</span><span>Sent {formatDate(s.created_at)}</span></p>
      <h3>{s.title}</h3>
      <p className="provider">{s.provider_name}. {deadlineText(s.deadline)}{s.remote_allowed && '. Remote allowed'}</p>
      <dl className="facts">
        <div><dt>Official page</dt><dd><Url href={s.official_url} /></dd></div>
        <div><dt>Source</dt><dd><Url href={s.source_url} /></dd></div>
      </dl>
      <h4>Description</h4><p className="pre">{s.description || 'Not provided'}</p>
      <h4>Who can apply</h4><p className="pre">{s.eligibility || 'Not provided'}</p>
      <div className="ai">
        <div className="actions"><h4>AI evidence check: {AI_STATUS[s.ai_status]}{s.ai_confidence !== null && ` (${Math.round(Number(s.ai_confidence))}% confidence)`}</h4><button className="button outline small" disabled={!!busy} onClick={runAi}>{busy === 'ai' ? 'Searching the web…' : s.ai_checked_at ? 'Run again' : 'Run AI check'}</button></div>
        {s.ai_summary && <p>{s.ai_summary}</p>}
        {!!Object.keys(s.ai_checks ?? {}).length && <ul>{Object.entries(s.ai_checks).map(([k, v]) => <li key={k}>{k.replaceAll('_', ' ')}: <b>{v ? 'yes' : 'no'}</b></li>)}</ul>}
        {!!s.ai_evidence?.length && <ul>{s.ai_evidence.map((e) => <li key={e.url}><Url href={e.url} /> {e.title || e.reason}</li>)}</ul>}
      </div>
      <Field label="Note" hint="If you approve, this note is shown publicly on the listing.">{(p) => <textarea {...p} rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />}</Field>
      <label className="check"><input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />I opened the official page, and the title, deadline and eligibility match it</label>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="actions"><button className="button" disabled={!checked || !!busy} onClick={() => decide(true)}>Approve and publish</button><button className="button danger" disabled={!!busy} onClick={() => decide(false)}>Reject</button></div>
    </article>
  )
}

const Add = () => (
  <div className="narrow">
    <p className="lede">Add only what the official page says. The opportunity goes to the <Link to="/admin/review">review queue</Link> before it is published.</p>
    <SubmissionForm done={() => {}} />
  </div>
)

function Listings() {
  const result = useAsync(async () => {
    const { data, error } = await supabase.from('opportunities').select('*').order('last_checked_at', { ascending: true, nullsFirst: true }).limit(300)
    if (error) throw error
    return data as Opportunity[]
  }, [])
  if (result.error) return <Failed retry={result.reload}>{result.error}</Failed>
  if (!result.data) return <Loading />
  if (!result.data.length) return <Empty title="No listings yet" to="/admin/review" action="Open the review queue">Approved opportunities appear here so you can keep them up to date.</Empty>
  return <><p className="count">Listings waiting longest for a check come first.</p>{result.data.map((o) => <Listing key={o.id} item={o} reload={result.reload} />)}</>
}

const STATUS = { verified: 'Verified', under_review: 'Hidden, under review', rejected: 'Removed', expired: 'Closed' }

function Listing({ item: o, reload }: { item: Opportunity; reload: () => void }) {
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({})
  async function update(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    setState({ busy: true })
    const { error } = await supabase.rpc('gig_admin_recheck_opportunity', { p_id: o.id, p_status: form.get('status'), p_deadline: form.get('deadline') || null, p_notes: String(form.get('notes')).trim() || null })
    setState(error ? { error: errorText(error) } : {})
    if (!error) reload()
  }
  return (
    <details className="row">
      <summary>
        <span><b>{o.title}</b><small>{o.provider_name}. {deadlineText(o.deadline)}</small></span>
        <span className="summary-side"><span className={`tag ${o.status}`}>{STATUS[o.status]}</span><small className={!o.last_checked_at || isStale(o.last_checked_at) ? 'stale' : ''}>Checked {o.last_checked_at ? ago(o.last_checked_at) : 'never'}</small></span>
      </summary>
      <form className="form" onSubmit={update}>
        <p>Open <Url href={o.official_url} /> and compare it with the listing before you save.</p>
        <div className="pair">
          <Field label="Result">{(p) => <select {...p} name="status" defaultValue={o.status}><option value="verified">Still open and accurate</option><option value="expired">Closed</option><option value="under_review">Hide while I check</option><option value="rejected">Remove</option></select>}</Field>
          <Field label="Deadline">{(p) => <input {...p} name="deadline" type="date" defaultValue={o.deadline ?? ''} />}</Field>
        </div>
        <Field label="Public note" hint="Leave empty to keep the current note.">{(p) => <input {...p} name="notes" maxLength={1000} placeholder={o.verification_notes ?? ''} />}</Field>
        {state.error && <Notice tone="error">{state.error}</Notice>}
        <button className="button small" disabled={state.busy}>Record check</button>
      </form>
    </details>
  )
}

function InstitutionReview() {
  const result = useAsync(async () => {
    const { data, error } = await supabase.from('partner_profiles').select('*').order('created_at', { ascending: false }).limit(300)
    if (error) throw error
    return (data as Institution[]).sort((a, b) => Number(b.verification_status === 'pending') - Number(a.verification_status === 'pending'))
  }, [])
  if (result.error) return <Failed retry={result.reload}>{result.error}</Failed>
  if (!result.data) return <Loading />
  if (!result.data.length) return <Empty title="No registrations yet">Institutions that register appear here for review.</Empty>
  return <>{result.data.map((i) => <InstitutionItem key={i.id} item={i} reload={result.reload} />)}</>
}

function InstitutionItem({ item: i, reload }: { item: Institution; reload: () => void }) {
  const [notes, setNotes] = useState('')
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({})
  async function decide(decision: Institution['verification_status']) {
    setState({ busy: true })
    const { error } = await supabase.rpc('gig_admin_review_institution', { p_id: i.id, p_decision: decision, p_notes: notes })
    setState(error ? { error: errorText(error) } : {})
    if (!error) { setNotes(''); reload() }
  }
  return (
    <article className="row">
      <h3>{i.verification_status === 'verified' && <Seal size={20} />}{i.organization_name}</h3>
      <p><span className={`tag ${i.verification_status}`}>{{ pending: 'Waiting for review', verified: 'Verified', rejected: 'Not approved' }[i.verification_status]}</span></p>
      <dl className="facts">
        <div><dt>Website</dt><dd><Url href={i.website_url} /></dd></div><div><dt>Official email</dt><dd>{i.official_email}</dd></div>
        <div><dt>Country</dt><dd>{i.country || 'Not given'}</dd></div><div><dt>Registration number</dt><dd>{i.registration_number || 'Not given'}</dd></div>
        <div><dt>Document</dt><dd><Url href={i.registration_document_url} /></dd></div><div><dt>Registered</dt><dd>{formatDate(i.created_at)}</dd></div>
      </dl>
      {i.verification_notes && <p>Note: {i.verification_notes}</p>}
      <Field label="Note to the institution">{(p) => <input {...p} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />}</Field>
      {state.error && <Notice tone="error">{state.error}</Notice>}
      <div className="actions">
        {i.verification_status === 'pending' ? <><button className="button" disabled={state.busy} onClick={() => decide('verified')}>Verify institution</button><button className="button danger" disabled={state.busy} onClick={() => decide('rejected')}>Do not approve</button></>
          : <button className="button outline" disabled={state.busy} onClick={() => decide('pending')}>{i.verification_status === 'verified' ? 'Withdraw verification' : 'Reopen registration'}</button>}
      </div>
    </article>
  )
}

function BillingTab() {
  const result = useAsync(async () => {
    const [subs, payments, people] = await Promise.all([
      supabase.from('user_subscriptions').select('id,user_id,expires_at,subscription_plans(name)').eq('status', 'active').order('expires_at').limit(200),
      supabase.from('payment_transactions').select('id,user_id,amount,currency,status,provider_reference,created_at').order('created_at', { ascending: false }).limit(200),
      supabase.from('profiles').select('id,full_name').limit(1000),
    ])
    const error = subs.error ?? payments.error ?? people.error
    if (error) throw error
    const names = new Map(people.data!.map((p) => [p.id as string, p.full_name as string]))
    return { subs: subs.data as unknown as { id: string; user_id: string; expires_at: string; subscription_plans: { name: string } }[], payments: payments.data!, name: (id: string) => names.get(id) || 'Name not set' }
  }, [])
  if (result.error) return <Failed retry={result.reload}>{result.error}</Failed>
  if (!result.data) return <Loading />
  const { subs, payments, name } = result.data
  return (
    <>
      <h2>Active subscriptions</h2>
      {subs.length ? <div className="table"><table><thead><tr><th>User</th><th>Plan</th><th>Until</th></tr></thead><tbody>{subs.map((s) => <tr key={s.id}><td>{name(s.user_id)}</td><td>{s.subscription_plans?.name}</td><td>{formatDate(s.expires_at)}</td></tr>)}</tbody></table></div> : <p>No one has an active paid plan.</p>}
      <h2>Payments</h2>
      {payments.length ? <div className="table"><table><thead><tr><th>Date</th><th>User</th><th>Amount</th><th>Status</th><th>Reference</th></tr></thead><tbody>{payments.map((t) => <tr key={t.id}><td>{formatDate(t.created_at)}</td><td>{name(t.user_id)}</td><td>{money(Number(t.amount), t.currency)}</td><td>{t.status[0].toUpperCase() + t.status.slice(1)}</td><td><code>{t.provider_reference}</code></td></tr>)}</tbody></table></div> : <p>No payments yet.</p>}
    </>
  )
}

function Activity() {
  const result = useAsync(async () => {
    const { data, error } = await supabase.from('admin_audit_log').select('id,action,details,created_at').order('created_at', { ascending: false }).limit(100)
    if (error) throw error
    return data as { id: string; action: string; details: Record<string, string | null>; created_at: string }[]
  }, [])
  if (result.error) return <Failed retry={result.reload}>{result.error}</Failed>
  if (!result.data) return <Loading />
  if (!result.data.length) return <Empty title="No activity yet">Every approval, rejection and re-check is recorded here.</Empty>
  const label = (a: string) => { const t = a.replaceAll('_', ' '); return t[0].toUpperCase() + t.slice(1) }
  return <div className="table"><table><thead><tr><th>When</th><th>Action</th><th>Note</th></tr></thead><tbody>{result.data.map((a) => <tr key={a.id}><td>{new Date(a.created_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</td><td>{label(a.action)}</td><td>{a.details?.review_notes || a.details?.notes || ''}</td></tr>)}</tbody></table></div>
}

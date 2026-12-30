import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { OpportunityRow } from '../components/OpportunityRow'
import { CountrySelect, Empty, Failed, Field, Loading, Notice, RequireSignIn, Tabs } from '../components/ui'
import { deadlineText, errorText, formatDate, money, useAsync, usePageTitle } from '../lib/format'
import { useSession } from '../lib/session'
import { api, supabase } from '../lib/supabase'
import { KIND_PLURAL, KINDS, type MyPlan, type Opportunity } from '../lib/types'

export function Account() {
  usePageTitle('My account')
  const { tab = '' } = useParams()
  const navigate = useNavigate()
  const { user } = useSession()
  return (
    <RequireSignIn>
      <div className="wrap page">
        <div className="page-head">
          <div><h1>My account</h1><p>{user?.email}</p></div>
          <button className="button outline small" onClick={() => supabase.auth.signOut().then(() => navigate('/'))}>Sign out</button>
        </div>
        <Tabs base="/account" label="Account" items={[['', 'Saved'], ['applications', 'Applications'], ['profile', 'Profile'], ['plan', 'Plan']]} />
        {tab === 'applications' ? <Applications /> : tab === 'profile' ? <Profile /> : tab === 'plan' ? <MyPlanTab /> : <Saved />}
      </div>
    </RequireSignIn>
  )
}

function Saved() {
  const { saved } = useSession()
  const result = useAsync(async () => {
    const { data, error } = await supabase.from('saved_opportunities').select('opportunities(*)').order('created_at', { ascending: false })
    if (error) throw error
    return (data as unknown as { opportunities: Opportunity | null }[]).map((r) => r.opportunities)
  }, [])
  if (result.loading) return <Loading />
  if (result.error) return <Failed retry={result.reload}>{result.error}</Failed>
  const open = result.data!.filter((o): o is Opportunity => !!o && o.status === 'verified' && saved.has(o.id))
  const closed = result.data!.filter((o) => !o || o.status !== 'verified').length
  return (
    <>
      {open.map((o) => <OpportunityRow key={o.id} item={o} />)}
      {closed > 0 && <p className="count">{closed} saved {closed === 1 ? 'listing has' : 'listings have'} closed or {closed === 1 ? 'is' : 'are'} no longer verified.</p>}
      {!open.length && !closed && <Empty title="Nothing saved yet" to="/opportunities" action="Browse opportunities">Use the bookmark on any listing to keep it here.</Empty>}
    </>
  )
}

const STAGES = ['interested', 'preparing', 'submitted', 'interview', 'accepted', 'rejected', 'withdrawn']
interface Tracked { id: string; status: string; notes: string | null; opportunities: Opportunity | null }

function Applications() {
  const result = useAsync(async () => {
    const { data, error } = await supabase.from('application_tracking').select('id,status,notes,opportunities(*)').order('updated_at', { ascending: false })
    if (error) throw error
    return data as unknown as Tracked[]
  }, [])
  if (result.loading && !result.data) return <Loading />
  if (result.error) return <Failed retry={result.reload}>{result.error}</Failed>
  if (!result.data!.length) return <Empty title="No applications tracked" to="/opportunities" action="Browse opportunities">Open a listing and choose “Track my application” to record your progress and notes.</Empty>
  return <>{result.data!.map((t) => <TrackedRow key={t.id} item={t} reload={result.reload} />)}</>
}

function TrackedRow({ item, reload }: { item: Tracked; reload: () => void }) {
  const [state, setState] = useState<{ error?: string; saved?: boolean }>({})
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const { error } = await supabase.from('application_tracking').update({ status: form.get('status'), notes: String(form.get('notes')).trim() || null, updated_at: new Date().toISOString() }).eq('id', item.id)
    setState(error ? { error: errorText(error) } : { saved: true })
  }
  async function remove() {
    const { error } = await supabase.from('application_tracking').delete().eq('id', item.id)
    if (error) setState({ error: errorText(error) })
    else reload()
  }
  const o = item.opportunities
  return (
    <article className="row">
      <h3>{o ? <Link to={`/opportunities/${o.id}`}>{o.title}</Link> : 'This listing has closed'}</h3>
      {o && <p className="provider">{o.provider_name}. {deadlineText(o.deadline)}</p>}
      <form className="track" onSubmit={save} onChange={() => setState({})}>
        <Field label="Progress">{(p) => <select {...p} name="status" defaultValue={item.status}>{STAGES.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}</select>}</Field>
        <Field label="Notes">{(p) => <textarea {...p} name="notes" rows={2} maxLength={2000} defaultValue={item.notes ?? ''} />}</Field>
        <div className="actions"><button className="button small">Save</button><button type="button" className="text-button" onClick={remove}>Stop tracking</button>{state.saved && <span role="status">Saved</span>}</div>
      </form>
      {state.error && <Notice tone="error">{state.error}</Notice>}
    </article>
  )
}

const LANGUAGES = { en: 'English', ha: 'Hausa', ar: 'Arabic', fr: 'French' }
const EDUCATION = ['Secondary school', 'Diploma or certificate', 'Bachelor’s degree', 'Master’s degree', 'Doctorate', 'Other']

function Profile() {
  const { user } = useSession()
  const [state, setState] = useState<{ busy?: boolean; error?: string; saved?: boolean }>({})
  const result = useAsync(async () => {
    const { data, error } = await supabase.from('profiles').select('*').eq('id', user!.id).maybeSingle()
    if (error) throw error
    return data ?? {}
  }, [user!.id])
  if (result.loading) return <Loading rows={2} />
  if (result.error) return <Failed retry={result.reload}>{result.error}</Failed>
  const p = result.data
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const text = (key: string) => String(form.get(key) ?? '').trim() || null
    setState({ busy: true })
    const { error } = await supabase.from('profiles').upsert({
      id: user!.id, full_name: text('full_name'), country: text('country'), preferred_language: text('preferred_language') ?? 'en',
      education_level: text('education_level'), field_of_interest: text('field_of_interest'),
      skills: (text('skills') ?? '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 30),
      opportunity_goal: form.getAll('goal'), updated_at: new Date().toISOString(),
    })
    setState(error ? { error: errorText(error) } : { saved: true })
  }
  return (
    <form className="form" onSubmit={save} onChange={() => setState({})}>
      <p>GIG AI uses these details to match you with listings. Your name is not sent to it.</p>
      <Field label="Full name">{(f) => <input {...f} name="full_name" autoComplete="name" maxLength={120} defaultValue={p.full_name ?? ''} />}</Field>
      <div className="pair">
        <Field label="Country">{(f) => <CountrySelect {...f} name="country" empty="Choose a country" defaultValue={p.country ?? ''} />}</Field>
        <Field label="Language for AI matches">{(f) => <select {...f} name="preferred_language" defaultValue={p.preferred_language ?? 'en'}>{Object.entries(LANGUAGES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}</Field>
      </div>
      <div className="pair">
        <Field label="Education">{(f) => (
          <select {...f} name="education_level" defaultValue={p.education_level ?? ''}>
            <option value="">Choose a level</option>
            {p.education_level && !EDUCATION.includes(p.education_level) && <option>{p.education_level}</option>}
            {EDUCATION.map((e) => <option key={e}>{e}</option>)}
          </select>
        )}</Field>
        <Field label="Field of interest">{(f) => <input {...f} name="field_of_interest" maxLength={200} defaultValue={p.field_of_interest ?? ''} />}</Field>
      </div>
      <Field label="Skills" hint="Separate skills with commas.">{(f) => <input {...f} name="skills" maxLength={600} defaultValue={(p.skills ?? []).join(', ')} />}</Field>
      <fieldset><legend>I am looking for</legend>{KINDS.map((k) => <label className="check" key={k}><input type="checkbox" name="goal" value={k} defaultChecked={(p.opportunity_goal ?? []).includes(k)} />{KIND_PLURAL[k]}</label>)}</fieldset>
      {state.error && <Notice tone="error">{state.error}</Notice>}
      <div className="actions"><button className="button" disabled={state.busy}>Save profile</button>{state.saved && <span role="status">Saved</span>}</div>
    </form>
  )
}

interface Payment { id: string; amount: number; currency: string; status: string; created_at: string }

function MyPlanTab() {
  const { user } = useSession()
  const [params, setParams] = useSearchParams()
  const reference = params.get('tx_ref')
  const cancelled = params.get('status') === 'cancelled'
  const [paid, setPaid] = useState<{ tone: 'good' | 'error' | 'info'; text: string } | null>(null)
  const result = useAsync(async () => {
    const [plan, payments] = await Promise.all([
      supabase.rpc('gig_get_my_subscription'),
      supabase.from('payment_transactions').select('id,amount,currency,status,created_at').eq('user_id', user!.id).order('created_at', { ascending: false }).limit(20),
    ])
    if (plan.error || payments.error) throw plan.error ?? payments.error
    return { plan: plan.data as MyPlan, payments: payments.data as Payment[] }
  }, [user!.id])

  useEffect(() => {
    if (!reference) return
    if (cancelled) {
      setPaid({ tone: 'info', text: 'You left checkout, so your plan has not changed.' })
      setParams({}, { replace: true })
      return
    }
    let live = true
    setPaid({ tone: 'info', text: 'Confirming your payment with Flutterwave…' })
    api<{ status: string }>('/api/payment-status', { reference }).then(({ status }) => {
      if (!live) return
      setPaid(status === 'successful' ? { tone: 'good', text: 'Payment confirmed. Your plan is active.' }
        : status === 'failed' ? { tone: 'error', text: 'The payment did not go through. You can try again from the plans page.' }
          : { tone: 'info', text: 'Flutterwave is still processing the payment. Your plan starts as soon as it is confirmed.' })
      if (status !== 'pending') setParams({}, { replace: true })
      result.reload()
    }, (e) => live && setPaid({ tone: 'error', text: errorText(e) }))
    return () => { live = false }
  }, [reference, cancelled])

  return (
    <>
      {paid && <Notice tone={paid.tone}>{paid.text}</Notice>}
      {result.error ? <Failed retry={result.reload}>{result.error}</Failed> : !result.data ? <Loading rows={2} /> : (
        <>
          <section className="my-plan">
            <h2>{result.data.plan.plan_name}</h2>
            <p>{result.data.plan.expires_at ? `Active until ${formatDate(result.data.plan.expires_at)}` : 'Free, with no end date'}</p>
            <label>AI requests today: {result.data.plan.ai_used_today} of {result.data.plan.daily_ai_limit}<meter min={0} max={result.data.plan.daily_ai_limit} value={result.data.plan.ai_used_today} /></label>
            <Link className="button" to="/plans">See plans</Link>
          </section>
          {!!result.data.payments.length && <section><h2>Payments</h2><div className="table"><table><thead><tr><th>Date</th><th>Amount</th><th>Status</th></tr></thead><tbody>{result.data.payments.map((t) => <tr key={t.id}><td>{formatDate(t.created_at)}</td><td>{money(Number(t.amount), t.currency)}</td><td>{t.status[0].toUpperCase() + t.status.slice(1)}</td></tr>)}</tbody></table></div></section>}
        </>
      )}
    </>
  )
}

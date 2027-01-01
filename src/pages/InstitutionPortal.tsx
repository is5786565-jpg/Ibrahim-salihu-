import { useState, type FormEvent } from 'react'
import { SubmissionForm } from '../components/SubmissionForm'
import { CountrySelect, Failed, Field, Loading, Notice, RequireSignIn, Seal } from '../components/ui'
import { errorText, formatDate, useAsync, usePageTitle } from '../lib/format'
import { useSession } from '../lib/session'
import { supabase } from '../lib/supabase'
import { KIND_LABEL, type Institution, type Submission } from '../lib/types'

export default function InstitutionPortal() {
  usePageTitle('Institution portal')
  return <RequireSignIn><Portal /></RequireSignIn>
}

const REVIEW = { under_review: 'Under review', approved: 'Approved', rejected: 'Not approved' }

function Portal() {
  const { user } = useSession()
  const id = user!.id
  const result = useAsync(async () => {
    const [profile, submissions] = await Promise.all([
      supabase.from('partner_profiles').select('*').eq('user_id', id).maybeSingle(),
      supabase.from('opportunity_submissions').select('*').eq('partner_user_id', id).order('created_at', { ascending: false }),
    ])
    if (profile.error || submissions.error) throw profile.error ?? submissions.error
    return { profile: profile.data as Institution | null, submissions: submissions.data as Submission[] }
  }, [id])
  if (result.error) return <div className="wrap page"><Failed retry={result.reload}>{result.error}</Failed></div>
  if (!result.data) return <div className="wrap page"><Loading /></div>
  const { profile, submissions } = result.data
  const verified = profile?.verification_status === 'verified'
  return (
    <div className="wrap page narrow">
      <h1>{profile ? profile.organization_name : 'Register your institution'}</h1>
      {verified ? <p className="with-seal"><Seal size={22} />Verified{profile.verified_at && ` ${formatDate(profile.verified_at)}`}</p>
        : profile?.verification_status === 'rejected' ? <Notice tone="error">Your registration was not approved.{profile.verification_notes && ` Reviewer’s note: ${profile.verification_notes}`}</Notice>
          : profile ? <Notice>Your registration is under review. You can correct the details below until it is decided.</Notice>
            : <p className="lede">Once our team has confirmed your official details, you can submit opportunities for review.</p>}
      {verified ? <section><h2>Submit an opportunity</h2><SubmissionForm provider={profile.organization_name} done={result.reload} /></section>
        : profile?.verification_status !== 'rejected' && <Registration key={profile?.id ?? 'new'} profile={profile} done={result.reload} />}
      {!!submissions.length && (
        <section>
          <h2>Your submissions</h2>
          {submissions.map((s) => (
            <article className="row" key={s.id}>
              <p className="row-meta"><b>{KIND_LABEL[s.kind]}</b><span>Sent {formatDate(s.created_at)}</span></p>
              <h3>{s.title}</h3>
              <p><span className={`tag ${s.review_status}`}>{REVIEW[s.review_status]}</span></p>
              {s.review_notes && <p>Reviewer’s note: {s.review_notes}</p>}
            </article>
          ))}
        </section>
      )}
    </div>
  )
}

function Registration({ profile, done }: { profile: Institution | null; done: () => void }) {
  const { user } = useSession()
  const [state, setState] = useState<{ busy?: boolean; error?: string; saved?: boolean }>({})
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const text = (key: string) => String(form.get(key) ?? '').trim() || null
    const values = {
      organization_name: text('organization_name'), official_email: text('official_email'), country: text('country'), website_url: text('website_url'),
      registration_number: text('registration_number'), registration_document_url: text('registration_document_url'), updated_at: new Date().toISOString(),
    }
    setState({ busy: true })
    const { error } = profile
      ? await supabase.from('partner_profiles').update(values).eq('id', profile.id)
      : await supabase.from('partner_profiles').insert({ ...values, user_id: user!.id })
    if (error) return setState({ error: errorText(error) })
    setState({ saved: true })
    done()
  }
  return (
    <form className="form" onSubmit={submit}>
      <Field label="Official name">{(p) => <input {...p} name="organization_name" required maxLength={200} defaultValue={profile?.organization_name} />}</Field>
      <div className="pair">
        <Field label="Official email" hint="Use an address on your institution’s own domain.">{(p) => <input {...p} name="official_email" type="email" required defaultValue={profile?.official_email} />}</Field>
        <Field label="Country">{(p) => <CountrySelect {...p} name="country" required empty="Choose a country" defaultValue={profile?.country ?? ''} />}</Field>
      </div>
      <Field label="Official website">{(p) => <input {...p} name="website_url" type="url" pattern="https?://.+" placeholder="https://" required defaultValue={profile?.website_url ?? ''} />}</Field>
      <div className="pair">
        <Field label="Registration number (optional)">{(p) => <input {...p} name="registration_number" maxLength={100} defaultValue={profile?.registration_number ?? ''} />}</Field>
        <Field label="Registration document link (optional)">{(p) => <input {...p} name="registration_document_url" type="url" pattern="https?://.+" placeholder="https://" defaultValue={profile?.registration_document_url ?? ''} />}</Field>
      </div>
      {state.error && <Notice tone="error">{state.error}</Notice>}
      <div className="actions"><button className="button" disabled={state.busy}>{profile ? 'Save changes' : 'Send for review'}</button>{state.saved && <span role="status">Saved</span>}</div>
    </form>
  )
}

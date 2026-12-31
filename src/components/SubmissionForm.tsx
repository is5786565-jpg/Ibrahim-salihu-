import { useRef, useState, type FormEvent } from 'react'
import { errorText, today } from '../lib/format'
import { useSession } from '../lib/session'
import { supabase } from '../lib/supabase'
import { KIND_LABEL, KINDS } from '../lib/types'
import { CountrySelect, Field, Notice } from './ui'

export function SubmissionForm({ provider, done }: { provider?: string; done: () => void }) {
  const { user } = useSession()
  const formRef = useRef<HTMLFormElement>(null)
  const [state, setState] = useState<{ busy?: boolean; error?: string; sent?: boolean }>({})
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const text = (key: string) => String(form.get(key) ?? '').trim() || null
    setState({ busy: true })
    const { error } = await supabase.from('opportunity_submissions').insert({
      partner_user_id: user!.id, kind: text('kind'), title: text('title'), provider_name: text('provider_name'), country: text('country'),
      remote_allowed: form.get('remote') === 'on', description: text('description'), eligibility: text('eligibility'),
      official_url: text('official_url'), source_url: text('source_url') ?? text('official_url'), deadline: text('deadline'),
    })
    if (error) return setState({ error: errorText(error) })
    formRef.current?.reset()
    setState({ sent: true })
    done()
  }
  return (
    <form className="form" ref={formRef} onSubmit={submit} onChange={() => state.sent && setState({})}>
      <div className="pair">
        <Field label="Type">{(p) => <select {...p} name="kind" required defaultValue=""><option value="" disabled>Choose a type</option>{KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select>}</Field>
        <Field label="Provider">{(p) => <input {...p} name="provider_name" required maxLength={200} defaultValue={provider} />}</Field>
      </div>
      <Field label="Title" hint="Copy it exactly from the official page.">{(p) => <input {...p} name="title" required maxLength={250} />}</Field>
      <Field label="Official page" hint="The provider’s own page for this opportunity.">{(p) => <input {...p} name="official_url" type="url" pattern="https?://.+" placeholder="https://" required />}</Field>
      <Field label="Second source (optional)" hint="Another official page that confirms the details.">{(p) => <input {...p} name="source_url" type="url" pattern="https?://.+" placeholder="https://" />}</Field>
      <div className="pair">
        <Field label="Country">{(p) => <CountrySelect {...p} name="country" empty="Not stated" />}</Field>
        <Field label="Deadline" hint="Leave empty if the official page gives none.">{(p) => <input {...p} name="deadline" type="date" min={today()} />}</Field>
      </div>
      <Field label="Description">{(p) => <textarea {...p} name="description" rows={5} maxLength={6000} />}</Field>
      <Field label="Who can apply">{(p) => <textarea {...p} name="eligibility" rows={4} maxLength={4000} />}</Field>
      <label className="check"><input type="checkbox" name="remote" />Remote allowed</label>
      {state.error && <Notice tone="error">{state.error}</Notice>}
      {state.sent && <Notice tone="good">Sent for review. It is not public until it is approved.</Notice>}
      <button className="button" disabled={state.busy}>Send for review</button>
    </form>
  )
}

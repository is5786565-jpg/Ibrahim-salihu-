import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { Field, Loading, Notice } from '../components/ui'
import { errorText, usePageTitle } from '../lib/format'
import { useSession } from '../lib/session'
import { supabase } from '../lib/supabase'

type Mode = 'in' | 'join' | 'forgot'

export function SignIn() {
  const [params, setParams] = useSearchParams()
  const { user, ready } = useSession()
  const mode: Mode = params.get('mode') === 'join' ? 'join' : params.get('mode') === 'forgot' ? 'forgot' : 'in'
  usePageTitle(mode === 'join' ? 'Create account' : mode === 'forgot' ? 'Reset password' : 'Sign in')
  const [state, setState] = useState<{ busy?: boolean; error?: string; info?: string }>({})
  const requested = params.get('next') ?? ''
  // Only paths on this site are followed after sign-in.
  const next = /^\/(?![/\\])/.test(requested) ? requested : '/account'
  if (ready && user) return <Navigate to={next} replace />

  const go = (to: Mode) => {
    setState({})
    setParams((p) => { const n = new URLSearchParams(p); if (to === 'in') n.delete('mode'); else n.set('mode', to); return n })
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const email = String(form.get('email')).trim()
    const password = String(form.get('password') ?? '')
    setState({ busy: true })
    try {
      if (mode === 'forgot') {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/reset-password` })
        if (error) throw error
        return setState({ info: 'If that address has an account, a reset link is on its way.' })
      }
      if (mode === 'join') {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: String(form.get('name')).trim() }, emailRedirectTo: `${location.origin}/account` } })
        if (error) throw error
        return setState(data.session ? {} : { info: 'Check your email and open the link to confirm your account.' })
      }
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) throw error
      setState({})
    } catch (err) {
      setState({ error: errorText(err) === 'Invalid login credentials' ? 'That email and password do not match an account.' : errorText(err) })
    }
  }
  return (
    <div className="wrap page auth">
      <h1>{mode === 'join' ? 'Create your account' : mode === 'forgot' ? 'Reset your password' : 'Sign in'}</h1>
      <form onSubmit={submit} key={mode}>
        {mode === 'join' && <Field label="Full name">{(p) => <input {...p} name="name" autoComplete="name" required maxLength={120} />}</Field>}
        <Field label="Email">{(p) => <input {...p} name="email" type="email" autoComplete="email" required />}</Field>
        {mode !== 'forgot' && (
          <Field label="Password" hint={mode === 'join' ? 'At least 8 characters.' : undefined}>
            {(p) => <input {...p} name="password" type="password" autoComplete={mode === 'join' ? 'new-password' : 'current-password'} minLength={mode === 'join' ? 8 : undefined} required />}
          </Field>
        )}
        {state.error && <Notice tone="error">{state.error}</Notice>}
        {state.info && <Notice tone="good">{state.info}</Notice>}
        <button className="button" disabled={state.busy}>{state.busy ? 'One moment…' : mode === 'join' ? 'Create account' : mode === 'forgot' ? 'Send reset link' : 'Sign in'}</button>
      </form>
      <p className="switch">
        {mode === 'in' && <><button className="text-button" onClick={() => go('join')}>Create an account</button><button className="text-button" onClick={() => go('forgot')}>Forgot password?</button></>}
        {mode !== 'in' && <button className="text-button" onClick={() => go('in')}>Back to sign in</button>}
      </p>
    </div>
  )
}

export function ResetPassword() {
  usePageTitle('Choose a new password')
  const { user, ready } = useSession()
  const navigate = useNavigate()
  const [error, setError] = useState('')
  if (!ready) return <div className="wrap page"><Loading rows={1} /></div>
  if (!user) return <div className="wrap page auth"><h1>This link has expired</h1><p>Reset links work once and for a short time.</p><Link className="button" to="/sign-in?mode=forgot">Request a new link</Link></div>
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const { error } = await supabase.auth.updateUser({ password: String(new FormData(e.currentTarget).get('password')) })
    if (error) setError(errorText(error))
    else navigate('/account', { replace: true })
  }
  return (
    <div className="wrap page auth">
      <h1>Choose a new password</h1>
      <form onSubmit={submit}>
        <Field label="New password" hint="At least 8 characters.">{(p) => <input {...p} name="password" type="password" autoComplete="new-password" minLength={8} required />}</Field>
        {error && <Notice tone="error">{error}</Notice>}
        <button className="button">Save password</button>
      </form>
    </div>
  )
}

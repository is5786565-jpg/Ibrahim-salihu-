import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { OpportunityRow } from '../components/OpportunityRow'
import { Empty, Field, Icon, Loading, Notice } from '../components/ui'
import { errorText, host, safeUrl, usePageTitle } from '../lib/format'
import { LANGUAGES, languageDirection, readStoredLanguage, type LanguageCode } from '../lib/language'
import { api, supabase } from '../lib/supabase'
import { useSession } from '../lib/session'
import type { Opportunity } from '../lib/types'

type Match = { item: Opportunity; reason: string }

export function Discover() {
  usePageTitle('AI discovery')
  const [mode, setMode] = useState<'match' | 'ask'>('match')
  const [language, setLanguage] = useState<LanguageCode>(readStoredLanguage)
  const { user } = useSession()
  function chooseLanguage(code: LanguageCode) {
    setLanguage(code)
    localStorage.setItem('gig_language', code)
  }
  return (
    <div className="wrap page narrow">
      <h1>AI discovery</h1>
      {!user && <Notice>Basic GIG AI is available without signing in. <Link to="/sign-in">Sign in</Link> only for saved history and account features.</Notice>}
      <label className="language-select" htmlFor="gig-language">Response language</label>
      <select id="gig-language" value={language} onChange={(e) => chooseLanguage(e.target.value as LanguageCode)}>
        {LANGUAGES.map((item) => <option key={item.code} value={item.code}>{item.label}</option>)}
      </select>
        <div className="segmented" role="group" aria-label="What GIG AI should do">
          <button aria-pressed={mode === 'match'} onClick={() => setMode('match')}>Match verified listings</button>
          <button aria-pressed={mode === 'ask'} onClick={() => setMode('ask')}>Research a question</button>
        </div>
        <div hidden={mode !== 'match'}><MatchPanel language={language} /></div>
        <div hidden={mode !== 'ask'}><AskPanel language={language} /></div>
    </div>
  )
}

function MatchPanel({ language }: { language: LanguageCode }) {
  const [goal, setGoal] = useState('')
  const [state, setState] = useState<{ busy?: boolean; error?: string; matches?: Match[]; searched?: number; remaining?: number }>({})
  async function submit(e: FormEvent) {
    e.preventDefault()
    setState({ busy: true })
    try {
      const res = await api<{ matches: { id: string; reason: string }[]; searched: number; remaining?: number }>('/api/match', { goal, language })
      const ids = res.matches.map((m) => m.id)
      const { data, error } = ids.length ? await supabase.from('opportunities').select('*').in('id', ids).eq('status', 'verified') : { data: [], error: null }
      if (error) throw error
      const byId = new Map((data as Opportunity[]).map((o) => [o.id, o]))
      setState({ searched: res.searched, remaining: res.remaining, matches: res.matches.flatMap((m) => { const item = byId.get(m.id); return item ? [{ item, reason: m.reason }] : [] }) })
    } catch (err) {
      setState({ error: errorText(err) })
    }
  }
  return (
    <>
      <form className="ask" onSubmit={submit}>
        <Field label="What are you looking for?" hint="Include your field, level and country. Your saved profile is used too.">
          {(p) => <textarea {...p} rows={3} required minLength={5} maxLength={1500} value={goal} onChange={(e) => setGoal(e.target.value)} />}
        </Field>
        <button className="button" disabled={state.busy}><Icon name="spark" />{state.busy ? 'Comparing listings…' : 'Find matches'}</button>
        <Link to="/account/profile">Edit my profile</Link>
      </form>
      {state.busy && <Loading rows={2} />}
      {state.error && <Notice tone="error">{state.error}</Notice>}
      {state.matches && (state.matches.length
        ? <section aria-label="Matches">
            <p className="count" role="status">{state.matches.length} of {state.searched} verified listings fit your goal{state.remaining !== undefined && `. ${state.remaining} AI requests left today.`}</p>
            {state.matches.map(({ item, reason }) => <OpportunityRow key={item.id} item={item}><p className="reason" lang={language} dir={languageDirection(language)}>{reason}</p></OpportunityRow>)}
          </section>
        : state.searched === 0
          ? <Empty title="No verified opportunities to match yet">This did not use one of your daily AI requests. Try again once listings are published.</Empty>
          : <Empty title="Nothing fits yet">None of the {state.searched} verified listings match this goal. Try describing it more broadly.</Empty>)}
    </>
  )
}

/** Shows links and bold text from an answer without ever inserting it as HTML. */
function Answer({ text, language }: { text: string; language: LanguageCode }) {
  const inline = (line: string) => line.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s)<>\]]+)/g).map((part, i) => {
    if (part.startsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>
    const link = part.match(/^\[([^\]]+)\]\((.+)\)$/)
    if (link) return <a key={i} href={link[2]} target="_blank" rel="noopener noreferrer nofollow">{link[1]}</a>
    if (/^https?:/.test(part)) return <a key={i} href={part} target="_blank" rel="noopener noreferrer nofollow">{host(part)}</a>
    return part
  })
  return (
    <div className="prose" lang={language} dir={languageDirection(language)}>
      {text.split('\n').filter((l) => l.trim()).map((line, i) => {
        const heading = line.match(/^#{1,6}\s+(.*)/)
        const bullet = line.match(/^\s*(?:[*-]|\d+\.)\s+(.*)/)
        return heading ? <h3 key={i}>{inline(heading[1])}</h3> : <p key={i} className={bullet ? 'bullet' : ''}>{inline(bullet ? bullet[1] : line)}</p>
      })}
    </div>
  )
}

function AskPanel({ language }: { language: LanguageCode }) {
  const [message, setMessage] = useState('')
  const [state, setState] = useState<{ busy?: boolean; error?: string; reply?: string; sources?: { title: string; url: string }[]; remaining?: number }>({})
  async function submit(e: FormEvent) {
    e.preventDefault()
    setState({ busy: true })
    try {
      setState(await api('/api/ask', { message, language }))
    } catch (err) {
      setState({ error: errorText(err) })
    }
  }
  return (
    <>
      <form className="ask" onSubmit={submit}>
        <Field label="Your question" hint="For example, how to prepare a statement of purpose for a master’s scholarship.">
          {(p) => <textarea {...p} rows={3} required maxLength={8000} value={message} onChange={(e) => setMessage(e.target.value)} />}
        </Field>
        <button className="button" disabled={state.busy}><Icon name="spark" />{state.busy ? 'Researching, up to a minute…' : 'Ask GIG AI'}</button>
      </form>
      {state.busy && <Loading rows={1} />}
      {state.error && <Notice tone="error">{state.error}</Notice>}
      {state.reply && (
        <section className="answer" aria-label="Answer">
          <Notice><b>Not verified by GIG WORLD.</b> This answer comes from a web search. Check every detail on the official website before you act.</Notice>
          <Answer text={state.reply} language={language} />
          {!!state.sources?.length && <><h2>Web sources used</h2><ul>{state.sources.map((s) => safeUrl(s.url) && <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer nofollow">{s.title}</a></li>)}</ul></>}
          {state.remaining !== undefined && <p className="count">{state.remaining} AI requests left today.</p>}
        </section>
      )}
    </>
  )
}

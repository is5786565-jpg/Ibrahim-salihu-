import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { CheckStrip, SaveButton } from '../components/OpportunityRow'
import { Empty, Failed, Icon, Loading, Notice } from '../components/ui'
import { deadlineText, errorText, formatDate, host, isStale, safeUrl, useAsync, usePageTitle } from '../lib/format'
import { useSession } from '../lib/session'
import { supabase } from '../lib/supabase'
import { KIND_LABEL, type Opportunity } from '../lib/types'

export function OpportunityPage() {
  const { id = '' } = useParams()
  const { user } = useSession()
  const [track, setTrack] = useState<{ done?: boolean; error?: string }>({})
  const result = useAsync(async () => {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null
    const { data, error } = await supabase.from('opportunities').select('*').eq('id', id).eq('status', 'verified').maybeSingle()
    if (error) throw error
    return data as Opportunity | null
  }, [id])
  const o = result.data
  usePageTitle(o?.title ?? 'Opportunity')

  if (result.loading) return <div className="wrap page"><Loading rows={2} /></div>
  if (result.error) return <div className="wrap page"><Failed retry={result.reload}>{result.error}</Failed></div>
  if (!o || !o.last_checked_at) return <div className="wrap page"><Empty title="This listing is not available" to="/opportunities" action="Browse open listings">It may have closed, or it is no longer verified.</Empty></div>

  const official = safeUrl(o.official_url)
  const source = safeUrl(o.source_url)
  async function startTracking() {
    const { error } = await supabase.from('application_tracking')
      .upsert({ user_id: user!.id, opportunity_id: o!.id }, { onConflict: 'user_id,opportunity_id', ignoreDuplicates: true })
    setTrack(error ? { error: errorText(error) } : { done: true })
  }
  return (
    <article className="wrap page detail">
      <Link className="back" to="/opportunities">All opportunities</Link>
      <p className="row-meta"><b>{KIND_LABEL[o.kind]}</b><span>{o.country || 'Country not stated'}</span>{o.remote_allowed && <span>Remote allowed</span>}</p>
      <h1>{o.title}</h1>
      <p className="provider">{o.provider_name}</p>
      <CheckStrip item={o} />
      {isStale(o.last_checked_at) && <Notice>This listing was last checked more than a month ago. Confirm the details on the official page before you apply.</Notice>}
      <div className="detail-grid">
        <div className="prose">
          <h2>About</h2><p>{o.description || 'The listing does not include a description. See the official page.'}</p>
          <h2>Who can apply</h2><p>{o.eligibility || 'Eligibility is not stated in this listing. Check the official page.'}</p>
          <h2>Age and education requirements</h2><p>Not recorded in this listing. Check the official page before applying.</p>
          <h2>Required documents</h2><p>Not recorded in this listing. Do not assume documents that are not listed by the provider.</p>
          <h2>Application steps</h2><p>Not recorded in this listing. Review the official page for the provider's current instructions.</p>
          <h2>Funding and benefits</h2>
          <p>Funding not confirmed. This listing does not provide verified coverage details for tuition, accommodation, food, a stipend, travel, visa support or other benefits.</p>
          {o.verification_notes && <><h2>Verification note</h2><p>{o.verification_notes}</p></>}
        </div>
        <aside className="apply">
          <p className="deadline-big">{deadlineText(o.deadline)}</p>
          {o.deadline && <p>{formatDate(o.deadline)}. Confirm the closing time on the official page.</p>}
          {official && <a className="button" href={official} target="_blank" rel="noopener noreferrer">Open official opportunity page<Icon name="out" size={17} /></a>}
          <SaveButton item={o} wide />
          {user && (track.done ? <Link className="button outline" to="/account/applications">View my applications</Link> : <button className="button outline" onClick={startTracking}>Track my application</button>)}
          {track.error && <Notice tone="error">{track.error}</Notice>}
          {source && source !== official && <p>Checked against <a href={source} target="_blank" rel="noopener noreferrer">{host(source)}</a></p>}
        </aside>
      </div>
    </article>
  )
}

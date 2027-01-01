import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { OpportunityRow } from '../components/OpportunityRow'
import { CountrySelect, Empty, Failed, Loading } from '../components/ui'
import { today, useAsync, usePageTitle } from '../lib/format'
import { supabase } from '../lib/supabase'
import { KIND_PLURAL, KINDS, type Opportunity } from '../lib/types'

const PAGE = 20

export function Browse() {
  usePageTitle('Opportunities')
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const kind = params.get('kind') ?? ''
  const country = params.get('country') ?? ''
  const remote = params.get('remote') === '1'
  const sort = params.get('sort') ?? 'recent'
  const filters = JSON.stringify([q, kind, country, remote, sort])
  const [paging, setPaging] = useState({ filters, pages: 1 })
  const pages = paging.filters === filters ? paging.pages : 1

  const set = (key: string, value: string) => setParams((prev) => {
    const next = new URLSearchParams(prev)
    if (value) next.set(key, value)
    else next.delete(key)
    return next
  }, { replace: true })

  const [text, setText] = useState(q)
  useEffect(() => {
    setText(q)
  }, [q])
  useEffect(() => {
    if (text.trim() === q) return
    const timer = setTimeout(() => set('q', text.trim()), 350)
    return () => clearTimeout(timer)
  }, [text])

  const result = useAsync(async () => {
    let request = supabase.from('opportunities').select('*', { count: 'exact' }).eq('status', 'verified')
      .not('last_checked_at', 'is', null).not('verified_at', 'is', null)
      .or(`deadline.is.null,deadline.gte.${today()}`)
    if (kind) request = request.eq('kind', kind)
    if (country) request = request.eq('country', country)
    if (remote) request = request.eq('remote_allowed', true)
    // Characters with meaning in a filter expression are dropped, so a search is only ever a search.
    for (const word of q.replace(/[^\p{L}\p{M}\p{N}\s'-]/gu, ' ').split(/\s+/).filter(Boolean).slice(0, 8)) {
      request = request.or(['title', 'provider_name', 'description', 'eligibility'].map((c) => `${c}.ilike.%${word}%`).join(','))
    }
    request = sort === 'deadline' ? request.order('deadline', { ascending: true, nullsFirst: false }) : request.order('verified_at', { ascending: false })
    const { data, error, count } = await request.order('id').range(0, pages * PAGE - 1)
    if (error) throw error
    return { items: data as Opportunity[], count: count ?? 0 }
  }, [filters, pages])

  const filtered = q || kind || country || remote
  return (
    <div className="wrap page">
      <h1>Verified opportunities</h1>
      <div className="filters" role="search">
        <input type="search" aria-label="Search" placeholder="Title, organisation, skills or keyword" value={text} onChange={(e) => setText(e.target.value)} />
        <select aria-label="Type" value={kind} onChange={(e) => set('kind', e.target.value)}>
          <option value="">All types</option>
          {KINDS.map((k) => <option key={k} value={k}>{KIND_PLURAL[k]}</option>)}
        </select>
        <CountrySelect aria-label="Country" empty="All countries" value={country} onChange={(e) => set('country', e.target.value)} />
        <select aria-label="Sort by" value={sort} onChange={(e) => set('sort', e.target.value === 'recent' ? '' : e.target.value)}>
          <option value="recent">Newest first</option>
          <option value="deadline">Closing soonest</option>
        </select>
        <label className="check"><input type="checkbox" checked={remote} onChange={(e) => set('remote', e.target.checked ? '1' : '')} />Remote allowed</label>
      </div>
      {result.error ? <Failed retry={result.reload}>{result.error}</Failed>
        : !result.data ? <Loading rows={4} />
          : result.data.items.length === 0 ? (filtered
            ? <Empty title="No verified listings match" to="/opportunities" action="Clear filters">Try a broader word, another country or a different type.</Empty>
            : <Empty title="No verified opportunities yet" to="/institutions/portal" action="Submit an opportunity">A listing appears here only after its official source has been checked by our team.</Empty>)
            : (
              <div aria-busy={result.loading} className={result.loading ? 'dim' : ''}>
                <p className="count" role="status">{result.data.count} open {result.data.count === 1 ? 'listing' : 'listings'}</p>
                {result.data.items.map((o) => <OpportunityRow key={o.id} item={o} />)}
                {result.data.items.length < result.data.count && <button className="button outline" disabled={result.loading} onClick={() => setPaging({ filters, pages: pages + 1 })}>Show more</button>}
              </div>
            )}
    </div>
  )
}

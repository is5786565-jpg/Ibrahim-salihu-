import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { OpportunityRow } from '../components/OpportunityRow'
import { CountrySelect, Empty, Failed, Icon, Loading } from '../components/ui'
import { useAsync, usePageTitle } from '../lib/format'
import { GLOBE_DOTS, GLOBE_LINES, NIGERIA } from '../lib/globe'
import { supabase } from '../lib/supabase'
import { KIND_PLURAL, KINDS, type Opportunity } from '../lib/types'

export function Home() {
  usePageTitle('GIG WORLD')
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [country, setCountry] = useState('')
  const latest = useAsync(async () => {
    const { data, error } = await supabase.from('opportunities').select('*').eq('status', 'verified')
      .not('last_checked_at', 'is', null).not('verified_at', 'is', null).order('verified_at', { ascending: false }).limit(5)
    if (error) throw error
    return data as Opportunity[]
  }, [])
  function search(e: FormEvent) {
    e.preventDefault()
    const params = new URLSearchParams()
    if (query.trim()) params.set('q', query.trim())
    if (country) params.set('country', country)
    navigate(`/opportunities?${params}`)
  }
  return (
    <>
      <section className="hero">
        <svg className="globe" viewBox="0 0 600 600" role="img" aria-label="Globe centred on Africa with Nigeria highlighted in gold">
          <circle cx="300" cy="300" r="290" className="sea" />
          <path d={GLOBE_LINES} className="lines" />
          <path d={GLOBE_DOTS} className="dots" />
          <path d={NIGERIA} className="nigeria" />
        </svg>
        <div className="wrap">
          <div className="hero-copy">
            <h1>Opportunities checked at the official source</h1>
            <p>Find jobs, scholarships, grants, training, internships and fellowships in any country, starting from Nigeria.</p>
            <form className="hero-search" role="search" onSubmit={search}>
              <input aria-label="Search opportunities" placeholder="Role, course or organisation" value={query} onChange={(e) => setQuery(e.target.value)} />
              <CountrySelect aria-label="Country" empty="All countries" value={country} onChange={(e) => setCountry(e.target.value)} />
              <button className="button gold"><Icon name="search" />Search</button>
            </form>
            <nav className="kinds" aria-label="Opportunity types">
              {KINDS.map((k) => <Link key={k} to={`/opportunities?kind=${k}`}>{KIND_PLURAL[k]}</Link>)}
            </nav>
          </div>
        </div>
      </section>

      <section className="wrap band split">
        <div>
          <h2>Latest verified opportunities</h2>
          {latest.loading ? <Loading /> : latest.error ? <Failed retry={latest.reload}>{latest.error}</Failed>
            : latest.data?.length ? (
              <>
                {latest.data.map((o) => <OpportunityRow key={o.id} item={o} />)}
                <Link className="more" to="/opportunities">See all opportunities</Link>
              </>
            ) : <Empty title="No verified opportunities yet" to="/institutions/portal" action="Submit an opportunity">A listing appears here only after its official source has been checked by our team.</Empty>}
        </div>
        <aside className="how">
          <h2>Before a listing goes live</h2>
          <ol>
            <li><h3>The institution is reviewed</h3><p>Organisations apply with their official details. Only approved ones can submit.</p></li>
            <li><h3>The source is checked</h3><p>AI gathers evidence from the web, then a person compares the listing with the official page.</p></li>
            <li><h3>The date is recorded</h3><p>You see when it was last checked. After a month without a new check, the date is highlighted.</p></li>
          </ol>
        </aside>
      </section>

      <section className="discover-band">
        <div className="wrap">
          <div><h2>Tell GIG AI what you are looking for</h2><p>It compares your goal and profile with verified listings, and explains each match using only what the listing says.</p></div>
          <Link className="button gold" to="/discover"><Icon name="spark" />Try AI discovery</Link>
        </div>
      </section>
    </>
  )
}

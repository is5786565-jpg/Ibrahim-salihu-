import { Link } from 'react-router'
import { Empty, Failed, Icon, Loading, Seal } from '../components/ui'
import { formatDate, host, safeUrl, useAsync, usePageTitle } from '../lib/format'
import { supabase } from '../lib/supabase'

interface PublicInstitution { id: string; organization_name: string; country: string | null; website_url: string | null; verified_at: string }

export function Institutions() {
  usePageTitle('Verified institutions')
  const result = useAsync(async () => {
    const { data, error } = await supabase.rpc('gig_verified_institutions')
    if (error) throw error
    return data as PublicInstitution[]
  }, [])
  return (
    <div className="wrap page">
      <div className="page-head">
        <div><h1>Verified institutions</h1><p>Universities, employers, funders and training providers whose official details our team has reviewed.</p></div>
        <Link className="button" to="/institutions/portal">Register your institution</Link>
      </div>
      {result.loading ? <Loading /> : result.error ? <Failed retry={result.reload}>{result.error}</Failed>
        : result.data?.length ? (
          <ul className="directory">
            {result.data.map((i) => (
              <li key={i.id}>
                <h2><Seal size={22} />{i.organization_name}</h2>
                <p>{i.country || 'Country not stated'}</p>
                <p>Verified {formatDate(i.verified_at)}</p>
                {safeUrl(i.website_url) && <a href={safeUrl(i.website_url)} target="_blank" rel="noopener noreferrer">{host(i.website_url!)}<Icon name="out" size={15} /></a>}
              </li>
            ))}
          </ul>
        ) : <Empty title="No verified institutions yet">Approved institutions are listed here with their official website and verification date.</Empty>}
    </div>
  )
}

import { lazy, Suspense, useEffect } from 'react'
import { Route, Routes, useLocation } from 'react-router'
import { Layout } from './components/Layout'
import { Empty, Loading } from './components/ui'
import { Account } from './pages/Account'
import { Browse } from './pages/Browse'
import { Discover } from './pages/Discover'
import { Home } from './pages/Home'
import { Institutions } from './pages/Institutions'
import { OpportunityPage } from './pages/OpportunityPage'
import { Plans } from './pages/Plans'
import { ResetPassword, SignIn } from './pages/SignIn'

const Admin = lazy(() => import('./pages/Admin'))
const InstitutionPortal = lazy(() => import('./pages/InstitutionPortal'))

export function App() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return (
    <Layout>
      <Suspense fallback={<div className="wrap page"><Loading /></div>}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/opportunities" element={<Browse />} />
          <Route path="/opportunities/:id" element={<OpportunityPage />} />
          <Route path="/discover" element={<Discover />} />
          <Route path="/institutions" element={<Institutions />} />
          <Route path="/institutions/portal" element={<InstitutionPortal />} />
          <Route path="/plans" element={<Plans />} />
          <Route path="/sign-in" element={<SignIn />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/account/:tab?" element={<Account />} />
          <Route path="/admin/:tab?" element={<Admin />} />
          <Route path="*" element={<div className="wrap page"><Empty title="Page not found" to="/opportunities" action="Browse opportunities">This address does not match a page on GIG WORLD.</Empty></div>} />
        </Routes>
      </Suspense>
    </Layout>
  )
}

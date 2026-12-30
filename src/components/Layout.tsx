import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router'
import { useSession } from '../lib/session'
import { useLanguage, LANGUAGES, type Language } from '../lib/i18n'
import { Icon } from './ui'

export const Logo = () => (
  <Link to="/" className="logo" aria-label="GIG WORLD home">
    <img src="/icon.svg" alt="" width="34" height="34" />
    <span>GIG WORLD</span>
  </Link>
)

export function Layout({ children }: { children: ReactNode }) {
  const { user, isAdmin, ready } = useSession()
  const { language, setLanguage, translate } = useLanguage()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  useEffect(() => { setOpen(false) }, [pathname])

  const links = (
    <>
      <NavLink to="/opportunities">Opportunities</NavLink>
      <NavLink to="/discover">AI discovery</NavLink>
      <NavLink to="/institutions">Institutions</NavLink>
      <NavLink to="/plans">Plans</NavLink>
      {isAdmin && <NavLink to="/admin">Admin</NavLink>}
    </>
  )
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header className="top">
        <div className="wrap">
          <Logo />
          <nav className="top-links" aria-label={translate('Main')}>{links}</nav>
          <div className="top-actions">
            {ready && (user
              ? <Link className="button small ghost-light" to="/account">My account</Link>
              : <><Link className="signin" to="/sign-in">Sign in</Link><Link className="button small gold create-account" to="/sign-in?mode=join">Create account</Link></>)}
            <label className="language-control">
              <span className="sr-only">{translate('Language')}</span>
              <select aria-label={translate('Language')} value={language} onChange={(event) => setLanguage(event.target.value as Language)}>
                {LANGUAGES.map((code) => <option key={code} value={code}>{code === 'en' ? 'English' : code === 'ha' ? 'Hausa' : code === 'ar' ? 'العربية' : 'Français'}</option>)}
              </select>
            </label>
            <button className="menu-button" aria-expanded={open} aria-controls="menu" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}>
              <Icon name={open ? 'close' : 'menu'} size={24} />
            </button>
          </div>
        </div>
        {open && <nav id="menu" className="menu" aria-label={translate('Menu')}>{links}{!user && <><NavLink to="/sign-in">Sign in</NavLink><NavLink to="/sign-in?mode=join">Create account</NavLink></>}</nav>}
      </header>
      <main id="main" tabIndex={-1}>{children}</main>
      <footer>
        <div className="wrap">
          <div><Logo /><p>Opportunities worldwide, starting from Nigeria.</p></div>
          <nav aria-label={translate('Footer')}>
            <Link to="/opportunities">Opportunities</Link>
            <Link to="/institutions">Verified institutions</Link>
            <Link to="/institutions/portal">List an opportunity</Link>
            <Link to="/plans">Plans</Link>
          </nav>
          <p className="safety">Always apply on the provider’s official website. GIG WORLD never asks for money to apply for an opportunity.</p>
        </div>
      </footer>
      <nav className="bottom" aria-label={translate('Quick links')}>
        <NavLink to="/" end><Icon name="home" />Home</NavLink>
        <NavLink to="/opportunities"><Icon name="search" />Browse</NavLink>
        <NavLink to="/discover"><Icon name="spark" />Discover</NavLink>
        <NavLink to="/account" end><Icon name="bookmark" />Saved</NavLink>
        <NavLink to="/account/profile"><Icon name="person" />Profile</NavLink>
      </nav>
    </>
  )
}

import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Failed, Loading, Notice } from '../components/ui'
import { convertPrice, CURRENCIES, type Currency } from '../lib/config'
import { errorText, formatDate, money, useAsync, usePageTitle } from '../lib/format'
import { useSession } from '../lib/session'
import { api, supabase } from '../lib/supabase'
import type { Billing, MyPlan, Plan } from '../lib/types'

/** Named in the plan records but not part of this version, so the page says so rather than selling them. */
const NOT_BUILT = new Set(['CV and SOP assistant', 'Team management'])

function startingCurrency(): Currency {
  const stored = localStorage.getItem('gig-currency') as Currency
  if (CURRENCIES.includes(stored)) return stored
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  return zone === 'Africa/Lagos' ? 'NGN' : zone === 'Europe/London' ? 'GBP' : zone?.startsWith('Europe/') ? 'EUR' : 'USD'
}

export function Plans() {
  usePageTitle('Plans')
  const { user } = useSession()
  const navigate = useNavigate()
  const [currency, setCurrency] = useState(startingCurrency)
  const [yearly, setYearly] = useState(false)
  const [pay, setPay] = useState<{ busy?: string; error?: string }>({})
  const plans = useAsync(async () => {
    const { data, error } = await supabase.from('subscription_plans').select('*').eq('is_active', true).order('price_usd')
    if (error) throw error
    return data as Plan[]
  }, [user?.id])
  const billing = useAsync(async () => {
    const res = await fetch('/api/billing')
    if (!res.ok) throw new Error('Exchange rates are unavailable.')
    return (await res.json()) as Billing
  }, [])
  const mine = useAsync(async () => (user ? ((await supabase.rpc('gig_get_my_subscription')).data as MyPlan) : null), [user?.id])

  const rate = currency === 'USD' ? 1 : billing.data?.rates?.perUsd[currency]
  const shown = plans.data?.filter((p) => p.billing_interval === 'free' || p.billing_interval === (yearly ? 'yearly' : 'monthly'))

  async function choose(plan: Plan) {
    if (!user) return navigate('/sign-in?mode=join&next=/plans')
    setPay({ busy: plan.id })
    try {
      const { link } = await api<{ link: string }>('/api/checkout', { planId: plan.id, currency })
      window.location.assign(link)
    } catch (e) {
      setPay({ error: errorText(e) })
    }
  }
  return (
    <div className="wrap page">
      <h1>Plans</h1>
      <p className="lede">Browsing, saving and tracking opportunities is free. Paid plans raise your daily AI limit.</p>
      <div className="plan-controls">
        <div className="segmented" role="group" aria-label="Billing period">
          <button aria-pressed={!yearly} onClick={() => setYearly(false)}>Monthly</button>
          <button aria-pressed={yearly} onClick={() => setYearly(true)}>Yearly</button>
        </div>
        <label>Currency <select value={currency} onChange={(e) => { setCurrency(e.target.value as Currency); localStorage.setItem('gig-currency', e.target.value) }}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label>
      </div>
      {pay.error && <Notice tone="error">{pay.error}</Notice>}
      {billing.data && !billing.data.paymentsReady && <Notice>Paid plans are not open yet. You can use everything in Basic today.</Notice>}
      {plans.loading ? <Loading /> : plans.error ? <Failed retry={plans.reload}>{plans.error}</Failed> : (
        <div className="plans">
          {shown?.map((p) => {
            const paid = Number(p.price_usd) > 0
            const current = mine.data?.plan === p.plan_code
            return (
              <section key={p.id} className={p.plan_code === 'professional' ? 'featured' : ''}>
                <h2>{p.name.replace(/ (Monthly|Yearly)$/, '')}</h2>
                <p className="price">
                  {!paid ? 'Free' : rate ? money(convertPrice(Number(p.price_usd), currency, rate), currency) : billing.loading ? '…' : money(Number(p.price_usd), 'USD')}
                  {paid && <span>for {yearly ? 'one year' : 'one month'}</span>}
                </p>
                <p className="limit">{p.daily_ai_limit} AI requests a day</p>
                <ul>{p.features.filter((f) => !/AI requests daily/i.test(f)).map((f) => <li key={f} className={NOT_BUILT.has(f) ? 'later' : ''}>{f}{NOT_BUILT.has(f) && ' (not available yet)'}</li>)}</ul>
                {paid ? (
                  <button className="button" disabled={!billing.data?.paymentsReady || !!pay.busy || !rate} onClick={() => choose(p)}>
                    {pay.busy === p.id ? 'Opening Flutterwave…' : current ? 'Add more time' : `Choose ${p.name.split(' ')[0]}`}
                  </button>
                ) : user ? <p className="current">{current ? 'Your current plan' : 'Included for everyone'}</p> : <Link className="button outline" to="/sign-in?mode=join">Create free account</Link>}
              </section>
            )
          })}
        </div>
      )}
      <div className="fine">
        <p>Each payment covers one period and does not renew on its own. Changing to a different plan starts it straight away, and unused time on the old plan is not carried over.</p>
        {currency !== 'USD' && (rate && billing.data?.rates
          ? <p>Prices are set in USD and converted at the {formatDate(billing.data.rates.updatedAt)} rate. The final amount is fixed at checkout. <a href="https://www.exchangerate-api.com" target="_blank" rel="noopener noreferrer">Rates by Exchange Rate API</a></p>
          : !billing.loading && <p>Exchange rates are unavailable right now, so prices are shown in USD. Choose USD to pay.</p>)}
      </div>
    </div>
  )
}

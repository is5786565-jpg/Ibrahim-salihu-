import type { Config } from '@netlify/functions'
import { convertPrice, CURRENCIES, type Currency } from '../../src/lib/config.ts'
import { createPaymentLink, fail, getRates, paymentsDb, paymentsReady, readJson, signedIn } from '../lib/server.ts'

export default async (req: Request) => {
  const me = await signedIn(req)
  if (!me) return fail(401, 'Sign in to choose a plan.')
  if (!me.user.email) return fail(400, 'Add an email address to your account before paying.')
  const admin = paymentsDb()
  if (!paymentsReady() || !admin) return fail(503, 'Paid plans are not open yet.')

  const { planId, currency } = await readJson(req)
  if (typeof planId !== 'string' || !CURRENCIES.includes(currency as Currency)) return fail(400, 'Choose a plan and a currency.')
  const { data: plan } = await me.db.from('subscription_plans').select('*').eq('id', planId).eq('is_active', true).maybeSingle()
  if (!plan || !(Number(plan.price_usd) > 0)) return fail(404, 'That plan is not available.')

  let rate = 1
  if (currency !== 'USD') {
    try {
      rate = (await getRates()).perUsd[currency as Currency]
    } catch {
      return fail(503, 'Exchange rates are unavailable right now. Pay in USD or try again shortly.')
    }
  }
  const amount = convertPrice(Number(plan.price_usd), currency as Currency, rate)
  const reference = `gig-${crypto.randomUUID()}`

  const { data: sub, error: subError } = await admin.from('user_subscriptions')
    .insert({ user_id: me.user.id, plan_id: plan.id }).select('id').single()
  if (subError) {
    console.error('checkout subscription', subError.message)
    return fail(500, 'We could not start the payment. You have not been charged.')
  }
  const { error: txError } = await admin.from('payment_transactions').insert({
    user_id: me.user.id, subscription_id: sub.id, provider: 'flutterwave', provider_reference: reference, amount, currency,
  })

  try {
    if (txError) throw new Error(txError.message)
    const link = await createPaymentLink({
      tx_ref: reference,
      amount,
      currency,
      redirect_url: `${new URL(req.url).origin}/account/plan`,
      customer: { email: me.user.email, name: me.user.user_metadata?.full_name || me.user.email },
      customizations: { title: 'GIG WORLD', description: plan.name },
    })
    return Response.json({ link })
  } catch (error) {
    console.error('checkout', error)
    await admin.from('payment_transactions').update({ status: 'failed' }).eq('provider_reference', reference)
    await admin.from('user_subscriptions').update({ status: 'cancelled' }).eq('id', sub.id)
    return fail(502, 'Flutterwave could not start the payment. You have not been charged.')
  }
}

export const config: Config = { path: '/api/checkout', method: 'POST' }

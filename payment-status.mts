import type { Config } from '@netlify/functions'
import { fail, readJson, settlePayment, signedIn } from '../lib/server.ts'

export default async (req: Request) => {
  const me = await signedIn(req)
  if (!me) return fail(401, 'Sign in to see your payment.')
  const { reference } = await readJson(req)
  if (typeof reference !== 'string') return fail(400, 'Payment reference missing.')
  const { data: tx } = await me.db.from('payment_transactions').select('status')
    .eq('provider_reference', reference).eq('user_id', me.user.id).maybeSingle()
  if (!tx) return fail(404, 'We could not find that payment.')
  if (tx.status !== 'pending') return Response.json({ status: tx.status })
  try {
    return Response.json({ status: await settlePayment(reference) })
  } catch (error) {
    console.error('payment-status', error)
    return fail(502, 'We could not confirm the payment yet. Refresh in a minute.')
  }
}

export const config: Config = { path: '/api/payment-status', method: 'POST' }

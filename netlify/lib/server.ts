import { createClient } from '@supabase/supabase-js'
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, type Currency } from '../../src/lib/config.ts'

const noSession = { persistSession: false, autoRefreshToken: false }

export const fail = (status: number, error: string) => Response.json({ error }, { status })

/** Identifies the caller and returns a client that acts with only that person's permissions. */
export async function signedIn(req: Request) {
  const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1]
  if (!token) return null
  const db = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: noSession,
    global: { headers: { Authorization: `Bearer ${token}` } },
  })
  const { data, error } = await db.auth.getUser(token)
  if (error || !data.user) return null
  return { db, user: data.user, token }
}

export function publicDb() {
  return createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: noSession })
}

/** Full-access client. Used only to record payments. */
export function paymentsDb() {
  const key = process.env.SUPABASE_SECRET_KEY
  return key ? createClient(SUPABASE_URL, key, { auth: noSession }) : null
}

export const paymentsReady = () =>
  Boolean(process.env.SUPABASE_SECRET_KEY && process.env.FLW_SECRET_KEY && process.env.FLW_SECRET_HASH)

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json()
    return body && typeof body === 'object' && !Array.isArray(body) ? body : {}
  } catch {
    return {}
  }
}

export interface Rates {
  updatedAt: string
  perUsd: Record<Currency, number>
}

export async function getRates(): Promise<Rates> {
  const res = await fetch('https://open.er-api.com/v6/latest/USD', { signal: AbortSignal.timeout(8000) })
  const data = await res.json()
  const perUsd = { USD: 1, NGN: Number(data?.rates?.NGN), EUR: Number(data?.rates?.EUR), GBP: Number(data?.rates?.GBP) }
  if (data?.result !== 'success' || Object.values(perUsd).some((n) => !(n > 0))) {
    throw new Error('Exchange rates unavailable')
  }
  return { updatedAt: new Date(data.time_last_update_unix * 1000).toISOString(), perUsd }
}

const FLW = 'https://api.flutterwave.com/v3'

async function flutterwave(path: string, init: RequestInit = {}) {
  const res = await fetch(FLW + path, {
    ...init,
    headers: { Authorization: `Bearer ${process.env.FLW_SECRET_KEY}`, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(20000),
  })
  const data = await res.json().catch(() => ({}))
  return { ok: res.ok && data?.status === 'success', data: data?.data, message: String(data?.message ?? res.status) }
}

export async function createPaymentLink(body: Record<string, unknown>) {
  const res = await flutterwave('/payments', { method: 'POST', body: JSON.stringify(body) })
  if (!res.ok || !res.data?.link) throw new Error(`Flutterwave: ${res.message}`)
  return String(res.data.link)
}

/** Asks Flutterwave directly what happened, so neither a redirect nor a webhook body is ever trusted. */
export async function settlePayment(reference: string): Promise<'successful' | 'failed' | 'pending'> {
  const db = paymentsDb()
  if (!db) throw new Error('Payments are not set up')
  const res = await flutterwave(`/transactions/verify_by_reference?tx_ref=${encodeURIComponent(reference)}`)
  if (!res.ok || res.data?.tx_ref !== reference) return 'pending'
  if (res.data.status === 'failed') {
    await db.from('payment_transactions').update({ status: 'failed' })
      .eq('provider_reference', reference).eq('status', 'pending')
    return 'failed'
  }
  if (res.data.status !== 'successful') return 'pending'
  const { error } = await db.rpc('gig_activate_payment', {
    p_reference: reference,
    p_amount: res.data.amount,
    p_currency: res.data.currency,
    p_event_id: String(res.data.id),
  })
  if (error) throw new Error(error.message)
  return 'successful'
}

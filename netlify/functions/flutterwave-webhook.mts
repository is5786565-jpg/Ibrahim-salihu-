import { createHash, timingSafeEqual } from 'node:crypto'
import type { Config } from '@netlify/functions'
import { readJson, settlePayment } from '../lib/server.ts'

const digest = (value: string) => createHash('sha256').update(value).digest()

export default async (req: Request) => {
  const expected = process.env.FLW_SECRET_HASH
  const received = req.headers.get('verif-hash')
  if (!expected || !received || !timingSafeEqual(digest(expected), digest(received))) return new Response(null, { status: 401 })

  const body = await readJson(req)
  const data = (body.data ?? {}) as Record<string, unknown>
  const reference = data.tx_ref
  if (body.event !== 'charge.completed' || typeof reference !== 'string' || !reference.startsWith('gig-')) {
    return new Response(null, { status: 200 })
  }
  try {
    await settlePayment(reference)
    return new Response(null, { status: 200 })
  } catch (error) {
    console.error('webhook', error)
    return new Response(null, { status: 500 })
  }
}

export const config: Config = { path: '/api/flutterwave-webhook', method: 'POST' }

import type { Config } from '@netlify/functions'
import { getRates, paymentsReady } from '../lib/server.ts'

export default async () => {
  try {
    const rates = await getRates()
    return Response.json({ rates, paymentsReady: paymentsReady() }, {
      headers: { 'Cache-Control': 'public, max-age=300', 'Netlify-CDN-Cache-Control': 'public, max-age=3600' },
    })
  } catch (error) {
    console.error('rates', error)
    return Response.json({ rates: null, paymentsReady: paymentsReady() }, { headers: { 'Cache-Control': 'no-store' } })
  }
}

export const config: Config = { path: '/api/billing', method: 'GET' }

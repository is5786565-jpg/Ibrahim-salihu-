import assert from 'node:assert/strict'
import test from 'node:test'

import { takeGuestQuota, resetGuestQuotaForTests } from '../netlify/lib/guest-rate-limit.ts'
import { languageInstruction, readLanguage } from '../netlify/lib/language.ts'
import { takeQuota } from '../netlify/lib/quota.ts'

function guestRequest(ip = '203.0.113.10') {
  return new Request('https://gig.world/api/ask', {
    method: 'POST',
    headers: { 'x-nf-client-connection-ip': ip, 'content-type': 'application/json' },
  })
}

test('guest access receives a server-side daily quota', () => {
  resetGuestQuotaForTests()
  for (let i = 0; i < 10; i++) {
    const now = new Date(Date.UTC(2026, 11, 31, 18, i, 0))
    const result = takeGuestQuota(guestRequest(), now)
    assert.equal(result.allowed, true)
  }
  const limited = takeGuestQuota(guestRequest(), new Date('2026-12-31T18:10:00.000Z'))
  assert.equal(limited.allowed, false)
  assert.equal(limited.remaining, 0)
})

test('guest burst abuse protection is separate from the daily limit', () => {
  resetGuestQuotaForTests()
  const now = new Date('2026-12-31T18:00:00.000Z')
  assert.equal(takeGuestQuota(guestRequest('203.0.113.20'), now).allowed, true)
  assert.equal(takeGuestQuota(guestRequest('203.0.113.20'), now).allowed, true)
  assert.equal(takeGuestQuota(guestRequest('203.0.113.20'), now).allowed, true)
  assert.equal(takeGuestQuota(guestRequest('203.0.113.20'), now).allowed, false)
})

test('authenticated quota continues to use the existing Supabase RPC', async () => {
  const allowed = await takeQuota({
    rpc: async () => ({ data: { allowed: true, remaining: 4, daily_limit: 10 }, error: null }),
  })
  assert.deepEqual(allowed, { ok: true, remaining: 4 })

  const denied = await takeQuota({
    rpc: async () => ({ data: { allowed: false, remaining: 0, daily_limit: 10 }, error: null }),
  })
  assert.equal(denied.ok, false)
  if (!denied.ok) {
    assert.equal(denied.status, 429)
  }
})

test('quota errors preserve a server-side 503 response', async () => {
  const result = await takeQuota({
    rpc: async () => ({ data: null, error: new Error('quota unavailable') }),
  })
  assert.equal(result.ok, false)
  if (!result.ok) assert.equal(result.status, 503)
})

test('all supported languages are accepted and unknown values fall back to English', () => {
  assert.deepEqual(['en', 'ha', 'ar', 'fr'].map(readLanguage), ['en', 'ha', 'ar', 'fr'])
  assert.equal(readLanguage('de'), 'en')
  assert.match(languageInstruction('ha'), /Hausa/)
  assert.match(languageInstruction('ar'), /Arabic/)
  assert.match(languageInstruction('fr'), /French/)
  assert.match(languageInstruction('en'), /English/)
})

import assert from 'node:assert/strict'
import test from 'node:test'

import { createAskHandler } from '../netlify/functions/ask.mts'
import { createMatchHandler } from '../netlify/functions/match.mts'
import { SUPABASE_PUBLISHABLE_KEY } from '../src/lib/config.ts'
import { takeGuestQuota, resetGuestQuotaForTests } from '../netlify/lib/guest-rate-limit.ts'
import { languageInstruction, readLanguage } from '../netlify/lib/language.ts'
import { languageDirection, languageFromPreferences, readStoredLanguage } from '../src/lib/language.ts'
import { takeQuota } from '../netlify/lib/quota.ts'

function guestRequest(ip = '203.0.113.10') {
  return new Request('https://gig.world/api/ask', {
    method: 'POST',
    headers: { 'x-nf-client-connection-ip': ip, 'content-type': 'application/json' },
  })
}

function post(path: string, body: unknown, token?: string) {
  return new Request(`https://gig.world${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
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
  assert.deepEqual(['en', 'ha', 'ar', 'fr'].map(languageDirection), ['ltr', 'ltr', 'rtl', 'ltr'])
})

test('browser language detection recognizes supported locale tags in preference order', () => {
  assert.equal(languageFromPreferences(['de-DE', 'ha-NG', 'fr-FR']), 'ha')
  assert.equal(languageFromPreferences(['ar_EG']), 'ar')
  assert.equal(languageFromPreferences(['de-DE', 'es-ES']), null)
})

test('stored language takes precedence and browser language is the fallback', () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  let stored: string | null = 'fr'
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: { getItem: () => stored },
      navigator: { languages: ['ha-NG', 'en-US'], language: 'ha-NG' },
    },
  })
  try {
    assert.equal(readStoredLanguage(), 'fr')
    stored = null
    assert.equal(readStoredLanguage(), 'ha')
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})

test('guest /api/ask forwards the publishable key and selected language', async () => {
  let sentHeaders: Headers | undefined
  let sentBody: Record<string, unknown> | undefined
  const handler = createAskHandler({
    authenticate: async () => null,
    takeGuestQuota: () => ({ allowed: true, remaining: 9, retryAfter: 0 }),
    fetch: async (_input, init) => {
      sentHeaders = new Headers(init?.headers)
      sentBody = JSON.parse(String(init?.body))
      return Response.json({ success: true, reply: 'A Hausa answer', sourceLinks: [] })
    },
  })
  const response = await handler(post('/api/ask', { message: 'Find a scholarship', language: 'ha' }))
  const result = await response.json()
  assert.equal(response.status, 200)
  assert.equal(result.reply, 'A Hausa answer')
  assert.equal(result.remaining, 9)
  assert.equal(sentHeaders?.get('apikey'), SUPABASE_PUBLISHABLE_KEY)
  assert.equal(sentHeaders?.get('authorization'), `Bearer ${SUPABASE_PUBLISHABLE_KEY}`)
  assert.equal(sentBody?.language, 'ha')
  assert.match(String(sentBody?.message), /Hausa \(ha\)/)
})

test('authenticated /api/ask forwards the user token and upstream account quota', async () => {
  let sentAuthorization: string | null = null
  const handler = createAskHandler({
    authenticate: async () => ({ token: 'user-access-token' }),
    takeGuestQuota: () => assert.fail('authenticated requests must not use the guest quota'),
    fetch: async (_input, init) => {
      sentAuthorization = new Headers(init?.headers).get('authorization')
      return Response.json({ success: true, reply: 'Answer', remaining: 4 })
    },
  })
  const response = await handler(post('/api/ask', { message: 'Question', language: 'fr' }, 'user-access-token'))
  const result = await response.json()
  assert.equal(response.status, 200)
  assert.equal(sentAuthorization, 'Bearer user-access-token')
  assert.equal(result.remaining, 4)
})

test('guest /api/ask quota limits stop requests before contacting Supabase', async () => {
  let called = false
  const handler = createAskHandler({
    authenticate: async () => null,
    takeGuestQuota: () => ({ allowed: false, remaining: 0, retryAfter: 60 }),
    fetch: async () => {
      called = true
      return Response.json({})
    },
  })
  const response = await handler(post('/api/ask', { message: 'Question' }))
  assert.equal(response.status, 429)
  assert.equal(response.headers.get('retry-after'), '60')
  assert.equal(called, false)
})

test('authenticated /api/ask preserves upstream quota limits and reports upstream failure', async (t) => {
  t.mock.method(console, 'error', () => {})
  const dependencies = {
    authenticate: async () => ({ token: 'user-access-token' }),
    takeGuestQuota: () => assert.fail('authenticated requests must not use the guest quota'),
    fetch: async () => Response.json({ error: 'Daily limit reached' }, { status: 429 }),
  }
  const limited = await createAskHandler(dependencies)(post('/api/ask', { message: 'Question' }))
  assert.equal(limited.status, 429)

  const failed = await createAskHandler({
    ...dependencies,
    fetch: async () => Response.json({ error: 'upstream unavailable' }, { status: 503 }),
  })(post('/api/ask', { message: 'Question' }))
  assert.equal(failed.status, 502)
})

test('/api/match does not consume either quota when there are no verified opportunities', async () => {
  let userQuotaCalls = 0
  let guestQuotaCalls = 0
  let matchCalls = 0
  const userHandler = createMatchHandler({
    authenticate: async () => ({
      loadListings: async () => ({ data: [], error: null }),
      loadProfile: async () => null,
      useQuota: async () => {
        userQuotaCalls++
        return { ok: true, remaining: 4 }
      },
    }),
    loadGuestListings: async () => ({ data: [], error: null }),
    takeGuestQuota: () => {
      guestQuotaCalls++
      return { allowed: true, remaining: 9, retryAfter: 0 }
    },
    runMatches: async () => {
      matchCalls++
      return []
    },
  })
  const guestHandler = createMatchHandler({
    authenticate: async () => null,
    loadGuestListings: async () => ({ data: [], error: null }),
    takeGuestQuota: () => {
      guestQuotaCalls++
      return { allowed: true, remaining: 9, retryAfter: 0 }
    },
    runMatches: async () => {
      matchCalls++
      return []
    },
  })
  for (const handler of [userHandler, guestHandler]) {
    const response = await handler(post('/api/match', { goal: 'Find a scholarship' }))
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { matches: [], searched: 0 })
  }
  assert.equal(userQuotaCalls, 0)
  assert.equal(guestQuotaCalls, 0)
  assert.equal(matchCalls, 0)
})

test('/api/match applies quota and forwards language when verified listings exist', async () => {
  let usedQuota = false
  let receivedLanguage = ''
  const handler = createMatchHandler({
    authenticate: async () => ({
      loadListings: async () => ({
        data: [{
          id: 'listing-1', kind: 'scholarship', title: 'Scholarship', provider_name: 'Provider',
          country: 'Nigeria', remote_allowed: true, description: null, eligibility: null, deadline: null,
        }],
        error: null,
      }),
      loadProfile: async () => null,
      useQuota: async () => {
        usedQuota = true
        return { ok: true, remaining: 3 }
      },
    }),
    loadGuestListings: async () => ({ data: [], error: null }),
    takeGuestQuota: () => assert.fail('authenticated requests must not use the guest quota'),
    runMatches: async (_goal, language) => {
      receivedLanguage = language
      return [{ id: 'listing-1', reason: 'It fits.' }]
    },
  })
  const response = await handler(post('/api/match', { goal: 'Find a scholarship', language: 'ar' }, 'user-access-token'))
  const result = await response.json()
  assert.equal(response.status, 200)
  assert.equal(usedQuota, true)
  assert.equal(receivedLanguage, 'ar')
  assert.equal(result.remaining, 3)
  assert.equal(result.matches[0].id, 'listing-1')
})

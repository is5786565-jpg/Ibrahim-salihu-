import type { Config } from '@netlify/functions'
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../../src/lib/config.ts'
import { takeGuestQuota } from '../lib/guest-rate-limit.ts'
import { languageInstruction, readLanguage } from '../lib/language.ts'
import { fail, readJson, signedIn } from '../lib/server.ts'

type AskIdentity = { token: string }
type AskDependencies = {
  authenticate: (req: Request) => Promise<AskIdentity | null>
  takeGuestQuota: typeof takeGuestQuota
  fetch: typeof fetch
}

// Passes the question to the existing GIG AI function in Supabase. Guests are limited here
// by server-side identity checks; signed-in users keep the existing account quota.
export function createAskHandler(dependencies: AskDependencies) {
  return async (req: Request) => {
    const me = await dependencies.authenticate(req)
    const body = await readJson(req)
    const { message } = body
    if (typeof message !== 'string' || !message.trim()) return fail(400, 'Type a question for GIG AI.')
    if (message.length > 8000) return fail(413, 'Your question is too long. Shorten it and try again.')
    const language = readLanguage(body.language)

    let guestRemaining: number | undefined
    if (!me) {
      const guest = dependencies.takeGuestQuota(req)
      guestRemaining = guest.remaining
      if (!guest.allowed) {
        return Response.json(
          { error: 'You have reached today’s free GIG AI limit. Sign in to keep using account features, or try again tomorrow.' },
          { status: 429, headers: { 'Retry-After': String(guest.retryAfter), 'Cache-Control': 'no-store' } },
        )
      }
    }

    try {
      const res = await dependencies.fetch(`${SUPABASE_URL}/functions/v1/clever-responder`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${me?.token ?? SUPABASE_PUBLISHABLE_KEY}`, apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: `${languageInstruction(language)}\n\n${message}`, language }),
        signal: AbortSignal.timeout(56000),
      })
      const data = await res.json().catch(() => null)
      if (res.status === 429) {
        return fail(429, typeof data?.error === 'string' ? data.error : 'You have reached your daily GIG AI limit.')
      }
      if (!res.ok || !data?.success || typeof data.reply !== 'string') {
        console.error('gig ai', res.status, data?.error ?? data?.message)
        return fail(502, 'GIG AI could not answer just now. Try again later.')
      }
      return Response.json({ reply: data.reply, sources: data.sourceLinks ?? [], remaining: me ? data.remaining : guestRemaining })
    } catch (err) {
      console.error('gig ai', err)
      return fail(504, 'GIG AI took too long. Try a shorter question.')
    }
  }
}

const handler = createAskHandler({
  authenticate: async (req) => {
    const me = await signedIn(req)
    return me ? { token: me.token } : null
  },
  takeGuestQuota,
  fetch,
})

export default handler

export const config: Config = { path: '/api/ask', method: 'POST' }

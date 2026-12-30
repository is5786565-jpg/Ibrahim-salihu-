import type { Config } from '@netlify/functions'
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../../src/lib/config.ts'
import { fail, readJson, signedIn } from '../lib/server.ts'

const responseLanguages = { en: 'English', ha: 'Hausa', ar: 'Arabic', fr: 'French' } as const

// Passes the question to the existing GIG AI function in Supabase, which applies the plan's daily limit.
export default async (req: Request) => {
  const me = await signedIn(req)
  if (!me) return fail(401, 'Sign in to ask GIG AI.')
  const { message, language } = await readJson(req)
  if (typeof message !== 'string' || !message.trim()) return fail(400, 'Type a question for GIG AI.')
  if (message.length > 8000) return fail(413, 'Your question is too long. Shorten it and try again.')
  const responseLanguage = typeof language === 'string' && Object.hasOwn(responseLanguages, language)
    ? responseLanguages[language as keyof typeof responseLanguages]
    : responseLanguages.en

  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/clever-responder`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${me.token}`, apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: `${message}\n\nRespond entirely in ${responseLanguage}. Preserve proper names and source URLs.`,
      }),
      signal: AbortSignal.timeout(56000),
    })
    const data = await res.json()
    if (res.status === 429) return fail(429, data.error)
    if (!res.ok || !data.success) {
      console.error('gig ai', res.status, data?.error ?? data?.message)
      return fail(502, 'GIG AI could not answer just now. Try again later.')
    }
    return Response.json({ reply: data.reply, sources: data.sourceLinks ?? [], remaining: data.remaining })
  } catch (err) {
    console.error('gig ai', err)
    return fail(504, 'GIG AI took too long. Try a shorter question.')
  }
}

export const config: Config = { path: '/api/ask', method: 'POST' }

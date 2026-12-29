// Counts one AI request as the signed-in person. Refuses if the count cannot be checked.
type Client = { rpc: (name: string) => PromiseLike<{ data: any; error: unknown }> }

export async function takeQuota(db: Client) {
  const { data, error } = await db.rpc('gig_use_ai_request')
  if (error || !data) return { ok: false as const, status: 503, error: 'We could not check your daily AI limit. Try again.' }
  if (data.allowed !== true) return { ok: false as const, status: 429, error: `You have used all ${data.daily_limit} AI requests for today.` }
  return { ok: true as const, remaining: data.remaining as number }
}

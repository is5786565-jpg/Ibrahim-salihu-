export type GuestLimitResult =
  | { allowed: true; remaining: number; retryAfter: number }
  | { allowed: false; remaining: 0; retryAfter: number }

type Bucket = { day: string; count: number; minute: string; burst: number }

// Temporary per-instance protection only: serverless instances do not share this state.
// Replace with a durable shared limiter when its storage and cost are approved.
const buckets = new Map<string, Bucket>()
const GUEST_DAILY_LIMIT = 10
const GUEST_BURST_LIMIT = 3

export function guestKey(req: Request) {
  const trustedIp = req.headers.get('x-nf-client-connection-ip')
    ?? req.headers.get('cf-connecting-ip')
    ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  return `ip:${trustedIp || 'unknown'}`
}

export function takeGuestQuota(req: Request, now = new Date(), dailyLimit = GUEST_DAILY_LIMIT): GuestLimitResult {
  const day = now.toISOString().slice(0, 10)
  const minute = now.toISOString().slice(0, 16)
  const key = guestKey(req)
  const old = buckets.get(key)
  const bucket: Bucket = old?.day === day
    ? old
    : { day, count: 0, minute, burst: 0 }

  if (bucket.minute !== minute) {
    bucket.minute = minute
    bucket.burst = 0
  }

  bucket.burst += 1
  buckets.set(key, bucket)

  if (bucket.burst > GUEST_BURST_LIMIT) {
    return { allowed: false, remaining: 0, retryAfter: 60 }
  }
  if (bucket.count >= dailyLimit) {
    return { allowed: false, remaining: 0, retryAfter: Math.max(1, secondsUntilNextUtcDay(now)) }
  }

  bucket.count += 1
  return { allowed: true, remaining: dailyLimit - bucket.count, retryAfter: 0 }
}

export function resetGuestQuotaForTests() {
  buckets.clear()
}

function secondsUntilNextUtcDay(now: Date) {
  const next = new Date(now)
  next.setUTCHours(24, 0, 0, 0)
  return Math.ceil((next.getTime() - now.getTime()) / 1000)
}

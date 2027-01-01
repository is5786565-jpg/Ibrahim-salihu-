export const FUNDING_STATUSES = [
  'fully_funded',
  'half_funded',
  'partially_funded',
  'unfunded',
  'not_confirmed',
] as const

export type FundingStatus = (typeof FUNDING_STATUSES)[number]
export type FundingBenefit = 'tuition' | 'accommodation' | 'food' | 'monthly_stipend' | 'travel' | 'visa_support' | 'other'
export type EvidenceClaim = 'title' | 'eligibility' | 'deadline' | 'application_link' | 'funding'

export interface OfficialEvidence {
  url: string
  excerpt: string
  checkedAt: string
}

export interface FundingEvidence extends OfficialEvidence {
  official: boolean
  coveragePercent?: number | null
  coverageScope?: 'overall' | FundingBenefit
  explicitlyUnfunded?: boolean
  benefits?: Partial<Record<FundingBenefit, boolean>>
}

export interface VerificationEvidence extends OfficialEvidence {
  claim: EvidenceClaim
}

export interface FundingClassification {
  status: FundingStatus
  coveragePercent: number | null
  confirmedBenefits: FundingBenefit[]
}

export function isOfficialUrl(value: string, approvedHosts: readonly string[]): boolean {
  if (typeof value !== 'string' || !value || value.length > 2048 || !Array.isArray(approvedHosts)) return false

  let url: URL
  try {
    url = new URL(value)
  } catch {
    return false
  }

  const host = url.hostname.toLowerCase().replace(/\.$/, '')
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    !host.includes('.') ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.includes(':') ||
    /^(?:\d{1,3}\.){3}\d{1,3}$/.test(host)
  ) return false

  const shorteners = ['bit.ly', 't.co', 'tinyurl.com', 'cutt.ly', 'rebrand.ly']
  if (shorteners.some((domain) => host === domain || host.endsWith(`.${domain}`))) return false

  return approvedHosts.some((approved) => {
    if (typeof approved !== 'string') return false
    const candidate = approved.trim().toLowerCase().replace(/^\.+|\.+$/g, '')
    return candidate !== '' && (host === candidate || host.endsWith(`.${candidate}`))
  })
}

function normalizedText(value: string): string {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

function canonicalUrl(value: string): string | null {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    url.hash = ''
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_.+|fbclid|gclid|mc_cid|mc_eid)$/i.test(key)) url.searchParams.delete(key)
    }
    url.searchParams.sort()
    if (url.pathname !== '/') url.pathname = url.pathname.replace(/\/+$/, '')
    return url.href
  } catch {
    return null
  }
}

export interface OpportunityIdentity {
  title: string
  provider: string
  officialUrl?: string | null
}

export function isDuplicateOpportunity(candidate: OpportunityIdentity, existing: readonly OpportunityIdentity[]): boolean {
  const candidateUrl = candidate.officialUrl ? canonicalUrl(candidate.officialUrl) : null
  const candidateTitle = normalizedText(candidate.title)
  const candidateProvider = normalizedText(candidate.provider)

  return existing.some((item) => {
    const itemUrl = item.officialUrl ? canonicalUrl(item.officialUrl) : null
    if (candidateUrl && itemUrl && candidateUrl === itemUrl) return true
    return Boolean(candidateTitle && candidateProvider && candidateTitle === normalizedText(item.title) &&
      candidateProvider === normalizedText(item.provider))
  })
}

function checkedOfficialEvidence(evidence: OfficialEvidence, approvedHosts: readonly string[], now: Date): boolean {
  const checkedAt = Date.parse(evidence.checkedAt)
  return Boolean(
    evidence.excerpt.trim() &&
    isOfficialUrl(evidence.url, approvedHosts) &&
    Number.isFinite(checkedAt) &&
    checkedAt <= now.getTime(),
  )
}

export function classifyFunding(
  evidence: FundingEvidence | null | undefined,
  approvedHosts: readonly string[],
  now: Date = new Date(),
): FundingClassification {
  const unknown: FundingClassification = { status: 'not_confirmed', coveragePercent: null, confirmedBenefits: [] }
  if (!evidence?.official || !checkedOfficialEvidence(evidence, approvedHosts, now)) return unknown

  const coverage = evidence.coveragePercent
  const hasCoverage = coverage !== undefined && coverage !== null
  if (hasCoverage && (!Number.isFinite(coverage) || coverage < 0 || coverage > 100)) return unknown
  const overallCoverage = hasCoverage && evidence.coverageScope === 'overall'

  const confirmedBenefits = Object.entries(evidence.benefits ?? {})
    .filter((entry): entry is [FundingBenefit, true] => entry[1] === true)
    .map(([benefit]) => benefit)
  if (hasCoverage && evidence.coverageScope && evidence.coverageScope !== 'overall' && coverage! > 0) {
    confirmedBenefits.push(evidence.coverageScope)
  }
  if (
    (evidence.explicitlyUnfunded && (confirmedBenefits.length > 0 || (overallCoverage && coverage! > 0))) ||
    (overallCoverage && coverage === 0 && confirmedBenefits.length > 0)
  ) return unknown

  if (evidence.explicitlyUnfunded || (overallCoverage && coverage === 0)) {
    return { status: 'unfunded', coveragePercent: 0, confirmedBenefits: [] }
  }
  if (overallCoverage && coverage === 100) {
    return { status: 'fully_funded', coveragePercent: 100, confirmedBenefits }
  }
  if (overallCoverage && coverage === 50) {
    return { status: 'half_funded', coveragePercent: 50, confirmedBenefits }
  }
  if ((overallCoverage && coverage! > 0) || confirmedBenefits.length > 0) {
    return { status: 'partially_funded', coveragePercent: overallCoverage ? coverage! : null, confirmedBenefits }
  }
  return unknown
}

export type DeadlineStatus = 'open' | 'expired' | 'unknown'

export function deadlineStatus(deadline: string | null | undefined, now: Date = new Date()): DeadlineStatus {
  if (!deadline || !Number.isFinite(now.getTime()) || !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) return 'unknown'
  const parsed = new Date(`${deadline}T00:00:00.000Z`)
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== deadline) return 'unknown'
  return deadline < now.toISOString().slice(0, 10) ? 'expired' : 'open'
}

export interface VerificationInput {
  title: string
  officialUrl: string
  eligibility?: string | null
  deadline?: string | null
  evidence: readonly VerificationEvidence[]
}

export interface VerificationReadiness {
  readyForHumanReview: boolean
  missingClaims: EvidenceClaim[]
  expired: boolean
}

export function verificationReadiness(
  opportunity: VerificationInput,
  approvedHosts: readonly string[],
  now: Date = new Date(),
): VerificationReadiness {
  const required: EvidenceClaim[] = ['title', 'application_link']
  if (opportunity.eligibility?.trim()) required.push('eligibility')
  if (opportunity.deadline) required.push('deadline')

  const validClaims = new Set(opportunity.evidence
    .filter((item) => checkedOfficialEvidence(item, approvedHosts, now))
    .map((item) => item.claim))
  const missingClaims = required.filter((claim) => !validClaims.has(claim))
  if (!isOfficialUrl(opportunity.officialUrl, approvedHosts) && !missingClaims.includes('application_link')) {
    missingClaims.push('application_link')
  }
  const status = deadlineStatus(opportunity.deadline, now)
  const expired = status === 'expired'
  const invalidDeadline = Boolean(opportunity.deadline && status === 'unknown')
  return { readyForHumanReview: missingClaims.length === 0 && !expired && !invalidDeadline, missingClaims, expired }
}

export function scheduledRunKey(sourceId: string, scheduledFor: string): string {
  const timestamp = Date.parse(scheduledFor)
  if (!sourceId.trim() || !Number.isFinite(timestamp)) throw new Error('A source ID and valid scheduled time are required.')
  return `${sourceId.trim()}:${new Date(timestamp).toISOString()}`
}

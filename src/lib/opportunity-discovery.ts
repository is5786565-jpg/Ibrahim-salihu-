import { KINDS, type Kind } from './types.ts'
import { isDuplicateOpportunity, isOfficialUrl, type FundingClassification, type VerificationEvidence } from './opportunity-rules.ts'

export type OpportunityKind = Kind | 'other'
export type SourceAdapter = 'rss' | 'json_api' | 'json_ld'
export type CandidateLinkStatus = 'official' | 'needs_review' | 'suspicious'

export interface JsonApiMapping {
  items: string
  title: string
  opportunityUrl: string
  applicationUrl?: string
  description?: string
  eligibility?: string
  requiredDocuments?: string
  applicationSteps?: string
  deadline?: string
}

export interface OfficialSource {
  id: string
  name: string
  organization: string
  homepageUrl: string
  endpointUrl: string
  adapter: SourceAdapter
  officialHosts: readonly string[]
  applicationHosts?: readonly string[]
  kind?: OpportunityKind
  country?: string | null
  enabled: boolean
  accessReviewedAt: string
  accessReviewNote: string
  jsonApiMapping?: JsonApiMapping
  structuredTypes?: readonly string[]
}

export interface DiscoveryCandidate {
  deduplicationKey: string
  sourceId: string
  title: string
  organization: string
  kind: OpportunityKind | null
  country: string | null
  description: string | null
  eligibility: string | null
  requiredDocuments: string[]
  applicationSteps: string[]
  deadline: string | null
  opportunityUrl: string | null
  applicationUrl: string | null
  linkStatus: CandidateLinkStatus
  sourceUrl: string
  checkedAt: string
  evidence: VerificationEvidence[]
  funding: FundingClassification
  reviewStatus: 'pending_review'
  warnings: string[]
}

export interface CandidateDeduplication {
  unique: DiscoveryCandidate[]
  duplicates: { candidate: DiscoveryCandidate; duplicateOf: string }[]
}

export type DiscoveryFetcher = (input: string | URL, init?: RequestInit) => Promise<Response>

const MAX_SOURCE_BYTES = 1_000_000
const MAX_CANDIDATES_PER_SOURCE = 500
const REQUEST_TIMEOUT_MS = 12_000
const TRACKING_PARAMETER = /^(utm_.+|fbclid|gclid|mc_cid|mc_eid)$/i
const CREDENTIAL_PARAMETER = /^(api[_-]?key|access[_-]?key|access[_-]?token|api[_-]?secret|auth|client[_-]?secret|code|jwt|key|password|private[_-]?key|secret|session(?:id)?|signature|sig|token)$/i

function hasCredentialQuery(value: string | null | undefined): boolean {
  if (!value) return false
  try {
    return [...new URL(value).searchParams.keys()].some((key) => CREDENTIAL_PARAMETER.test(key))
  } catch {
    return false
  }
}

function normalizedUrl(value: string): string | null {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    if (hasCredentialQuery(value)) return null
    url.hash = ''
    for (const key of [...url.searchParams.keys()]) {
      if (TRACKING_PARAMETER.test(key)) url.searchParams.delete(key)
    }
    url.searchParams.sort()
    if (url.pathname !== '/') url.pathname = url.pathname.replace(/\/+$/, '')
    return url.href
  } catch {
    return null
  }
}

function sourceIssues(source: OfficialSource, now: Date): string[] {
  const issues: string[] = []
  if (!source || typeof source !== 'object') return ['Source definition must be an object.']
  if (typeof source.id !== 'string' || !source.id.trim() || source.id.length > 120) {
    issues.push('Source ID is required and must be at most 120 characters.')
  }
  if (typeof source.name !== 'string' || !source.name.trim() || source.name.length > 200 ||
    typeof source.organization !== 'string' || !source.organization.trim() || source.organization.length > 200) {
    issues.push('Source name and organization are required and must be at most 200 characters.')
  }
  if (!['rss', 'json_api', 'json_ld'].includes(source.adapter)) issues.push('Unsupported source adapter.')
  if (typeof source.enabled !== 'boolean') issues.push('Source enabled state must be explicit.')
  if (source.kind !== undefined && ![...KINDS, 'other'].includes(source.kind)) {
    issues.push('Source category must be one of the supported opportunity categories.')
  }
  if (typeof source.accessReviewNote !== 'string' || !source.accessReviewNote.trim() ||
    typeof source.accessReviewedAt !== 'string' || !Number.isFinite(Date.parse(source.accessReviewedAt))) {
    issues.push('An access review note and valid review date are required.')
  } else if (Date.parse(source.accessReviewedAt) > now.getTime()) {
    issues.push('The source access review date cannot be in the future.')
  }
  const officialHosts = Array.isArray(source.officialHosts) ? source.officialHosts : []
  const stringHosts = officialHosts.filter((host): host is string => typeof host === 'string')
  if (officialHosts.length > 50 || stringHosts.length !== officialHosts.length ||
    stringHosts.some((host) => !isOfficialUrl(`https://${host}`, [host]))) {
    issues.push('Approved official hosts must be valid hostnames.')
  }
  if (!stringHosts.length || typeof source.homepageUrl !== 'string' || !isOfficialUrl(source.homepageUrl, stringHosts)) {
    issues.push('The homepage must use HTTPS and match a specifically approved official host.')
  }
  if (typeof source.endpointUrl !== 'string' || !isOfficialUrl(source.endpointUrl, stringHosts)) {
    issues.push('The adapter endpoint must use HTTPS and match an approved official host.')
  }
  if (typeof source.endpointUrl === 'string' && hasCredentialQuery(source.endpointUrl)) {
    issues.push('API credentials must not be stored in endpoint URLs; configure server-side secret handling first.')
  }
  if (source.applicationHosts !== undefined &&
    (!Array.isArray(source.applicationHosts) || source.applicationHosts.length > 50 ||
      source.applicationHosts.some((host) => typeof host !== 'string'))) {
    issues.push('Application hosts must be a list of at most 50 hostnames.')
  }
  const appHosts = Array.isArray(source.applicationHosts) ? source.applicationHosts : []
  for (const host of appHosts.filter((value): value is string => typeof value === 'string')) {
    if (!isOfficialUrl(`https://${host}`, [host])) issues.push(`Application host ${host} is not a valid, individually reviewed HTTPS host.`)
  }
  if (source.adapter === 'json_api') {
    const mapping = source.jsonApiMapping
    const mappingPaths = mapping ? Object.values(mapping) : []
    if (!mapping?.items || !mapping.title || !mapping.opportunityUrl ||
      mappingPaths.some((path) => typeof path !== 'string' || path.length > 400 ||
        !/^[\w$-]+(?:\.[\w$-]+)*$/.test(path) ||
        path.split('.').some((segment) => ['__proto__', 'prototype', 'constructor'].includes(segment)))) {
      issues.push('JSON API sources require safe item, title and opportunity URL field mappings.')
    }
  }
  if (source.adapter === 'json_ld' && (!Array.isArray(source.structuredTypes) ||
    !source.structuredTypes.length || source.structuredTypes.length > 50 ||
    source.structuredTypes.some((type) => typeof type !== 'string' || !type.trim() || type.length > 100))) {
    issues.push('JSON-LD sources require explicit structured-data types to avoid ingesting unrelated page metadata.')
  }
  return issues
}

export class OfficialSourceRegistry {
  private readonly sourcesById = new Map<string, OfficialSource>()

  constructor(sources: readonly OfficialSource[] = [], now: Date = new Date()) {
    for (const source of sources) this.register(source, now)
  }

  register(source: OfficialSource, now: Date = new Date()): void {
    const issues = sourceIssues(source, now)
    if (issues.length) throw new Error(issues.join(' '))
    if (this.sourcesById.has(source.id)) throw new Error(`Source ID ${source.id} is already registered.`)
    this.sourcesById.set(source.id, this.copy(source))
  }

  update(source: OfficialSource, now: Date = new Date()): void {
    const issues = sourceIssues(source, now)
    if (issues.length) throw new Error(issues.join(' '))
    if (!this.sourcesById.has(source.id)) throw new Error(`Source ${source.id} is not registered.`)
    this.sourcesById.set(source.id, this.copy(source))
  }

  private copy(source: OfficialSource): OfficialSource {
    return {
      ...source,
      officialHosts: [...source.officialHosts],
      applicationHosts: [...(source.applicationHosts ?? [])],
      structuredTypes: source.structuredTypes ? [...source.structuredTypes] : undefined,
      jsonApiMapping: source.jsonApiMapping ? { ...source.jsonApiMapping } : undefined,
    }
  }

  setEnabled(id: string, enabled: boolean): void {
    const source = this.sourcesById.get(id)
    if (!source) throw new Error(`Source ${id} is not registered.`)
    this.sourcesById.set(id, { ...source, enabled })
  }

  list(): OfficialSource[] {
    return [...this.sourcesById.values()].map((source) => ({
      ...source,
      officialHosts: [...source.officialHosts],
      applicationHosts: [...(source.applicationHosts ?? [])],
      structuredTypes: source.structuredTypes ? [...source.structuredTypes] : undefined,
      jsonApiMapping: source.jsonApiMapping ? { ...source.jsonApiMapping } : undefined,
    }))
  }
}

export function deduplicateCandidates(candidates: readonly DiscoveryCandidate[]): CandidateDeduplication {
  const unique: DiscoveryCandidate[] = []
  const duplicates: CandidateDeduplication['duplicates'] = []
  for (const candidate of candidates) {
    const candidateLinks = [candidate.opportunityUrl, candidate.applicationUrl].filter((url): url is string => Boolean(url))
    const existing = unique.find((item) => {
      const itemLinks = [item.opportunityUrl, item.applicationUrl].filter((url): url is string => Boolean(url))
      const sameLink = candidateLinks.some((candidateUrl) =>
        itemLinks.some((itemUrl) => isDuplicateOpportunity(
          { title: '', provider: '', officialUrl: candidateUrl },
          [{ title: '', provider: '', officialUrl: itemUrl }],
        )))
      return sameLink || isDuplicateOpportunity(
        { title: candidate.title, provider: candidate.organization },
        [{ title: item.title, provider: item.organization }],
      )
    })
    if (existing) duplicates.push({ candidate, duplicateOf: existing.deduplicationKey })
    else unique.push(candidate)
  }
  return { unique, duplicates }
}

function decodeXmlText(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (entity, value: string) => {
      const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
      if (!value.startsWith('#')) return named[value.toLowerCase()] ?? entity
      const codePoint = value[1]?.toLowerCase() === 'x'
        ? Number.parseInt(value.slice(2), 16)
        : Number.parseInt(value.slice(1), 10)
      return Number.isInteger(codePoint) && codePoint > 0 && codePoint <= 0x10ffff && !(codePoint >= 0xd800 && codePoint <= 0xdfff)
        ? String.fromCodePoint(codePoint)
        : ' '
    })
    .replace(/\s+/g, ' ')
    .trim()
}

function xmlElement(block: string, tag: string): string | null {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = block.match(new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}\\s*>`, 'i'))
  return match ? decodeXmlText(match[1]) : null
}

function xmlAttribute(block: string, tag: string, attribute: string): string | null {
  const escapedTag = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const element = block.match(new RegExp(`<${escapedTag}\\b([^>]*)>`, 'i'))
  const escapedAttribute = attribute.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const value = element?.[1].match(new RegExp(`\\b${escapedAttribute}\\s*=\\s*["']([^"']+)["']`, 'i'))?.[1]
  return value ? decodeXmlText(value) : null
}

function parseDate(value: string | null): string | null {
  if (!value?.trim()) return null
  const date = value.trim().slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const parsedDate = new Date(`${date}T00:00:00.000Z`)
  if (!Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) return null
  if (value.trim().length > 10 && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/i.test(value.trim())) return null
  if (value.trim().length > 10 && !Number.isFinite(Date.parse(value.trim()))) return null
  return date
}

function parseTimestamp(value: string): number | null {
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : null
}

function stringValue(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function stringList(value: unknown, label: string, warnings: string[]): string[] {
  if (value === undefined || value === null || value === '') return []
  const values = Array.isArray(value) ? value : typeof value === 'string' ? [value] : []
  if (!Array.isArray(value) && typeof value !== 'string') {
    warnings.push(`${label} used an unsupported shape and was not copied.`)
    return []
  }
  if (values.length > 100) warnings.push(`${label} exceeded 100 entries; remaining entries need manual review.`)
  let malformed = false
  let truncated = false
  const result = values.slice(0, 100).flatMap((item) => {
    if (typeof item !== 'string' || !item.trim()) {
      malformed = true
      return []
    }
    if (item.length > 1000) truncated = true
    return [item.trim().slice(0, 1000)]
  })
  if (malformed) warnings.push(`${label} contained non-text entries; those entries were omitted.`)
  if (truncated) warnings.push(`${label} contained overlong entries; review the official source for the full text.`)
  return result
}

function valueAtPath(root: unknown, path: string | undefined): unknown {
  if (!path) return undefined
  return path.split('.').reduce<unknown>((current, segment) => {
    if (segment === '__proto__' || segment === 'prototype' || segment === 'constructor') return undefined
    if (current === null || typeof current !== 'object') return undefined
    return (current as Record<string, unknown>)[segment]
  }, root)
}

function makeCandidate(
  source: OfficialSource,
  input: {
    title: string | null
    opportunityUrl: string | null
    applicationUrl?: string | null
    description?: string | null
    eligibility?: string | null
    requiredDocuments?: unknown
    applicationSteps?: unknown
    deadline?: string | null
    checkedAt: string
    evidenceExcerpt?: string
  },
): DiscoveryCandidate | null {
  if (!input.title) return null
  const officialHosts = source.officialHosts
  const applicationHosts = source.applicationHosts?.length ? source.applicationHosts : officialHosts
  const opportunityUrl = input.opportunityUrl ? normalizedUrl(input.opportunityUrl) : null
  const applicationUrl = input.applicationUrl ? normalizedUrl(input.applicationUrl) : null
  const chosenLink = applicationUrl ?? opportunityUrl
  const sensitiveLink = hasCredentialQuery(input.opportunityUrl) || hasCredentialQuery(input.applicationUrl)
  const invalidLink = Boolean((input.opportunityUrl && !opportunityUrl) || (input.applicationUrl && !applicationUrl))
  const unapprovedLink = Boolean(
    (opportunityUrl && !isOfficialUrl(opportunityUrl, officialHosts)) ||
    (applicationUrl && !isOfficialUrl(applicationUrl, applicationHosts)),
  )
  const linkStatus: CandidateLinkStatus = sensitiveLink || invalidLink || unapprovedLink
    ? 'suspicious'
    : !chosenLink
    ? 'needs_review'
    : 'official'
  const warnings: string[] = []
  if (sensitiveLink) warnings.push('A link containing authentication-like query parameters was removed and must be reviewed.')
  if (invalidLink && !sensitiveLink) warnings.push('An invalid or unsupported link was removed and must be reviewed.')
  if (unapprovedLink) warnings.push('A supplied link is not on its approved official host and must be reviewed.')
  if (!source.kind) warnings.push('Opportunity category is not configured for this source.')
  if (linkStatus === 'needs_review') warnings.push('The source did not provide an application or opportunity URL.')
  if (input.deadline && !parseDate(input.deadline)) warnings.push('The supplied deadline could not be interpreted; it was not copied.')
  if (input.title.length > 250) warnings.push('The title exceeded 250 characters and was truncated; review the official source.')
  if (input.description && input.description.length > 6000) warnings.push('The description exceeded 6000 characters and was truncated; review the official source.')
  if (input.eligibility && input.eligibility.length > 4000) warnings.push('Eligibility exceeded 4000 characters and was truncated; review the official source.')
  const fullExcerpt = input.evidenceExcerpt || input.description || input.title
  if (fullExcerpt.length > 1200) warnings.push('The evidence excerpt was truncated; review the full official source.')
  const requiredDocuments = stringList(input.requiredDocuments, 'Required documents', warnings)
  const applicationSteps = stringList(input.applicationSteps, 'Application steps', warnings)
  const identity = opportunityUrl ?? applicationUrl ?? input.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')
  const excerpt = fullExcerpt.slice(0, 1200)

  return {
    deduplicationKey: `${source.id}:${identity}`,
    sourceId: source.id,
    title: input.title.slice(0, 250),
    organization: source.organization,
    kind: source.kind ?? null,
    country: source.country ?? null,
    description: input.description?.slice(0, 6000) ?? null,
    eligibility: input.eligibility?.slice(0, 4000) ?? null,
    requiredDocuments,
    applicationSteps,
    deadline: input.deadline ? parseDate(input.deadline) : null,
    opportunityUrl,
    applicationUrl,
    linkStatus,
    sourceUrl: source.endpointUrl,
    checkedAt: input.checkedAt,
    evidence: [{
      claim: 'title',
      url: source.endpointUrl,
      excerpt,
      checkedAt: input.checkedAt,
    }],
    funding: { status: 'not_confirmed', coveragePercent: null, confirmedBenefits: [] },
    reviewStatus: 'pending_review',
    warnings,
  }
}

function parseRss(xml: string, source: OfficialSource, checkedAt: string): DiscoveryCandidate[] {
  if (!/<(?:rss|feed)\b/i.test(xml)) throw new Error('Response is not an RSS or Atom feed.')
  const blocks = [...xml.matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi)]
  return blocks.flatMap((match) => {
    const block = match[2]
    const atom = match[1].toLowerCase() === 'entry'
    const title = xmlElement(block, 'title')
    const opportunityUrl = xmlElement(block, 'link') ?? (atom ? xmlAttribute(block, 'link', 'href') : null)
    const description = xmlElement(block, 'description') ?? xmlElement(block, 'summary') ?? xmlElement(block, 'content:encoded')
    const published = xmlElement(block, 'pubDate') ?? xmlElement(block, 'published') ?? xmlElement(block, 'updated')
    const candidate = makeCandidate(source, {
      title,
      opportunityUrl,
      description,
      deadline: null,
      checkedAt,
      evidenceExcerpt: [title, description].filter(Boolean).join('\n'),
    })
    if (!candidate) return []
    if (published && parseTimestamp(published) === null) candidate.warnings.push('The feed publication date was malformed; it was not treated as an application deadline.')
    return [candidate]
  })
}

function parseJsonApi(data: unknown, source: OfficialSource, checkedAt: string): DiscoveryCandidate[] {
  const mapping = source.jsonApiMapping
  if (!mapping) throw new Error('The JSON API source has no field mapping.')
  const items = valueAtPath(data, mapping.items)
  if (!Array.isArray(items)) throw new Error(`JSON API items path "${mapping.items}" did not return an array.`)
  return items.flatMap((item) => {
    const title = stringValue(valueAtPath(item, mapping.title))
    const description = stringValue(valueAtPath(item, mapping.description))
    const candidate = makeCandidate(source, {
      title,
      opportunityUrl: stringValue(valueAtPath(item, mapping.opportunityUrl)),
      applicationUrl: stringValue(valueAtPath(item, mapping.applicationUrl)),
      description,
      eligibility: stringValue(valueAtPath(item, mapping.eligibility)),
      requiredDocuments: valueAtPath(item, mapping.requiredDocuments),
      applicationSteps: valueAtPath(item, mapping.applicationSteps),
      deadline: stringValue(valueAtPath(item, mapping.deadline)),
      checkedAt,
      evidenceExcerpt: [title, description].filter(Boolean).join('\n'),
    })
    return candidate ? [candidate] : []
  })
}

function jsonLdObjects(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.flatMap(jsonLdObjects)
  if (!value || typeof value !== 'object') return []
  const object = value as Record<string, unknown>
  const graph = Array.isArray(object['@graph']) ? jsonLdObjects(object['@graph']) : []
  return [object, ...graph]
}

function parseJsonLd(html: string, source: OfficialSource, checkedAt: string): { candidates: DiscoveryCandidate[]; warnings: string[] } {
  const scripts = [...html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi)]
  if (!scripts.length) throw new Error('The page contains no JSON-LD structured data.')
  const warnings: string[] = []
  const records = scripts.flatMap((match) => {
    try {
      return jsonLdObjects(JSON.parse(match[1]))
    } catch {
      warnings.push('A JSON-LD block was malformed and was skipped.')
      return []
    }
  })
  const expectedTypes = new Set((source.structuredTypes ?? []).map((type) => type.toLowerCase()))
  const candidates = records.flatMap((record) => {
    const types = (Array.isArray(record['@type']) ? record['@type'] : [record['@type']])
      .filter((type): type is string => typeof type === 'string')
      .map((type) => type.toLowerCase())
    if (!types.some((type) => expectedTypes.has(type))) return []
    const candidate = makeCandidate(source, {
      title: stringValue(record.name) ?? stringValue(record.title),
      opportunityUrl: stringValue(record.url),
      applicationUrl: stringValue(record.applicationUrl),
      description: stringValue(record.description),
      eligibility: stringValue(record.eligibility),
      requiredDocuments: record.requiredDocuments,
      applicationSteps: record.applicationSteps,
      deadline: stringValue(record.applicationDeadline) ?? stringValue(record.validThrough),
      checkedAt,
    })
    return candidate ? [candidate] : []
  })
  return { candidates, warnings }
}

async function readLimitedBody(response: Response): Promise<string> {
  const size = Number(response.headers.get('content-length'))
  if (Number.isFinite(size) && size > MAX_SOURCE_BYTES) throw new Error('Official source response exceeded the size limit.')
  if (!response.body) throw new Error('Official source response did not contain a readable body.')
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > MAX_SOURCE_BYTES) {
      await reader.cancel()
      throw new Error('Official source response exceeded the size limit.')
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
}

function expectedContentType(adapter: SourceAdapter, contentType: string): boolean {
  const normalized = contentType.toLowerCase()
  if (adapter === 'rss') return /(?:rss|atom|xml|text\/plain)/.test(normalized)
  if (adapter === 'json_api') return /(?:application\/json|application\/[^;]+\+json)/.test(normalized)
  return /(?:text\/html|application\/xhtml\+xml)/.test(normalized)
}

export async function discoverFromSource(
  source: OfficialSource,
  options: { fetcher?: DiscoveryFetcher; now?: Date } = {},
): Promise<{ candidates: DiscoveryCandidate[]; warnings: string[]; checkedAt: string }> {
  const now = options.now ?? new Date()
  const issues = sourceIssues(source, now)
  if (issues.length) throw new Error(issues.join(' '))
  if (!source.enabled) throw new Error(`Source ${source.id} is disabled.`)
  const fetcher = options.fetcher ?? fetch
  const response = await fetcher(source.endpointUrl, {
    method: 'GET',
    redirect: 'manual',
    headers: { Accept: 'application/rss+xml, application/atom+xml, application/json, text/html;q=0.9, */*;q=0.1' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  if (response.status >= 300 && response.status < 400) throw new Error('Official source redirected; redirects are not followed.')
  if (!response.ok) throw new Error(`Official source request failed with HTTP ${response.status}.`)
  if (response.url && !isOfficialUrl(response.url, source.officialHosts)) {
    throw new Error('Official source response URL did not match the approved source hosts.')
  }
  const contentType = response.headers.get('content-type') ?? ''
  if (!expectedContentType(source.adapter, contentType)) {
    throw new Error(`Official source returned an unsupported content type: ${contentType || 'missing'}.`)
  }
  const body = await readLimitedBody(response)
  const checkedAt = now.toISOString()
  const parsed = source.adapter === 'rss'
    ? { candidates: parseRss(body, source, checkedAt), warnings: [] }
    : source.adapter === 'json_api'
      ? { candidates: parseJsonApi(JSON.parse(body), source, checkedAt), warnings: [] }
      : parseJsonLd(body, source, checkedAt)
  const candidates = parsed.candidates.slice(0, MAX_CANDIDATES_PER_SOURCE)
  const warnings = [...parsed.warnings]
  if (parsed.candidates.length > MAX_CANDIDATES_PER_SOURCE) {
    warnings.push(`Source returned more than ${MAX_CANDIDATES_PER_SOURCE} opportunities; remaining entries need another scheduled pass.`)
  }
  return { candidates, warnings, checkedAt }
}

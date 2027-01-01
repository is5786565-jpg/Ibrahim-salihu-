import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { OfficialSourceRegistry, deduplicateCandidates, discoverFromSource } from '../src/lib/opportunity-discovery.ts'
import { monitorDeadlines, runScheduledDiscovery } from '../src/lib/opportunity-scheduling.ts'

const now = new Date('2027-01-01T08:00:00.000Z')
const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8')
const exampleSources = JSON.parse(fixture('official-sources.example.json')).sources

function source(overrides = {}) {
  return {
    id: 'example-jobs',
    name: 'Example jobs feed',
    organization: 'Example University',
    homepageUrl: 'https://example.edu',
    endpointUrl: 'https://example.edu/jobs.xml',
    adapter: 'rss',
    officialHosts: ['example.edu'],
    kind: 'job',
    country: 'Worldwide',
    enabled: true,
    accessReviewedAt: '2026-12-01T00:00:00.000Z',
    accessReviewNote: 'Official RSS endpoint and access terms reviewed.',
    ...overrides,
  }
}

function response(body, contentType = 'application/rss+xml') {
  return new Response(body, { headers: { 'content-type': contentType } })
}

test('example official-source configurations are reserved-domain fixtures and never active', async () => {
  const registry = new OfficialSourceRegistry(exampleSources, now)
  assert.equal(registry.list().length, 3)
  assert.equal(registry.list().every((item) => item.enabled === false), true)
  assert.equal(registry.list().every((item) => item.officialHosts.every((host) => host.endsWith('.example'))), true)
  let fetchCalls = 0
  for (const item of registry.list()) {
    await assert.rejects(discoverFromSource(item, {
      now,
      fetcher: async () => { fetchCalls += 1; return response('') },
    }), /is disabled/)
  }
  const store = {
    async claimDiscoveryRun() { assert.fail('disabled fixtures must not be scheduled') },
    async savePendingCandidates() { assert.fail('disabled fixtures must not be persisted') },
    async completeDiscoveryRun() { assert.fail('disabled fixtures must not complete') },
    async failDiscoveryRun() { assert.fail('disabled fixtures must not fail') },
  }
  const report = await runScheduledDiscovery({
    sources: registry.list(),
    scheduledFor: now.toISOString(),
    store,
    fetcher: async () => { fetchCalls += 1; return response('') },
    now: () => now,
  })
  assert.equal(fetchCalls, 0)
  assert.equal(report.attempted, 0)
  assert.equal(report.completed, 0)
})

test('registry accepts reviewed official endpoints and preserves disabled sources', () => {
  const definition = source()
  const registry = new OfficialSourceRegistry([definition], now)
  assert.equal(registry.list().length, 1)
  definition.officialHosts[0] = 'attacker.test'
  assert.equal(registry.list()[0].officialHosts[0], 'example.edu')
  registry.setEnabled('example-jobs', false)
  assert.equal(registry.list()[0].enabled, false)
  registry.update(source({ organization: 'Example Research University' }), now)
  assert.equal(registry.list()[0].organization, 'Example Research University')
  assert.throws(() => registry.register(source({ id: 'evil', endpointUrl: 'https://example.edu.evil.test/feed' }), now), /approved official host/)
  assert.throws(() => registry.register(source({ id: 'unreviewed', accessReviewNote: '' }), now), /access review/)
  assert.throws(() => registry.register(source(), now), /already registered/)
  assert.throws(() => registry.update(source({ id: 'missing' }), now), /not registered/)
  assert.throws(() => registry.register(source({
    id: 'credential-url',
    endpointUrl: 'https://example.edu/feed?api_key=do-not-store',
  }), now), /credentials must not be stored/)
  assert.throws(() => registry.register(source({
    id: 'generic-key-url',
    endpointUrl: 'https://example.edu/feed?key=do-not-store',
  }), now), /credentials must not be stored/)
  assert.throws(() => registry.register(source({ id: 'bad-hosts', officialHosts: [null] }), now), /valid hostnames/)
  assert.throws(() => registry.register(source({ id: 'bad-app-hosts', applicationHosts: [null] }), now), /Application hosts/)
})

test('RSS adapter creates pending candidates without inventing fields or funding', async () => {
  const rssSource = { ...exampleSources[0], enabled: true }
  const result = await discoverFromSource(rssSource, {
    now,
    fetcher: async () => response(fixture('opportunities.rss.xml')),
  })
  assert.equal(result.candidates.length, 1)
  const candidate = result.candidates[0]
  assert.equal(candidate.reviewStatus, 'pending_review')
  assert.equal(candidate.kind, 'scholarship')
  assert.equal(candidate.deadline, null)
  assert.equal(candidate.eligibility, null)
  assert.deepEqual(candidate.requiredDocuments, [])
  assert.equal(candidate.funding.status, 'not_confirmed')
  assert.equal(candidate.linkStatus, 'official')
  assert.equal(candidate.evidence[0].url, rssSource.endpointUrl)
  assert.equal(candidate.applicationUrl, null)
})

test('RSS adapter keeps non-approved targets pending and marks them suspicious', async () => {
  const body = '<rss><channel><item><title>Role</title><link>https://short.example.test/apply</link></item></channel></rss>'
  const result = await discoverFromSource(source(), { now, fetcher: async () => response(body) })
  assert.equal(result.candidates[0].reviewStatus, 'pending_review')
  assert.equal(result.candidates[0].linkStatus, 'suspicious')
  assert.equal(result.candidates[0].warnings.some((warning) => warning.includes('approved official host')), true)
})

test('credential-bearing and unsupported application URLs are omitted and flagged', async () => {
  const body = `<rss><channel>
    <item><title>Secret link</title><link>https://example.edu/apply?token=private</link></item>
    <item><title>Script link</title><link>javascript:alert(1)</link></item>
  </channel></rss>`
  const result = await discoverFromSource(source(), { now, fetcher: async () => response(body) })
  assert.equal(result.candidates[0].applicationUrl, null)
  assert.equal(result.candidates[0].linkStatus, 'suspicious')
  assert.match(result.candidates[0].warnings.join(' '), /authentication-like/)
  assert.equal(result.candidates[1].opportunityUrl, null)
  assert.equal(result.candidates[1].linkStatus, 'suspicious')
})

test('a valid application URL does not hide an unapproved opportunity URL', async () => {
  const apiSource = source({
    adapter: 'json_api',
    applicationHosts: ['apply.example.edu'],
    jsonApiMapping: { items: 'items', title: 'title', opportunityUrl: 'url', applicationUrl: 'apply' },
  })
  const result = await discoverFromSource(apiSource, {
    now,
    fetcher: async () => response(JSON.stringify({
      items: [{
        title: 'Review links',
        url: 'https://unrelated.test/program',
        apply: 'https://apply.example.edu/form',
      }],
    }), 'application/json'),
  })
  assert.equal(result.candidates[0].linkStatus, 'suspicious')
  assert.equal(result.candidates[0].warnings.some((warning) => warning.includes('not on its approved official host')), true)
})

test('JSON API adapter follows explicit field mappings and never infers an unconfigured category', async () => {
  const apiSource = { ...exampleSources[1], enabled: true }
  const result = await discoverFromSource(apiSource, {
    now,
    fetcher: async () => response(fixture('opportunities-api.json'), 'application/json'),
  })
  assert.equal(result.candidates[0].kind, null)
  assert.equal(result.candidates[0].deadline, '2027-04-15')
  assert.deepEqual(result.candidates[0].requiredDocuments, ['Project proposal', 'Organization registration'])
  assert.deepEqual(result.candidates[0].applicationSteps, ['Complete the official form', 'Attach the proposal'])
  assert.equal(result.candidates[0].reviewStatus, 'pending_review')
  assert.match(result.candidates[0].warnings.join(' '), /category is not configured/)
  const invalidDeadline = await discoverFromSource({ ...apiSource, kind: 'grant' }, {
    now,
    fetcher: async () => response(JSON.stringify({
      data: { items: [{
        title: 'Invalid date',
        details: { url: 'https://grants.example/opportunities/invalid' },
        application: { url: 'https://apply.grants.example/forms/invalid', deadline: '2027-02-31' },
      }] },
    }), 'application/json'),
  })
  assert.equal(invalidDeadline.candidates[0].deadline, null)
  assert.match(invalidDeadline.candidates[0].warnings.join(' '), /deadline could not be interpreted/)
})

test('duplicate detection also compares the canonical application destination', async () => {
  const apiSource = source({
    adapter: 'json_api',
    endpointUrl: 'https://example.edu/api/opportunities',
    applicationHosts: ['apply.example.edu'],
    jsonApiMapping: { items: 'items', title: 'title', opportunityUrl: 'url', applicationUrl: 'apply' },
  })
  const payload = {
    items: [
      { title: 'Program A', url: 'https://example.edu/program-a', apply: 'https://apply.example.edu/form?utm_source=a' },
      { title: 'Program B', url: 'https://example.edu/program-b', apply: 'https://apply.example.edu/form?utm_source=b' },
    ],
  }
  const result = await discoverFromSource(apiSource, {
    now,
    fetcher: async () => response(JSON.stringify(payload), 'application/json'),
  })
  const deduplicated = deduplicateCandidates(result.candidates)
  assert.equal(deduplicated.unique.length, 1)
  assert.equal(deduplicated.duplicates[0].duplicateOf, result.candidates[0].deduplicationKey)
})

test('official website adapter reads only configured JSON-LD types and explicit application links', async () => {
  const pageSource = { ...exampleSources[2], enabled: true }
  const result = await discoverFromSource(pageSource, {
    now,
    fetcher: async () => response(fixture('opportunity-jobposting.html'), 'text/html; charset=utf-8'),
  })
  assert.equal(result.candidates.length, 1)
  assert.equal(result.candidates[0].title, 'Graduate Research Associate')
  assert.equal(result.candidates[0].applicationUrl, 'https://employer.example/careers/graduate-research-associate/apply')
  assert.equal(result.candidates[0].deadline, '2027-05-01')
  assert.equal(result.candidates[0].reviewStatus, 'pending_review')
})

test('source requests reject redirects, oversized payloads and malformed feed bodies', async () => {
  await assert.rejects(discoverFromSource(source(), {
    now,
    fetcher: async () => new Response('', { status: 302, headers: { location: 'https://elsewhere.test' } }),
  }), /redirects are not followed/)
  await assert.rejects(discoverFromSource(source(), {
    now,
    fetcher: async () => response('not XML'),
  }), /not an RSS or Atom feed/)
  await assert.rejects(discoverFromSource(source(), {
    now,
    fetcher: async () => response('x'.repeat(1_000_001)),
  }), /size limit/)
  await assert.rejects(discoverFromSource(source(), {
    now,
    fetcher: async () => response(new Uint8Array([0xff, 0xfe, 0xff])),
  }), /encoded data/)
})

test('scheduled discovery deduplicates candidates, remains idempotent and stores only pending records', async () => {
  const claimed = new Set()
  const persisted = []
  const runs = []
  const failures = []
  const store = {
    async claimDiscoveryRun(key, sourceId, scheduledFor, claimUntil) {
      assert.equal(Date.parse(claimUntil) - now.getTime(), 5 * 60_000)
      if (claimed.has(key)) return false
      claimed.add(key)
      return true
    },
    async savePendingCandidates(key, candidates) {
      assert.equal(candidates.every((candidate) => candidate.reviewStatus === 'pending_review'), true)
      persisted.push(...candidates)
      return { inserted: candidates.length, duplicates: 0 }
    },
    async completeDiscoveryRun(record) { runs.push(record) },
    async failDiscoveryRun(...args) { failures.push(args) },
  }
  const rss = `<rss><channel>
    <item><title>Opportunity</title><link>https://example.edu/opportunity?utm_source=first</link></item>
    <item><title>Opportunity</title><link>https://example.edu/opportunity?utm_source=second</link></item>
  </channel></rss>`
  const input = {
    sources: [source()],
    scheduledFor: '2027-01-01T08:00:00Z',
    store,
    fetcher: async () => response(rss),
    now: () => now,
  }
  const first = await runScheduledDiscovery(input)
  const second = await runScheduledDiscovery(input)
  assert.deepEqual(first, { attempted: 1, skipped: 0, completed: 1, found: 2, inserted: 1, duplicates: 1, errors: [] })
  assert.equal(second.skipped, 1)
  assert.equal(persisted.length, 1)
  assert.equal(runs.length, 1)
  assert.equal(failures.length, 0)
})

test('failed sources are recorded and reported instead of being silently treated as successful', async () => {
  const failures = []
  const store = {
    async claimDiscoveryRun() { return true },
    async savePendingCandidates() { throw new Error('write unavailable') },
    async completeDiscoveryRun() { assert.fail('failed runs must not complete') },
    async failDiscoveryRun(...args) { failures.push(args) },
  }
  const report = await runScheduledDiscovery({
    sources: [source()],
    scheduledFor: '2027-01-01T08:00:00Z',
    store,
    fetcher: async () => response('<rss/>'),
  })
  assert.equal(report.errors[0].message, 'write unavailable')
  assert.equal(failures.length, 1)
})

test('deadline monitoring expires only overdue rows and reports records changed concurrently', async () => {
  const checks = []
  const expired = []
  const store = {
    async listVerifiedOpportunitiesWithDeadlines() {
      return [
        { id: 'old', deadline: '2026-12-31' },
        { id: 'today', deadline: '2027-01-01' },
        { id: 'bad', deadline: 'not-a-date' },
        { id: 'changed', deadline: '2026-12-30' },
      ]
    },
    async recordDeadlineCheck(record) { checks.push(record) },
    async expireIfStillVerified(input) {
      if (input.opportunityId === 'changed') return false
      expired.push(input.opportunityId)
      return true
    },
  }
  const report = await monitorDeadlines({ scheduledFor: now.toISOString(), store, now: () => now })
  assert.deepEqual(report, { checked: 4, expired: 1, changedBeforeExpiry: 1, unknown: 1 })
  assert.deepEqual(expired, ['old'])
  assert.equal(checks.find((record) => record.opportunityId === 'today').status, 'open')
  assert.equal(checks.find((record) => record.opportunityId === 'bad').status, 'unknown')
})

import assert from 'node:assert/strict'
import test from 'node:test'
import {
  classifyFunding,
  deadlineStatus,
  isDuplicateOpportunity,
  isOfficialUrl,
  scheduledRunKey,
  verificationReadiness,
} from '../src/lib/opportunity-rules.ts'

const now = new Date('2027-01-01T12:00:00.000Z')
const hosts = ['example.edu']
const officialEvidence = {
  url: 'https://admissions.example.edu/program',
  excerpt: 'Information from the official program page.',
  checkedAt: '2026-12-31T12:00:00.000Z',
  official: true,
}

test('only HTTPS URLs on the registered official domain or its subdomains qualify', () => {
  assert.equal(isOfficialUrl('https://admissions.example.edu/apply', hosts), true)
  assert.equal(isOfficialUrl('https://example.edu.evil.test/apply', hosts), false)
  assert.equal(isOfficialUrl('http://example.edu/apply', hosts), false)
  assert.equal(isOfficialUrl('https://bit.ly/example', hosts), false)
  assert.equal(isOfficialUrl('https://user:pass@example.edu/apply', hosts), false)
  assert.equal(isOfficialUrl('https://example.edu/apply', [null]), false)
})

test('duplicate detection normalizes tracking parameters and title/provider spelling', () => {
  const existing = [{ title: 'Data Fellowship', provider: 'Example University', officialUrl: 'https://example.edu/apply?utm_source=news' }]
  assert.equal(isDuplicateOpportunity(
    { title: 'Another title', provider: 'Another provider', officialUrl: 'https://example.edu/apply' },
    existing,
  ), true)
  assert.equal(isDuplicateOpportunity(
    { title: 'Data fellowship', provider: 'Example University' },
    [{ title: 'Data Fellowship', provider: 'Example University' }],
  ), true)
  assert.equal(isDuplicateOpportunity(
    { title: 'Data Fellowship', provider: 'Different University' },
    [{ title: 'Data Fellowship', provider: 'Example University' }],
  ), false)
})

test('funding classification requires dated evidence from an approved official source', () => {
  assert.equal(classifyFunding({ ...officialEvidence, coveragePercent: 100, coverageScope: 'overall' }, hosts, now).status, 'fully_funded')
  assert.equal(classifyFunding({ ...officialEvidence, coveragePercent: 50, coverageScope: 'overall' }, hosts, now).status, 'half_funded')
  assert.equal(classifyFunding({ ...officialEvidence, coveragePercent: 25, coverageScope: 'overall' }, hosts, now).status, 'partially_funded')
  assert.equal(classifyFunding({ ...officialEvidence, explicitlyUnfunded: true }, hosts, now).status, 'unfunded')
  assert.equal(classifyFunding(null, hosts, now).status, 'not_confirmed')
  assert.equal(classifyFunding({ ...officialEvidence, official: false, coveragePercent: 100, coverageScope: 'overall' }, hosts, now).status, 'not_confirmed')
  assert.equal(classifyFunding({ ...officialEvidence, url: 'https://unknown.test/funding', coveragePercent: 100, coverageScope: 'overall' }, hosts, now).status, 'not_confirmed')
  assert.equal(classifyFunding({ ...officialEvidence, coveragePercent: 100, coverageScope: 'overall', checkedAt: '2027-01-02T00:00:00.000Z' }, hosts, now).status, 'not_confirmed')
})

test('specific benefits can confirm partial funding, but absent or conflicting claims cannot', () => {
  assert.deepEqual(classifyFunding({ ...officialEvidence, benefits: { tuition: true } }, hosts, now), {
    status: 'partially_funded',
    coveragePercent: null,
    confirmedBenefits: ['tuition'],
  })
  assert.equal(classifyFunding({ ...officialEvidence }, hosts, now).status, 'not_confirmed')
  assert.equal(classifyFunding({
    ...officialEvidence,
    explicitlyUnfunded: true,
    benefits: { accommodation: true },
  }, hosts, now).status, 'not_confirmed')
  assert.equal(classifyFunding({
    ...officialEvidence,
    coveragePercent: 0,
    coverageScope: 'overall',
    benefits: { accommodation: true },
  }, hosts, now).status, 'not_confirmed')
  assert.deepEqual(classifyFunding({
    ...officialEvidence,
    coveragePercent: 100,
    coverageScope: 'tuition',
  }, hosts, now), {
    status: 'partially_funded',
    coveragePercent: null,
    confirmedBenefits: ['tuition'],
  })
})

test('deadline monitoring distinguishes expired, open, missing and malformed dates', () => {
  assert.equal(deadlineStatus('2026-12-31', now), 'expired')
  assert.equal(deadlineStatus('2027-01-01', now), 'open')
  assert.equal(deadlineStatus(null, now), 'unknown')
  assert.equal(deadlineStatus('2027-02-31', now), 'unknown')
  assert.equal(deadlineStatus('2027-02-01', new Date('invalid')), 'unknown')
})

test('verification evidence makes a listing eligible for human review, never automatic verification', () => {
  const evidence = ['title', 'application_link', 'eligibility'].map((claim) => ({
    ...officialEvidence,
    claim,
  }))
  const result = verificationReadiness({
    title: 'Program',
    officialUrl: 'https://admissions.example.edu/apply',
    eligibility: 'Undergraduates',
    evidence,
  }, hosts, now)
  assert.equal(result.readyForHumanReview, true)
  assert.deepEqual(result.missingClaims, [])
  assert.equal(verificationReadiness({
    title: 'Program',
    officialUrl: 'https://different.test/apply',
    evidence,
  }, hosts, now).readyForHumanReview, false)
  assert.equal(verificationReadiness({
    title: 'Program',
    officialUrl: 'https://admissions.example.edu/apply',
    deadline: '2026-12-31',
    evidence: [...evidence, { ...officialEvidence, claim: 'deadline' }],
  }, hosts, now).expired, true)
  assert.equal(verificationReadiness({
    title: 'Program',
    officialUrl: 'https://admissions.example.edu/apply',
    deadline: '2027-02-31',
    evidence: [...evidence, { ...officialEvidence, claim: 'deadline' }],
  }, hosts, now).readyForHumanReview, false)
})

test('scheduled runs derive the same idempotency key for the same source and time', () => {
  const first = scheduledRunKey('source-1', '2027-01-01T00:00:00Z')
  assert.equal(scheduledRunKey('source-1', '2027-01-01T00:00:00.000Z'), first)
  assert.notEqual(scheduledRunKey('source-2', '2027-01-01T00:00:00Z'), first)
  assert.throws(() => scheduledRunKey('', '2027-01-01T00:00:00Z'))
})

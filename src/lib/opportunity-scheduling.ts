import { deadlineStatus, scheduledRunKey } from './opportunity-rules.ts'
import {
  deduplicateCandidates,
  discoverFromSource,
  type DiscoveryCandidate,
  type DiscoveryFetcher,
  type OfficialSource,
} from './opportunity-discovery.ts'

export interface DiscoveryRunRecord {
  key: string
  sourceId: string
  scheduledFor: string
  checkedAt: string
  found: number
  inserted: number
  duplicates: number
  warnings: string[]
}

export interface ScheduledDiscoveryStore {
  /** Must atomically claim a unique run key and reclaim an abandoned claim after claimUntil. */
  claimDiscoveryRun(key: string, sourceId: string, scheduledFor: string, claimUntil: string): Promise<boolean>
  /** Must be idempotent and must persist every candidate as pending review, never verified. */
  savePendingCandidates(key: string, candidates: readonly DiscoveryCandidate[]): Promise<{ inserted: number; duplicates: number }>
  completeDiscoveryRun(record: DiscoveryRunRecord): Promise<void>
  failDiscoveryRun(key: string, sourceId: string, scheduledFor: string, message: string, failedAt: string): Promise<void>
}

export interface ScheduledDiscoveryReport {
  attempted: number
  skipped: number
  completed: number
  found: number
  inserted: number
  duplicates: number
  errors: { sourceId: string; message: string }[]
}

export async function runScheduledDiscovery(input: {
  sources: readonly OfficialSource[]
  scheduledFor: string
  store: ScheduledDiscoveryStore
  fetcher?: DiscoveryFetcher
  now?: () => Date
}): Promise<ScheduledDiscoveryReport> {
  const scheduledFor = new Date(input.scheduledFor)
  if (!Number.isFinite(scheduledFor.getTime())) throw new Error('A valid scheduled run time is required.')
  const scheduleSlot = scheduledFor.toISOString()
  const clock = input.now ?? (() => new Date())
  const report: ScheduledDiscoveryReport = {
    attempted: 0,
    skipped: 0,
    completed: 0,
    found: 0,
    inserted: 0,
    duplicates: 0,
    errors: [],
  }

  for (const source of input.sources.filter((item) => item.enabled)) {
    report.attempted += 1
    const key = scheduledRunKey(source.id, scheduleSlot)
    const claimUntil = new Date(clock().getTime() + 5 * 60_000).toISOString()
    if (!await input.store.claimDiscoveryRun(key, source.id, scheduleSlot, claimUntil)) {
      report.skipped += 1
      continue
    }

    try {
      const result = await discoverFromSource(source, { fetcher: input.fetcher, now: clock() })
      const deduplicated = deduplicateCandidates(result.candidates)
      const saved = await input.store.savePendingCandidates(key, deduplicated.unique)
      if (
        !Number.isInteger(saved.inserted) ||
        !Number.isInteger(saved.duplicates) ||
        saved.inserted < 0 ||
        saved.duplicates < 0 ||
        saved.inserted + saved.duplicates > deduplicated.unique.length
      ) throw new Error('Discovery store returned invalid candidate counts.')

      const record: DiscoveryRunRecord = {
        key,
        sourceId: source.id,
        scheduledFor: scheduleSlot,
        checkedAt: result.checkedAt,
        found: result.candidates.length,
        inserted: saved.inserted,
        duplicates: saved.duplicates + deduplicated.duplicates.length,
        warnings: result.warnings,
      }
      await input.store.completeDiscoveryRun(record)
      report.completed += 1
      report.found += record.found
      report.inserted += record.inserted
      report.duplicates += record.duplicates
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown discovery failure.'
      await input.store.failDiscoveryRun(key, source.id, scheduleSlot, message, clock().toISOString())
      report.errors.push({ sourceId: source.id, message })
    }
  }
  return report
}

export interface DeadlineOpportunity {
  id: string
  deadline: string | null
}

export interface DeadlineMonitoringStore {
  /** Return only records currently verified and eligible to be publicly listed. */
  listVerifiedOpportunitiesWithDeadlines(): Promise<DeadlineOpportunity[]>
  /** Must be idempotent for (opportunity ID, schedule slot). */
  recordDeadlineCheck(input: {
    opportunityId: string
    deadline: string | null
    status: 'open' | 'expired' | 'unknown'
    scheduledFor: string
  }): Promise<void>
  /** Atomically expire only if this exact deadline is still verified and unchanged. */
  expireIfStillVerified(input: { opportunityId: string; deadline: string; scheduledFor: string }): Promise<boolean>
}

export interface DeadlineMonitoringReport {
  checked: number
  expired: number
  changedBeforeExpiry: number
  unknown: number
}

export async function monitorDeadlines(input: {
  scheduledFor: string
  store: DeadlineMonitoringStore
  now?: () => Date
}): Promise<DeadlineMonitoringReport> {
  const scheduledFor = new Date(input.scheduledFor)
  if (!Number.isFinite(scheduledFor.getTime())) throw new Error('A valid scheduled run time is required.')
  const slot = scheduledFor.toISOString()
  const observedAt = (input.now ?? (() => new Date()))()
  const opportunities = await input.store.listVerifiedOpportunitiesWithDeadlines()
  const report: DeadlineMonitoringReport = { checked: 0, expired: 0, changedBeforeExpiry: 0, unknown: 0 }

  for (const opportunity of opportunities) {
    const status = deadlineStatus(opportunity.deadline, observedAt)
    await input.store.recordDeadlineCheck({
      opportunityId: opportunity.id,
      deadline: opportunity.deadline,
      status,
      scheduledFor: slot,
    })
    report.checked += 1
    if (status === 'unknown') {
      report.unknown += 1
      continue
    }
    if (status === 'expired') {
      const expired = await input.store.expireIfStillVerified({
        opportunityId: opportunity.id,
        deadline: opportunity.deadline!,
        scheduledFor: slot,
      })
      if (expired) report.expired += 1
      else report.changedBeforeExpiry += 1
    }
  }
  return report
}

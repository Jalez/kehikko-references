import type { Ask } from './ask.ts'
import { trackerMergesResult, trackerRowSchema, type TrackerRow } from 'kehikot-module-protocol'
import type { Held } from './sight.ts'

export const ranges = [7, 14, 30] as const
export type RangeDays = typeof ranges[number]

export function localDay(date: Date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('-')
}

export function calendar(now: Date, count: number) {
  // Subtract calendar days, including across 23- and 25-hour days.
  return Array.from({ length: count }, (_, i) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + i + 1 - count))
}

export function repository(row: { host: string; repo: string }) {
  return row.host + '/' + row.repo
}

export function recap(held: Held, now: Date, range: RangeDays, verified = false) {
  const repos = new Set(held.sources.map(repository))
  const changes = new Map<string, TrackerRow>()
  let uncertain = false
  for (const raw of held.rows) {
    const parsed = trackerRowSchema.safeParse(raw)
    if (!parsed.success) {
      uncertain = true
      continue
    }
    const row = parsed.data
    repos.add(repository(row))
    if (row.kind !== 'change' || row.state !== 'merged') continue
    if (!row.mergedAt || !Number.isFinite(Date.parse(row.mergedAt))) {
      uncertain = true
      continue
    }
    // Aliases can differ in ref spelling. A number is unique within a forge repository.
    const key = row.tracker + ':' + repository(row).toLowerCase() + '#' + row.number
    const prior = changes.get(key)
    if (prior?.mergedAt && Date.parse(prior.mergedAt) !== Date.parse(row.mergedAt)) uncertain = true
    if (!prior || Date.parse(row.readAt) > Date.parse(prior.readAt)) changes.set(key, row)
  }
  const days = calendar(now, range * 2).map(date => ({ date, key: localDay(date), rows: [] as TrackerRow[] }))
  const byDay = new Map(days.map(day => [day.key, day]))
  for (const row of changes.values()) byDay.get(localDay(new Date(row.mergedAt!)))?.rows.push(row)
  const period = (start: number) => {
    const slice = days.slice(start, start + range)
    return { days: slice, total: slice.reduce((sum, day) => sum + day.rows.length, 0) }
  }
  const complete = verified && !uncertain && !held.missing.length && held.sources.length > 0 &&
    held.sources.every(s => s.at && !s.error)
  return { current: period(range), previous: period(0), complete, repos: [...repos], uncertain }
}

export async function history(ask: Ask, now: Date) {
  const from = calendar(now, 60)[0]!.toISOString()
  const until = now.toISOString()
  try {
    const data = trackerMergesResult.parse(await ask('tracker.merges', { from, until }, { within: 120_000 }))
    if (data.from !== from || data.until !== until) return null
    const sources = data.sources.map(({ tracker, host, repo, complete, error }) => ({
      tracker, host, repo, default: false, listed: true, at: until, refreshing: false,
      error: error || (complete ? null : 'Incomplete history'),
    }))
    const rows = data.sources.flatMap(source => source.rows)
    return { at: until, refreshing: false, sources, missing: [], rows }
  } catch {
    // Older hosts, refusals and malformed responses cannot certify an empty day.
    return null
  }
}

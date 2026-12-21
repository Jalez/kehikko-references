import { expect, test } from 'bun:test'
import { calendar, history, localDay, recap } from '@/live/recap.ts'
import type { Held } from '@/live/sight.ts'
import { reading, row } from './fixtures.ts'

const now = new Date(2026, 2, 31, 12)
const midnight = new Date(2026, 2, 29)
const merged = { kind: 'change', state: 'merged', mergedAt: midnight.toISOString() }
const held = (rows: Record<string, unknown>[]) => reading(rows) as unknown as Held

test('local midnight separates changes, aliases collapse, edits and non-merges never move counts', () => {
  const snapshot = held([
    row('gh#7', merged), row('gh:example/repo#7', merged),
    row('!7', merged), row('gh#7', { ...merged, repo: 'other/repo' }),
    row('!8', { ...merged, mergedAt: new Date(+midnight - 1).toISOString() }),
    row('!9', { ...merged, mergedAt: new Date(2026, 2, 18).toISOString() }),
    row('!10', { ...merged, state: 'closed' }), row('gh#11', { ...merged, kind: 'issue' }),
  ])
  const { current, previous } = recap(snapshot, now, 7)
  expect(current.days.map(day => day.rows.length)).toEqual([0, 0, 0, 1, 3, 0, 0])
  expect(current.total).toBe(4)
  expect(previous.total).toBe(1)
  expect(recap(snapshot, now, 14).current.total).toBe(5)
  expect(new Set(calendar(now, 60).map(localDay)).size).toBe(60)
})

test('only verified, readable history can establish zero', async () => {
  const snapshot = held([])
  expect(recap(snapshot, now, 30).complete).toBe(false)
  expect(recap(held([row('!7', { ...merged, mergedAt: null })]), now, 7, true).complete).toBe(false)
  expect(await history(async () => { throw Error('unsupported') }, now)).toBeNull()
  expect(await history(async () => ({ sources: [] }), now)).toBeNull()
  for (const complete of [true, false]) {
    const result = await history(async (_, params) => ({
      ...params, sources: [{ ...snapshot.sources[0], complete, error: complete ? null : 'Page missing', rows: [] }],
    }), now)
    expect(recap(result!, now, 30, true).complete).toBe(complete)
  }
})

test('a failed source leaves known merges visible but prevents a verified comparison', async () => {
  const result = await history(async (method, params) => {
    expect(method).toBe('tracker.merges')
    expect(params).toEqual({ from: new Date(2026, 0, 31).toISOString(), until: now.toISOString() })
    return { ...params, sources: [
      { tracker: 'github', host: 'github.com', repo: 'example/repo', complete: true, error: null, rows: [row('gh#7', merged)] },
      { tracker: 'gitlab', host: 'gitlab.com', repo: 'group/project', complete: false, error: 'Page missing', rows: [row('!7', merged)] },
    ] }
  }, now)
  const summary = recap(result!, now, 7, true)
  expect(summary.complete).toBe(false)
  expect(summary.current.total).toBe(2)
  expect(summary.repos).toEqual(['github.com/example/repo', 'gitlab.com/group/project'])
})

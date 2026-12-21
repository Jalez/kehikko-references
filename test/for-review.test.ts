import { green, heads } from './fixtures.ts'
import { describe, expect, test } from 'bun:test'

import { collect } from '@/live/collect.ts'
import { Enricher } from '@/live/enrich.ts'
import type { EpicsReading } from '@/live/epics.ts'
import { decorate, forReview, leftSaid, leftShort, myChanges, picked } from '@/live/for-review.ts'
import type { Live, LiveReader } from '@/live/live-check.ts'
import { row } from './fixtures.ts'

/** Jalez/kehikko#880: the list for review, shared by the copy and the tool. */

const rows = collect([
  row('!4916', { ...green, title: 'fix(tools): add an offered tool', url: 'https://g.test/4916', authorLogin: 'ann', reviewers: [{ login: 'bo', state: 'requested' }] }),
  row('!5723', { ...green, title: 'feat(shared): a tool package', url: 'https://g.test/5723', authorLogin: 'ann' }),
  row('!4798', { title: 'feat(agents): bundle tools', url: 'https://g.test/4798', authorLogin: 'cy', draft: true }),
  row('gh#9', { kind: 'change', title: 'on GitHub', url: 'https://github.com/o/r/pull/9', authorLogin: 'dee', labels: ['waiting-on-author'] }),
  row('#3', { title: 'an issue' }),
])
const spaces: EpicsReading = {
  open: null,
  epics: [
    { slug: 'catalog', title: 'Tool & Skill Catalog', refs: ['!4916', '!5723'], parts: [] },
    { slug: 'bundles', title: 'Bundles', refs: ['!4798'], parts: [] },
  ],
}
const enricher = () =>
  new Enricher({
    detail: async (refs) => ({ rows: refs.map((ref) => ({ ref, detail: { files: [{ path: 'a.ts' }] } })), missing: [] }),
    owners: async () => ({ owners: [{ login: '@team/catalog', path: 'a.ts' }], committers: [] }),
  })

describe('picking', () => {
  test('ready for review: never a draft, never one waiting on its author, never an issue', () => {
    expect(picked(rows, { filter: 'ready-for-review' }).rows.map((r) => r.ref)).toEqual(['!4916', '!5723'])
  })

  test('the draft filter is the same signal', () => {
    expect(picked(rows, { filter: 'drafts' }).rows.map((r) => r.ref)).toEqual(['!4798'])
    expect(picked(rows, { filter: 'not-drafts' }).rows.map((r) => r.ref)).toEqual(['!4916', '!5723', 'gh#9'])
  })

  test('by id, as the list spells it or as the forge does; an id the reading does not hold is said', () => {
    const got = picked(rows, { ids: ['!5723', '#9', '!1'] })
    expect(got.rows.map((r) => r.ref)).toEqual(['!5723', 'gh#9'])
    expect(got.unknown).toEqual(['!1'])
  })
})

describe('the list', () => {
  test('grouped by space, a linked line each, with the suggested reviewer and no word on why', async () => {
    const got = await forReview(rows, { ids: ['!4916', '!5723', '!4798'] }, spaces, enricher(), null)
    expect(got.payload.plain).toBe(
      [
        '### Tool & Skill Catalog',
        '',
        '- [!4916](https://g.test/4916) fix(tools): add an offered tool (suggested: @bo)',
        '- [!5723](https://g.test/5723) feat(shared): a tool package (suggested: @team/catalog)',
        '',
        '### Bundles',
        '',
        '- [!4798](https://g.test/4798) feat(agents): bundle tools (suggested: @team/catalog)',
      ].join('\n'),
    )
  })

  test('without an enricher, only what the summary says', async () => {
    const got = await forReview(rows, { ids: ['!4916', '!5723'] }, null, null, null)
    expect(got.payload.plain).toContain('(suggested: @bo)')
    expect(got.payload.plain).toMatch(/feat\(shared\): a tool package$/)
  })
})

describe('ready for review, as they stand now', () => {
  const pushed = '2026-08-21T10:00:00Z'
  const change = (n: number, more: Record<string, unknown> = {}) =>
    row(`!${n}`, { ...green, title: `change ${n}`, url: `https://g.test/${n}`, authorLogin: 'ann', baseBranch: 'main', lastPushAt: pushed, discussions: { resolved: 0, unresolved: 0 }, reviewers: [{ login: 'bo', state: 'requested' }], ...more })
  const now = collect([
    change(1),
    change(2, { reviewers: [{ login: 'cy', state: 'commented', historyComplete: true, reviewedAt: '2026-08-20T10:00:00Z' }] }),
    change(3),
    change(4),
    change(5, { baseBranch: undefined }),
    change(6, { pipeline: 'canceled' }),
  ])
  const merges: Live = { at: 'merges', ...heads, headAt: pushed, changedAt: pushed }
  const asked: string[][] = []
  const live: LiveReader = async (asks) => {
    asked.push(asks.map((one) => one.ref))
    return new Map<string, Live>([['!1', merges], ['!2', merges], ['!3', { ...merges, at: 'conflicts' }]])
  }

  test('first reviews and re-reviews apart, each by space; a conflict and what is not known are beside the list, not in it', async () => {
    const reading: EpicsReading = { open: null, epics: [{ slug: 'a', title: 'Auth', refs: ['!1', '!2', '!3'], parts: [] }] }
    const got = await forReview(now, { filter: 'ready-for-review' }, reading, enricher(), live)
    expect(got.payload.plain).toBe(
      [
        '## To review',
        '',
        '### Auth',
        '',
        '- [!1](https://g.test/1) change 1 (suggested: @bo)',
        '',
        '## To review again',
        '',
        '### Auth',
        '',
        '- [!2](https://g.test/2) change 2 (reviewed before by @cy)',
      ].join('\n'),
    )
    expect(got.payload.html).toContain('<h2>To review again</h2><h3>Auth</h3>')
    expect(leftSaid(got.blocked)).toBe('!6 (its pipeline was canceled), !3 (waiting on its author: conflicts with main)')
    expect(leftSaid(got.unsure)).toBe('!4 (not checked), !5 (its target branch is not known)')
    expect(leftShort(got)).toBe('2 blocked, 2 not known')
    /* What the reading already blocks is not asked about. */
    expect(asked).toEqual([['!1', '!2', '!3', '!4']])
  })

  test('no re-reviews: no heading over the spaces', async () => {
    const got = await forReview(now.slice(0, 1), { filter: 'ready-for-review' }, null, null, live)
    expect(got.payload.plain).toBe('- [!1](https://g.test/1) change 1 (suggested: @bo)')
  })

  test('nothing to check with, or a check that fails: nothing is said to be ready', async () => {
    for (const reader of [null, () => Promise.reject(new Error('down'))] as (LiveReader | null)[]) {
      const got = await forReview(now, { filter: 'ready-for-review' }, null, null, reader)
      expect(got.rows).toEqual([])
      expect(got.unsure).toHaveLength(5)
    }
  })

  test('my changes are the ones the person opened; null where nobody knows who they are', () => {
    const mine = collect([change(1, { myRoles: ['author'] }), change(2, { myRoles: ['assignee'] }), row('#3', { myRoles: ['author'] })])
    expect(myChanges(mine)!.map((one) => one.ref)).toEqual(['!1'])
    expect(myChanges(now)).toBeNull()
  })
})

describe('the rows as drawn', () => {
  test('a change carries its space and what is known of its reviewer; an issue has no reviewer', () => {
    const drawn = decorate(rows, spaces)
    expect(drawn[0]).toMatchObject({ spaces: ['Tool & Skill Catalog'], suggested: { login: 'bo' } })
    expect(drawn[1]).toMatchObject({ suggested: null })
    expect('suggested' in drawn[4]!).toBe(false)
    expect('spaces' in drawn[3]!).toBe(false)
  })

  test('not worked out yet is absent, never "nobody"', () => {
    const drawn = decorate(rows, null, () => undefined)
    expect(drawn.some((row) => 'suggested' in row)).toBe(false)
  })
})

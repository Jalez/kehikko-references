import { describe, expect, test } from 'bun:test'

import { collect } from '@/live/collect.ts'
import { draftsShown, readyForReview, suggestReviewer, RULE_SAID, DRAFTS } from '@/live/review.ts'
import { row } from './fixtures.ts'

/** Jalez/kehikko#880: ready for review, the draft filter, and a suggested reviewer. */

const one = (more: Record<string, unknown>) => collect([row('!7', { authorLogin: 'ann', author: 'Ann', ...more })])[0]!

describe('ready for review', () => {
  test('an open change, not a draft, nobody waiting on its author, is ready', () => {
    expect(readyForReview(one({})).ready).toBe(true)
  })

  test('never a draft, whatever its labels say', () => {
    const said = readyForReview(one({ draft: true, labels: ['ready for review'] }))
    expect(said).toEqual({ ready: false, why: 'draft' })
  })

  test('never an issue, a merged or a closed change', () => {
    expect(readyForReview(collect([row('#7')])[0]!).ready).toBe(false)
    expect(readyForReview(one({ state: 'merged' })).ready).toBe(false)
    expect(readyForReview(one({ state: 'closed' })).ready).toBe(false)
  })

  test('changes requested and no push since: waiting on the author', () => {
    const said = readyForReview(
      one({ reviewers: [{ login: 'bo', state: 'changes', reviewedAt: '2026-08-20T10:00:00Z' }], lastPushAt: '2026-08-19T10:00:00Z' }),
    )
    expect(said).toEqual({ ready: false, why: 'waiting on its author: changes requested' })
  })

  test('changes requested, then the author pushed: ready again', () => {
    const said = readyForReview(
      one({ reviewers: [{ login: 'bo', state: 'changes', reviewedAt: '2026-08-20T10:00:00Z' }], lastPushAt: '2026-08-21T10:00:00Z' }),
    )
    expect(said.ready).toBe(true)
  })

  test('the tracker’s own verdict counts where there are no reviewers to read', () => {
    expect(readyForReview(one({ review: 'changes-requested' })).why).toBe('waiting on its author: changes requested')
  })

  test('a failed pipeline waits on its author', () => {
    expect(readyForReview(one({ pipeline: 'failed' }))).toEqual({ ready: false, why: 'waiting on its author: its pipeline failed' })
  })

  test('already approved is not asking anybody', () => {
    expect(readyForReview(one({ review: 'approved' }))).toEqual({ ready: false, why: 'approved' })
  })

  test('a review bot’s label saying it waits on the author wins', () => {
    for (const label of ['waiting-on-author', 'needs changes', 'workflow::in dev', 'WIP', 'do not merge']) {
      expect(readyForReview(one({ labels: [label] })).ready).toBe(false)
    }
  })

  test('a label saying it is ready, or needs review, is the tracker’s yes', () => {
    expect(readyForReview(one({ labels: ['needs-review'], pipeline: 'running' }))).toEqual({ ready: true, why: 'labelled needs-review' })
    expect(readyForReview(one({ labels: ['workflow::ready for review'] })).why).toBe('labelled workflow::ready for review')
  })
})

describe('the draft filter', () => {
  const draft = one({ draft: true })
  const plain = one({})
  const issue = collect([row('#3')])[0]!

  test('both is the default and hides nothing', () => {
    expect(DRAFTS[0]).toBe('both')
    expect([draft, plain, issue].filter((r) => draftsShown(r, 'both'))).toHaveLength(3)
  })

  test('drafts only keeps the draft changes; not drafts keeps everything else', () => {
    expect([draft, plain, issue].filter((r) => draftsShown(r, 'only'))).toEqual([draft])
    expect([draft, plain, issue].filter((r) => draftsShown(r, 'none'))).toEqual([plain, issue])
  })

  test('the same signal as ready for review', () => {
    expect(readyForReview(draft).why).toBe('draft')
    expect(draftsShown(draft, 'none')).toBe(false)
  })
})

describe('suggested reviewer', () => {
  test('an assigned reviewer first, the one still asked before one who approved', () => {
    const r = one({ reviewers: [{ login: 'cy', state: 'approved' }, { login: 'bo', state: 'requested' }] })
    expect(suggestReviewer(r)).toEqual({ login: 'bo', rule: 'assigned', said: RULE_SAID.assigned })
  })

  test('then somebody who already commented or reviewed, by the summary’s last activity', () => {
    const r = one({ lastActivity: { login: 'dee', at: '2026-08-20T10:00:00Z', kind: 'comment' } })
    expect(suggestReviewer(r)).toEqual({ login: 'dee', rule: 'involved', said: RULE_SAID.involved })
  })

  test('then the commenters a detail reading names, most comments first, never a bot or the author', () => {
    const r = one({})
    const comments = [
      { login: 'ann' },
      { login: 'ci-bot', bot: true },
      { login: 'eve' },
      { login: 'fay' },
      { login: 'fay' },
    ]
    expect(suggestReviewer(r, { comments })).toEqual({ login: 'fay', rule: 'involved', said: RULE_SAID.involved })
  })

  test('then a code owner of the files it changes', () => {
    expect(suggestReviewer(one({}), { owners: [{ login: '@ann', path: 'a.ts' }, { login: '@team/core', path: 'a.ts' }] })).toEqual({
      login: '@team/core',
      rule: 'code-owner',
      said: 'code owner of a.ts',
    })
  })

  test('then the most frequent other committer on its files', () => {
    const r = one({})
    expect(suggestReviewer(r, { committers: [{ login: 'ann', count: 9 }, { login: 'gil', count: 4 }] })).toEqual({
      login: 'gil',
      rule: 'committer',
      said: 'most commits on its files (4)',
    })
  })

  test('never the author, never a bot, and nobody when nothing names one', () => {
    const r = one({ reviewers: [{ login: 'ann', state: 'requested' }, { login: 'renovate[bot]', state: 'requested' }] })
    expect(suggestReviewer(r)).toBeNull()
  })

  test('a rule higher up wins over what a lower one found', () => {
    const r = one({ reviewers: [{ login: 'bo', state: 'requested' }] })
    expect(suggestReviewer(r, { owners: [{ login: '@x', path: 'a' }], committers: [{ login: 'y', count: 3 }] })?.rule).toBe('assigned')
  })

  test('an issue has no reviewer', () => {
    expect(suggestReviewer(collect([row('#3', { assignees: ['bo'] })])[0]!)).toBeNull()
  })
})

import { green, heads } from './fixtures.ts'
import { describe, expect, test } from 'bun:test'

import { collect } from '@/live/collect.ts'
import { draftsShown, readyForReview, suggestReviewer, RULE_SAID, DRAFTS } from '@/live/review.ts'
import { row } from './fixtures.ts'

/** Jalez/kehikko#880: ready for review, the draft filter, and a suggested reviewer. */

const one = (more: Record<string, unknown>) => collect([row('!7', { ...green, authorLogin: 'ann', author: 'Ann', ...more })])[0]!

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
      one({ reviewers: [{ login: 'bo', state: 'changes', historyComplete: true, reviewedAt: '2026-08-20T10:00:00Z' }], lastPushAt: '2026-08-19T10:00:00Z' }),
    )
    expect(said).toEqual({ ready: false, why: 'waiting on its author: changes requested' })
  })

  test('changes requested, then the author pushed: ready again', () => {
    const said = readyForReview(
      one({ reviewers: [{ login: 'bo', state: 'changes', historyComplete: true, reviewedAt: '2026-08-20T10:00:00Z' }], lastPushAt: '2026-08-21T10:00:00Z' }),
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

  test('a canceled pipeline is left out, like a failed one', () => {
    expect(readyForReview(one({ pipeline: 'canceled' }))).toEqual({ ready: false, why: 'its pipeline was canceled' })
  })

  test('an unresolved thread waits on its author', () => {
    expect(readyForReview(one({ discussions: { resolved: 3, unresolved: 1 } }))).toEqual({ ready: false, why: 'waiting on its author: 1 unresolved thread' })
  })

  test('a label saying it is ready overrides no blocker', () => {
    for (const blocker of [{ review: 'approved' }, { review: 'changes-requested' }, { pipeline: 'failed' }, { pipeline: 'canceled' }, { discussions: { resolved: 0, unresolved: 2 } }]) {
      expect(readyForReview(one({ labels: ['ready for review'], ...blocker })).ready).toBe(false)
    }
  })

  test('a review label cannot override pending CI', () => {
    expect(readyForReview(one({ labels: ['needs-review'], pipeline: 'running' }))).toEqual({ ready: false, why: 'pipeline is running' })
    expect(readyForReview(one({ labels: ['workflow::ready for review'] })).why).toBe('labelled workflow::ready for review')
  })
})

describe('as it stands now', () => {
  const pushed = '2026-08-21T10:00:00Z'
  const merges = { at: 'merges', ...heads, headAt: pushed, changedAt: pushed } as const
  const now = (more: Record<string, unknown> = {}) => one({ lastPushAt: pushed, baseBranch: 'main', reviewers: [], discussions: { resolved: 0, unresolved: 0 }, ...more })

  test('merging, it is ready; in conflict, it waits on its author', () => {
    expect(readyForReview(now(), merges).ready).toBe(true)
    expect(readyForReview(now(), { ...merges, at: 'conflicts' })).toEqual({ ready: false, why: 'waiting on its author: conflicts with main' })
  })

  test('not checked, or pushed to since the reading: not known, never ready', () => {
    expect(readyForReview(now(), { at: 'unknown', why: 'not checked' })).toEqual({ ready: false, unknown: true, why: 'not checked' })
    expect(readyForReview(now(), { ...merges, ...heads, headAt: '2026-08-21T11:00:00Z' })).toEqual({ ready: false, unknown: true, why: 'pushed to since it was last read' })
    for (const unread of ['lastPushAt', 'reviewers', 'discussions']) {
      expect(readyForReview(now({ [unread]: undefined }), merges)).toMatchObject({ ready: false, unknown: true })
    }
  })

  test('a blocker is said even where the check failed', () => {
    expect(readyForReview(now({ draft: true }), { at: 'unknown', why: 'not checked' })).toEqual({ ready: false, why: 'draft' })
  })
})

describe('first review, or again', () => {
  const before = '2026-08-20T10:00:00Z'
  const pushed = '2026-08-21T10:00:00Z'
  const bo = { login: 'bo', state: 'commented', historyComplete: true, reviewedAt: before }

  test('an observed action in partial history cannot establish a re-review', () => {
    for (const historyComplete of [false, undefined]) {
      const request = { login: 'bo', state: 'changes', reviewedAt: before, historyComplete }
      expect(readyForReview(one({ reviewers: [request], lastPushAt: pushed }))).toEqual({
        ready: false, unknown: true, why: 'review history incomplete',
      })
      for (const signal of [{ reviewedAt: before }, { activeAt: before }, {}]) {
        const reviewer = { login: 'bo', state: 'commented', historyComplete, ...signal }
        const lastActivity = Object.keys(signal).length ? undefined : { login: 'bo', kind: 'comment', at: before }
        const change = one({ reviewers: [reviewer], lastPushAt: pushed, lastActivity })
        expect(readyForReview(change)).toEqual({ ready: false, unknown: true, why: 'review history incomplete' })
      }
    }
  })

  test('a partial comment cannot displace a proven re-review or clear a request for changes', () => {
    const partial = { login: 'cy', state: 'commented', historyComplete: false, activeAt: '2026-08-20T12:00:00Z' }
    expect(readyForReview(one({ reviewers: [bo, partial], lastPushAt: pushed })).again).toBe('bo')
    const request = { ...partial, state: 'changes' }
    expect(readyForReview(one({ reviewers: [bo, request], lastPushAt: pushed })).ready).toBe(false)
  })

  test('a change request without a timestamp blocks another reviewer’s proven re-review', () => {
    const live = { at: 'merges', ...heads, headAt: pushed, changedAt: pushed } as const
    for (const historyComplete of [false, undefined]) {
      const cy = { login: 'cy', state: 'changes', historyComplete }
      const change = one({ reviewers: [bo, cy], lastPushAt: pushed, discussions: { resolved: 0, unresolved: 0 } })
      const held = { ready: false, why: 'waiting on its author: changes requested' }
      expect(readyForReview(change)).toEqual(held)
      expect(readyForReview(change, live)).toEqual(held)
    }
  })

  test('a target merge cannot clear a change request after the last source commit', () => {
    const cy = { login: 'cy', state: 'changes', historyComplete: false, activeAt: '2026-08-20T14:00:00Z' }
    const change = one({ reviewers: [bo, cy], lastPushAt: pushed, discussions: { resolved: 0, unresolved: 0 } })
    const live = { at: 'merges', ...heads, headAt: pushed, changedAt: '2026-08-20T12:00:00Z' } as const
    expect(readyForReview(change, live)).toEqual({ ready: false, why: 'waiting on its author: changes requested' })
  })

  test('new commits after a person’s review: again, naming the latest of them', () => {
    const ann = { login: 'cy', state: 'changes', historyComplete: true, reviewedAt: '2026-08-19T10:00:00Z' }
    expect(readyForReview(one({ reviewers: [ann, bo], lastPushAt: pushed }))).toMatchObject({ ready: true, again: 'bo' })
  })

  test('a bot’s review makes it no re-review', () => {
    const said = readyForReview(one({ reviewers: [{ ...bo, login: 'helper[bot]' }], lastPushAt: pushed }))
    expect(said.ready).toBe(true)
    expect(said.again).toBeUndefined()
  })

  test('only the target merged in since: nothing new, so changes asked for still wait on the author', () => {
    const live = { at: 'merges', ...heads, headAt: pushed, changedAt: '2026-08-19T10:00:00Z' } as const
    expect(readyForReview(one({ reviewers: [{ ...bo, state: 'changes' }], discussions: { resolved: 0, unresolved: 0 }, lastPushAt: pushed }), live)).toEqual({ ready: false, why: 'waiting on its author: changes requested' })
    expect(readyForReview(one({ reviewers: [bo], discussions: { resolved: 0, unresolved: 0 }, lastPushAt: pushed }), live)).toEqual({ ready: false, why: 'reviewed, nothing new since' })
  })

  test('reviewed with nothing new, and another person still asked: a first review for them', () => {
    const said = readyForReview(one({ reviewers: [{ ...bo, reviewedAt: pushed }, { login: 'cy', state: 'requested' }], lastPushAt: before }))
    expect(said).toMatchObject({ ready: true })
    expect(said.again).toBeUndefined()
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

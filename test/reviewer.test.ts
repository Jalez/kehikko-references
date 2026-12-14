import { describe, expect, test } from 'bun:test'

import { ownersFor, ownersOf, parseCodeowners, patternRegExp } from '@/live/codeowners.ts'
import { collect } from '@/live/collect.ts'
import { readyForReview, waitingOnAuthor } from '@/live/ready.ts'
import { fromDetail, fromHints, fromSummary, needsMore, suggestReviewer, suggestedSaid, suggestionTip } from '@/live/reviewer.ts'
import { row } from './fixtures.ts'

/** Jalez/kehikko#880: who to suggest as a change's reviewer, rung by rung, and what is ready for review. */

const change = (more: Record<string, unknown> = {}) => collect([row('!4916', { kind: 'change', author: 'Ada Lovelace', authorLogin: 'ada', ...more })])[0]!

describe('the reviewer ladder', () => {
  test('1. a reviewer asked on the tracker, before anyone who already reviewed', () => {
    const one = change({
      reviewers: [
        { login: 'mona', state: 'approved', reviewedAt: '2026-12-01T10:00:00Z' },
        { login: 'nina', state: 'requested' },
      ],
    })
    expect(fromSummary(one)).toMatchObject({ who: 'nina', login: true, from: 'asked' })
  })

  test('2. else whoever reviewed last, then whoever had the last comment', () => {
    const reviewed = change({
      reviewers: [
        { login: 'mona', state: 'commented', reviewedAt: '2026-12-01T10:00:00Z' },
        { login: 'otto', state: 'changes', reviewedAt: '2026-12-03T10:00:00Z' },
      ],
    })
    expect(fromSummary(reviewed)).toMatchObject({ who: 'otto', from: 'reviewed' })
    expect(fromSummary(reviewed)!.why).toContain('requested changes')
    const commented = change({ lastActivity: { login: 'pia', at: '2026-12-02T10:00:00Z', kind: 'comment' } })
    expect(fromSummary(commented)).toMatchObject({ who: 'pia', from: 'commented' })
  })

  test('never the author, never a bot', () => {
    expect(fromSummary(change({ reviewers: [{ login: 'ada', state: 'requested' }] }))).toBeNull()
    expect(fromSummary(change({ lastActivity: { login: 'ada', at: '2026-12-02T10:00:00Z', kind: 'comment' } }))).toBeNull()
    expect(fromSummary(change({ lastActivity: { login: 'ci-bot', at: '2026-12-02T10:00:00Z', kind: 'comment', bot: true } }))).toBeNull()
    const one = change()
    expect(fromDetail(one, { comments: [{ login: 'ada' }, { login: 'scanner', bot: true }] })).toBeNull()
  })

  test('2, from the detail: whoever commented most, then an approver', () => {
    const one = change()
    expect(needsMore(one)).toBe(true)
    expect(fromDetail(one, { comments: [{ login: 'pia' }, { login: 'otto' }, { login: 'otto' }] })).toMatchObject({ who: 'otto', from: 'commented', why: 'Commented on it 2 times.' })
    expect(fromDetail(one, { comments: [], approvedBy: ['Ada Lovelace', 'mona'] })).toMatchObject({ who: 'mona', from: 'approved' })
  })

  test('3. the code owner of most of its files; 4. the most frequent other committer', () => {
    const one = change()
    expect(fromHints(one, { files: 3, owners: [{ owner: '@ada', files: 3 }, { owner: '@org/web', files: 2 }] })).toMatchObject({
      who: 'org/web',
      login: true,
      from: 'codeowner',
      why: 'Code owner of 2 of the 3 files it changes, by CODEOWNERS.',
    })
    expect(fromHints(one, { files: 3, committers: [{ name: 'Ada Lovelace', email: 'ada@x.test', commits: 9 }, { name: 'Bo Ek', email: 'bo@x.test', commits: 4 }] })).toMatchObject({
      who: 'Bo Ek',
      login: false,
      from: 'committer',
    })
    expect(fromHints(one, { committers: [{ name: 'Mona', email: 'm@users.noreply.github.com', login: 'mona', commits: 1 }] })).toMatchObject({ who: 'mona', login: true })
  })

  test('the whole ladder, first rung that answers; nobody when none does', () => {
    const asked = change({ reviewers: [{ login: 'nina', state: 'requested' }] })
    expect(suggestReviewer(asked, { comments: [{ login: 'otto' }] }, { owners: [{ owner: '@org/web', files: 1 }] })!.who).toBe('nina')
    const bare = change()
    expect(suggestReviewer(bare, { comments: [] }, { owners: [{ owner: '@org/web', files: 1 }] })!.from).toBe('codeowner')
    expect(suggestReviewer(bare, null, null)).toBeNull()
    expect(fromSummary(collect([row('#3', {})])[0]!)).toBeNull()
  })

  test('said as @login, or the name as written, with why in the tooltip', () => {
    expect(suggestedSaid({ who: 'mona', login: true })).toBe('@mona')
    expect(suggestedSaid({ who: 'Bo Ek', login: false })).toBe('Bo Ek')
    expect(suggestionTip({ who: 'mona', login: true, from: 'asked', why: 'Asked.' })).toBe('Suggested reviewer @mona: Asked.')
  })
})

describe('CODEOWNERS', () => {
  const rules = parseCodeowners(
    [
      '# comment',
      '*       @everyone',
      '*.js    @js-owner  # inline comment',
      'docs/*  docs@example.com',
      'apps/   @octocat',
      '**/logs @logs',
      '/build/logs/ @doctocat',
      '',
      '[Frontend][2] @frontend-default',
      'src/web/',
      '^[Optional]',
      'src/web/README.md @writer',
    ].join('\n'),
  )

  test('the last match wins, as on both trackers', () => {
    expect(ownersOf(rules, 'README.md')).toEqual(['@everyone'])
    expect(ownersOf(rules, 'lib/a.js')).toEqual(['@js-owner'])
    expect(ownersOf(rules, 'build/logs/x.txt')).toEqual(['@doctocat'])
    expect(ownersOf(rules, 'docs/a.md')).toEqual(['docs@example.com'])
    expect(ownersOf(rules, 'docs/sub/b.md')).toEqual(['@everyone'])
    expect(ownersOf(rules, 'apps/web/x.ts')).toEqual(['@octocat'])
    expect(ownersOf(rules, 'deep/down/logs/z')).toEqual(['@logs'])
  })

  test('GitLab sections: a line with no owners takes the section’s default', () => {
    expect(ownersOf(rules, 'src/web/index.ts')).toEqual(['@frontend-default'])
    expect(ownersOf(rules, 'src/web/README.md')).toEqual(['@writer'])
  })

  test('owners of a change’s files, most files first', () => {
    expect(ownersFor(rules, ['a.js', 'b.js', 'README.md'])).toEqual([
      { owner: '@js-owner', files: 2 },
      { owner: '@everyone', files: 1 },
    ])
  })

  test('a pattern it cannot read is skipped, not thrown', () => {
    expect(patternRegExp('!negated')).toBeNull()
    expect(parseCodeowners('!negated @x\n?? @x').length).toBe(1)
  })
})

describe('ready for review', () => {
  test('an open change, not a draft, not waiting on its author', () => {
    expect(readyForReview(change())).toBe(true)
    expect(readyForReview(change({ draft: true }))).toBe(false)
    expect(readyForReview(change({ state: 'merged' }))).toBe(false)
    expect(readyForReview(collect([row('#3', {})])[0]!)).toBe(false)
  })

  test('a label a review bot or a team sets for the author', () => {
    for (const label of ['waiting-on-author', 'Status: Waiting for author', 'needs work', 'changes_requested', 'workflow::In dev', 'WIP', 'do-not-review']) {
      expect(waitingOnAuthor(change({ labels: [label] }))).toBe(`Labelled “${label}”.`)
    }
    expect(waitingOnAuthor(change({ labels: ['ready-for-review', 'area::web'] }))).toBeNull()
  })

  test('changes requested, until the author pushes after the review', () => {
    const asked = { login: 'otto', state: 'changes', reviewedAt: '2026-12-03T10:00:00Z' }
    expect(readyForReview(change({ reviewers: [asked] }))).toBe(false)
    expect(readyForReview(change({ reviewers: [asked], lastPushAt: '2026-12-02T10:00:00Z' }))).toBe(false)
    expect(readyForReview(change({ reviewers: [asked], lastPushAt: '2026-12-04T10:00:00Z' }))).toBe(true)
  })
})

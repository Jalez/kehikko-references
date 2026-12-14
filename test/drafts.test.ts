import { describe, expect, test } from 'bun:test'

import { collect } from '@/live/collect.ts'
import { DRAFT_ONLY, KEHIKKO, NOT_DRAFT, SHOW_ALL, offer, sift, siftingOf } from '@/live/sift.ts'
import { row } from './fixtures.ts'

/** The Draft filter (Jalez/kehikko#880, fourth ask): drafts only, not drafts, or both. */

const rows = collect([
  row('!1', { title: 'a draft MR', draft: true }),
  row('gh#2', { kind: 'change', title: 'a draft PR', draft: true }),
  row('!3', { title: 'a ready MR' }),
  row('#4', { title: 'an issue' }),
])
const refs = (choice: Record<string, string[]>) => sift(rows, siftingOf({ ...SHOW_ALL, ...choice })).map((one) => one.ref)

describe('the Draft filter', () => {
  test('offered in Show only, counted, for PRs and MRs alike', () => {
    const only = offer(rows, true)!.find((group) => group.id === KEHIKKO)!
    expect(only.options.map((o) => o.label)).toContain('Drafts 2')
    expect(only.options.map((o) => o.label)).toContain('Not drafts 2')
  })

  test('both, by default: nothing hidden', () => {
    expect(refs({})).toEqual(['!1', 'gh#2', '!3', '#4'])
  })

  test('drafts only, and not drafts', () => {
    expect(refs({ [KEHIKKO]: [DRAFT_ONLY] })).toEqual(['!1', 'gh#2'])
    expect(refs({ [KEHIKKO]: [NOT_DRAFT] })).toEqual(['!3', '#4'])
  })

  test('both switches on is both, as for every other pair in Show only', () => {
    expect(refs({ [KEHIKKO]: [DRAFT_ONLY, NOT_DRAFT] })).toHaveLength(4)
  })

  test('the heading says what it narrows by', () => {
    expect(siftingOf({ [KEHIKKO]: [DRAFT_ONLY] }).only).toContain('drafts')
    expect(siftingOf({ [KEHIKKO]: [NOT_DRAFT] }).only).toContain('not drafts')
  })
})

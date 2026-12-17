import { afterEach, describe, expect, test } from 'bun:test'
import { cleanup, render } from '@testing-library/react'
import { filterGroupSchema, type MyRole } from 'kehikot-module-protocol'

import { collect } from '@/live/collect.ts'
import { footerItems } from '@/live/footer.ts'
import { cutoffOf, spanIn } from '@/live/only.ts'
import { roleRefs } from '@/live/roles.ts'
import {
  ASSIGNEE,
  MY_CHANGES,
  EVERYTHING,
  HIDE,
  KEHIKKO,
  PICKED,
  REVIEWER,
  SCOPE,
  ALL,
  narrowing,
  offer,
  sift,
  siftingOf,
} from '@/live/sift.ts'
import { Heading } from '@/view/heading.tsx'
import { row } from './fixtures.ts'

/**
 * "Show only" (Jalez/kehikko#783): updated within a span, and my role, as
 * switches beside the kehikko pick that combine with each other and with every
 * other group. The times and roles are the host's reading's; nothing is asked.
 */

afterEach(cleanup)

const NOW = Date.parse('2026-12-11T12:00:00Z')
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString()

const roled = (ref: string, myRoles: MyRole[] | undefined, more: Record<string, unknown> = {}) =>
  row(ref, { ...(myRoles ? { myRoles } : {}), ...more })

/* Changes and issues, each with a role and a last-moved time. */
const rows = collect([
  roled('gh#1', ['reviewer-asked'], { kind: 'change', updatedAt: ago(20) }),
  roled('gh#2', ['reviewer-done', 'author'], { kind: 'change', updatedAt: ago(60 * 24 * 3), lastPushAt: ago(120) }),
  roled('gh#3', ['reviewer-asked'], { kind: 'change', updatedAt: ago(60 * 9) }),
  roled('gh#4', ['assignee'], { updatedAt: ago(45) }),
  roled('gh#5', [], { updatedAt: ago(5) }),
  roled('gh#6', ['reviewer-asked'], { kind: 'change', state: 'closed', updatedAt: ago(30 * 60 * 24) }),
  roled('gh#7', ['assignee'], {
    updatedAt: ago(60 * 24 * 2),
    lastActivity: { login: 'mona', at: ago(200), kind: 'comment', mine: false },
  }),
])
const canvas = { roles: roleRefs(rows), now: NOW }
const shown = (chosen: Record<string, string | string[]>, more: Record<string, unknown> = {}) =>
  /* In number order: `collect` orders by recency, and the order is not what is under test. */
  sift(rows, siftingOf(chosen, { ...canvas, ...more }))
    .map((one) => one.ref)
    .sort((a, b) => Number(a.slice(3)) - Number(b.slice(3)))

describe('done when', () => {
  test('an issue or MR list narrows to updated in the last 6 hours where I am a reviewer, and shows only those', () => {
    /* gh#1 updated 20 min ago, gh#2 pushed 2 h ago (its updatedAt is three days old), gh#3 was 9 h ago. */
    expect(shown({ [KEHIKKO]: [REVIEWER, 'updated-6h'] })).toEqual(['gh#1', 'gh#2'])
  })
})

describe('updated within', () => {
  test('each span narrows to rows whose latest activity is inside it', () => {
    expect(shown({ [KEHIKKO]: ['updated-30m'] })).toEqual(['gh#1', 'gh#5'])
    expect(shown({ [KEHIKKO]: ['updated-1h'] })).toEqual(['gh#1', 'gh#4', 'gh#5'])
    expect(shown({ [KEHIKKO]: ['updated-6h'] })).toEqual(['gh#1', 'gh#2', 'gh#4', 'gh#5', 'gh#7'])
  })

  test('the latest of updatedAt, the last activity and the last push is what counts', () => {
    expect(rows.find((one) => one.ref === 'gh#2')?.activeAt).toBe(ago(120))
    expect(rows.find((one) => one.ref === 'gh#7')?.activeAt).toBe(ago(200))
  })

  test('two spans on is the wider one', () => {
    expect(shown({ [KEHIKKO]: ['updated-30m', 'updated-6h'] })).toEqual(shown({ [KEHIKKO]: ['updated-6h'] }))
  })

  test('today is since local midnight', () => {
    const midnight = new Date(NOW)
    midnight.setHours(0, 0, 0, 0)
    expect(cutoffOf({ today: true }, NOW)).toBe(midnight.getTime())
  })

  test('a row the reading gives no time for is never counted as recent', () => {
    const undated = collect([row('gh#9', { updatedAt: null })])
    expect(undated[0]?.activeAt).toBeUndefined()
    expect(sift(undated, siftingOf({ [KEHIKKO]: ['updated-today'] }, { now: NOW }))).toEqual([])
  })

  test('a custom span is typed into the query, and narrows on top of the switches', () => {
    expect(spanIn('updated:90m')?.said).toBe('updated in 90 min')
    expect(spanIn('UPDATED:<2h')?.said).toBe('updated in 2 h')
    expect(spanIn('updated:3d')?.said).toBe('updated in 3 d')
    expect(spanIn('updated:today')?.said).toBe('updated today')
    expect(spanIn('updated:soon')).toBeNull()
    expect(spanIn('updated:0h')).toBeNull()
    expect(shown({ search: 'updated:50m' })).toEqual(['gh#1', 'gh#4', 'gh#5'])
    /* The span is not a word to match: the rest of the query still is. */
    expect(shown({ search: 'updated:50m number 4' })).toEqual(['gh#4'])
    expect(shown({ search: 'updated:10m', [KEHIKKO]: ['updated-6h'] })).toEqual(['gh#5'])
  })
})

describe('my role', () => {
  test('reviewer is asked or done; assignee is assigned', () => {
    expect(shown({ [KEHIKKO]: [REVIEWER] })).toEqual(['gh#1', 'gh#2', 'gh#3', 'gh#6'])
    expect(shown({ [KEHIKKO]: [ASSIGNEE] })).toEqual(['gh#4', 'gh#7'])
  })

  test('my changes is the changes I opened, and narrows with the rest (#89)', () => {
    expect(shown({ [KEHIKKO]: [MY_CHANGES] })).toEqual(['gh#2'])
    expect(shown({ [KEHIKKO]: [MY_CHANGES, 'updated-1h'] })).toEqual([])
    expect(siftingOf({ [KEHIKKO]: [MY_CHANGES] }, canvas).only).toEqual(['my changes'])
  })

  test('both is either role', () => {
    expect(shown({ [KEHIKKO]: [ASSIGNEE, REVIEWER] })).toEqual(['gh#1', 'gh#2', 'gh#3', 'gh#4', 'gh#6', 'gh#7'])
  })

  test('narrows nothing, and is not offered, while the reading does not say who I am', () => {
    const anon = collect([roled('gh#1', undefined)])
    const sifting = siftingOf({ [KEHIKKO]: [REVIEWER] }, { roles: roleRefs(anon), now: NOW })
    expect(sifting.mine).toBeNull()
    expect(narrowing(sifting)).toBe(false)
    const only = offer(anon, true, { roles: roleRefs(anon), now: NOW })!.find((group) => group.id === KEHIKKO)!
    expect(only.options.map((option) => option.id)).not.toContain(REVIEWER)
  })
})

describe('combined with every other group', () => {
  test('with the scope, the hidden facets, the query and the pick', () => {
    expect(shown({ [SCOPE]: 'epic', [KEHIKKO]: [REVIEWER] }, { epicRefs: ['gh#2', 'gh#3', 'gh#4'] })).toEqual(['gh#2', 'gh#3'])
    expect(shown({ [HIDE]: ['change:closed'], [KEHIKKO]: [REVIEWER] })).toEqual(['gh#1', 'gh#2', 'gh#3'])
    expect(shown({ [KEHIKKO]: [PICKED, REVIEWER, 'updated-6h'] }, { selection: ['gh#2', 'gh#4'] })).toEqual(['gh#2'])
  })

  test('nothing on is the resting state', () => {
    expect(siftingOf({}, { now: NOW })).toEqual(EVERYTHING)
    expect(siftingOf({ [SCOPE]: ALL, [KEHIKKO]: [] }, { now: NOW })).toEqual(EVERYTHING)
  })

  test('a pick stored before the group was switches still reads as the pick', () => {
    expect(siftingOf({ [KEHIKKO]: PICKED }, { selection: ['gh#1'] }).picked).toEqual(['gh#1'])
  })
})

describe('the offer', () => {
  test('one toggles group, the pick, the roles and the spans, counted over the reading', () => {
    const only = offer(rows, true, canvas)!.find((group) => group.id === KEHIKKO)!
    expect(filterGroupSchema.safeParse(only).success).toBe(true)
    expect(only).toMatchObject({ label: 'Show only', kind: 'toggles' })
    expect(only.options).toEqual([
      { id: PICKED, label: 'Picked here 0' },
      { id: MY_CHANGES, label: expect.stringMatching(/^My changes \d+$/) },
      { id: ASSIGNEE, label: 'I’m assignee 2' },
      { id: REVIEWER, label: 'I’m reviewer 4' },
      { id: 'updated-30m', label: 'Updated in 30 min 2' },
      { id: 'updated-1h', label: 'Updated in 1 h 3' },
      { id: 'updated-6h', label: 'Updated in 6 h 5' },
      { id: 'updated-today', label: expect.stringMatching(/^Updated today \d+$/) },
      { id: 'drafts', label: expect.stringMatching(/^Drafts \d+$/) },
      { id: 'not-drafts', label: expect.stringMatching(/^Not drafts \d+$/) },
    ])
  })

  test('still four groups, the protocol’s cap', () => {
    expect(offer(rows, true, canvas)!.map((group) => group.id)).toEqual([SCOPE, KEHIKKO, HIDE, 'search'])
  })
})

describe('the heading says what the switches narrow to', () => {
  test('after the scope, in the tooltip and the footer', () => {
    const sifting = siftingOf({ [KEHIKKO]: [REVIEWER, 'updated-6h'] }, canvas)
    expect(sifting.only).toEqual(['reviewer', 'updated in 6 h'])
    const { container } = render(
      <Heading project="/p/x" showing={2} total={7} scope="epic" also={sifting.only} at={null} now={NOW} />,
    )
    expect(container.querySelector('[data-heading="columns"]')?.getAttribute('title')).toContain(
      '2 of 7 shown · this epic · reviewer · updated in 6 h',
    )
    const items = footerItems({ project: '/p/x', showing: 2, total: 7, also: sifting.only })
    expect(items.some((item) => 'text' in item && item.text === 'reviewer · updated in 6 h')).toBe(true)
  })
})

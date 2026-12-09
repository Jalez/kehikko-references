import { describe, expect, test } from 'bun:test'
import { CONTENT_STEPS, planOfJourney, plansUnion, stepsListResult, type ContentChange } from 'kehikot-module-protocol'

import { epicStamp, isNews, namedBy } from '../src/wire/use-kehikot.ts'

/** What the open epic names, from a 2.21.0 host's `steps.list`: every steps provider's plan. */
describe('the refs an epic names, from every provider’s steps', () => {
  const journey = { slug: 'e', title: 'E', steps: [{ title: 'A', refs: ['#1', '#9'], roles: { '#9': 'prior-art' } }, { title: 'B', refs: ['#2'] }] }

  test('a step’s refs and its related ones, as a journey step’s refs were', () => {
    const union = stepsListResult.parse(plansUnion([{ module: 'kehikot.example', plan: planOfJourney(journey)! }]))
    expect(union.steps?.[0]).toMatchObject({ refs: ['#1'], related: ['#9'] })
    /* The same refs as the record's own steps named before 2.21.0, in the same order. */
    expect(namedBy(union, null)).toEqual(namedBy({ steps: journey.steps }, null))
    expect(namedBy(union, { umbrella: '#100' })).toEqual(['#1', '#9', '#2', '#100'])
  })

  test('two providers’ steps are both read', () => {
    const union = plansUnion([
      { module: 'kehikot.example', plan: planOfJourney(journey)! },
      { module: 'kehikot.planner', plan: { phases: [], steps: [{ id: 'x', title: 'X', body: '', refs: ['#7'], related: [], after: [], gates: [] }] } },
    ])
    expect(namedBy(union, null)).toEqual(['#1', '#9', '#2', '#7'])
  })

  test('the epic’s stamp moves on a CONTENT_STEPS change, as on every source the host announces, and not on another epic’s', () => {
    const at = '2026-10-26T10:00:00.000Z'
    expect(epicStamp([{ source: CONTENT_STEPS, epic: 'e', at }], 'e')).not.toBe(epicStamp([], 'e'))
    expect(epicStamp([{ source: CONTENT_STEPS, epic: 'other', at }], 'e')).toBe(epicStamp([], 'e'))
  })
})

/*
 * The host keeps the last change per (source, epic), its newest 64, and drops the oldest. Other
 * epics' news pushed the open epic's changes out one at a time, and each drop moved the stamp and
 * re-asked `steps.list` and `epic.get` though nothing in the epic had changed.
 */
describe('the open epic is asked again on its news, never on a drop', () => {
  const host = () => {
    const kept = new Map<string, ContentChange>()
    let clock = Date.parse('2026-12-09T10:00:00.000Z')
    return {
      said(source: string, epic: string | null) {
        const at = new Date((clock += 1000)).toISOString()
        kept.delete(`${source} ${epic}`)
        kept.set(`${source} ${epic}`, { source, epic, at })
        const list = [...kept.values()].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
        for (const gone of list.slice(64)) kept.delete(`${gone.source} ${gone.epic}`)
      },
      list: (): ContentChange[] => [...kept.values()],
    }
  }

  test('20 rounds of the epic’s changes being pushed out by other epics’ news ask only for the 20 changes', () => {
    const h = host()
    let last = epicStamp(h.list(), 'e')
    let asked = 0
    /* As the page does it: compare with the stamp it last acted on, ask on news. */
    const look = () => {
      const now = epicStamp(h.list(), 'e')
      if (now !== last && isNews(now, last)) asked += 1
      last = now
    }
    for (let round = 0; round < 20; round++) {
      /* A real change to the epic: its plan, and the host's own record of it, at once. */
      h.said(CONTENT_STEPS, 'e')
      h.said('host', 'e')
      look()
      expect(asked).toBe(round + 1)
      /* Agents at work on other epics, until neither of the epic's changes is left. */
      for (let i = 0; i < 64; i++) {
        h.said('kehikot.claude', `other-${round}-${i}`)
        look()
      }
      expect(h.list().some((one) => one.epic === 'e')).toBe(false)
      expect(asked).toBe(round + 1)
    }
  })

  test('two changes heard at one instant are two', () => {
    const at = '2026-12-09T10:00:00.000Z'
    const one = { source: CONTENT_STEPS, epic: 'e', at }
    expect(epicStamp([one, { source: 'host', epic: 'e', at }], 'e')).not.toBe(epicStamp([one], 'e'))
  })

  test('none left for the epic is not news; a change after it is', () => {
    const stamp = epicStamp([{ source: CONTENT_STEPS, epic: 'e', at: '2026-12-09T10:00:00.000Z' }], 'e')
    expect(isNews('', stamp)).toBe(false)
    expect(isNews(stamp, '')).toBe(true)
    expect(isNews(stamp, stamp)).toBe(false)
  })
})

import { describe, expect, test } from 'bun:test'
import { LIMITS } from 'kehikot-module-protocol'

import { batchNote, batchNoun, batchOf, batchRefs, spaceOptions } from '@/live/batch.ts'
import { FOOTER, footerItems, footerPressed } from '@/live/footer.ts'

/** Move to a space and Don't track on many at once (#792; protocol 2.172.0). */

describe('what an act names', () => {
  const shown = Array.from({ length: 40 }, (_, i) => ({ ref: `!${i + 1}` }))
  test('every row shown when nothing is selected, past the selection’s 32; the selected rows when some are', () => {
    expect(batchRefs(shown, [])).toHaveLength(40)
    expect(batchRefs(shown, [{ ref: '!3' }, { ref: '!3' }, { ref: '!7' }])).toEqual(['!3', '!7'])
    expect(batchRefs(Array.from({ length: LIMITS.BATCH_REFS + 5 }, (_, i) => ({ ref: `#${i + 1}` })), [])).toHaveLength(LIMITS.BATCH_REFS)
    expect(batchNoun(40, 0)).toBe('all 40 shown')
    expect(batchNoun(1, 0)).toBe('the one shown')
    expect(batchNoun(40, 2)).toBe('2 selected')
  })

  test('the spaces: each epic, then its parts', () => {
    expect(spaceOptions({ open: null, epics: [{ slug: 'auth', title: 'Auth', refs: [], parts: [{ id: 'login', heading: 'Login', refs: [] }, { id: '', heading: 'x', refs: [] }] }] })).toEqual([
      { id: 'auth', epic: 'auth', parts: [], label: 'Auth' },
      { id: 'auth/login', epic: 'auth', parts: ['login'], label: 'Auth › Login' },
    ])
    expect(spaceOptions(null)).toEqual([])
  })
})

describe('what the page says after', () => {
  test('what it did, what it left, and the act to undo', () => {
    const note = batchNote(batchOf({ ok: true, data: { outcome: 'done', changed: 2, act: { module: 'kehikko.batches', id: 'batch:1' }, said: 'Moved 2 references to Auth', left: [{ ref: '!9', why: 'Billing names it in its own plan.' }] } }))
    expect(note).toEqual({ said: 'Moved 2 references to Auth. 1 reference left as it was: !9 (Billing names it in its own plan).', act: { module: 'kehikko.batches', id: 'batch:1' } })
  })
  test('a refusal or an unreadable answer: why, and nothing to undo', () => {
    expect(batchNote(batchOf({ ok: false, why: 'Nothing is framing this page.' }))).toEqual({ said: 'Nothing was done: Nothing is framing this page.', act: null })
    expect(batchNote(batchOf({ ok: true, data: { nope: true } })).act).toBeNull()
  })
})

describe('the footer', () => {
  test('Move to with the spaces and Don’t track, and their presses', async () => {
    const items = footerItems({ project: '/p', showing: 40, total: 90 }, null, { batch: { noun: 'all 40 shown', spaces: [{ id: 'auth', label: 'Auth' }] } })
    expect(items.find((one) => one.id === FOOTER.moveTo)).toMatchObject({ kind: 'go', options: [{ id: 'auth', label: 'Auth' }] })
    expect(items.find((one) => one.id === FOOTER.untrack)).toMatchObject({ kind: 'run', label: 'Don’t track' })
    const reading = footerItems({ project: '/p', showing: 40, total: 90 }, null, { batch: { noun: 'all 40 shown', spaces: null } })
    expect(reading.some((one) => one.id === FOOTER.moveTo)).toBe(false)
    const did: string[] = []
    const acts = { copied: () => {}, clear: () => {}, setChoice: () => {}, goToEpic: async () => true, moveTo: (id: string) => void did.push(`move ${id}`), untrack: () => void did.push('untrack') }
    await footerPressed(FOOTER.moveTo, 'auth', acts)
    await footerPressed(FOOTER.untrack, undefined, acts)
    expect(await footerPressed(FOOTER.moveTo, 3, acts)).toBe('Pick a space to move them to.')
    expect(did).toEqual(['move auth', 'untrack'])
  })
})

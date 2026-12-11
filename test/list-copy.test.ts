import { describe, expect, test } from 'bun:test'
import { LIMITS } from 'kehikot-module-protocol'

import { collect } from '@/live/collect.ts'
import type { EpicsReading } from '@/live/epics.ts'
import { FOOTER, footerItems, footerPressed } from '@/live/footer.ts'
import { NO_SPACE, forgeRef, groupBySpace, listBySpace, listPayload } from '@/live/list-copy.ts'
import { allShown } from '@/live/select-all.ts'
import { row } from './fixtures.ts'

/** Jalez/kehikko#792: select all shown, and copy as a list by space. */

const rows = collect([
  row('!12', { title: 'Wire the store', links: [{ ref: '#3', relation: 'closes' }] }),
  row('!13', { title: 'Part of the cache', contributes: ['#4'] }),
  row('gh#41', { kind: 'change', title: 'A GitHub one', url: 'https://github.com/o/r/pull/41' }),
  row('!14', { title: 'Nowhere' }),
])
const reading: EpicsReading = {
  open: null,
  epics: [
    { slug: 'store', title: 'The store', refs: ['#3', 'gh#41'], parts: [] },
    { slug: 'empty', title: 'Nothing', refs: ['#99'], parts: [] },
    { slug: 'cache', title: '  Caching\n  layer ', refs: ['#4', 'gh#41'], parts: [] },
  ],
}
const refsOf = (groups: ReturnType<typeof groupBySpace>) => groups.map((g) => [g.title, g.rows.map((one) => one.ref)])

describe('grouping', () => {
  test('a heading per space in the project’s order, rows in the list’s order, the rest last', () => {
    expect(refsOf(groupBySpace(rows, reading))).toEqual([
      ['The store', ['!12', 'gh#41']],
      ['Caching layer', ['!13', 'gh#41']],
      [NO_SPACE, ['!14']],
    ])
  })

  test('a change is in the space that names the issue it closes or is part of; a space with none has no heading', () => {
    const titles = groupBySpace(rows, reading).map((g) => g.title)
    expect(titles).not.toContain('Nothing')
  })

  test('with no reading there are no headings', () => {
    expect(refsOf(groupBySpace(rows, null))).toEqual([[null, ['!12', '!13', 'gh#41', '!14']]])
    expect(listBySpace(rows.slice(0, 1), null).plain).toBe(`- [!12](${rows[0]!.url}) Wire the store`)
    expect(groupBySpace([], null)).toEqual([])
  })
})

describe('links', () => {
  test('GitLab keeps its spelling; GitHub is #id', () => {
    expect(forgeRef({ ref: '!12', origin: 'gitlab' })).toBe('!12')
    expect(forgeRef({ ref: '#3', origin: 'gitlab' })).toBe('#3')
    expect(forgeRef({ ref: 'gh#41', origin: 'github' })).toBe('#41')
    expect(forgeRef({ ref: 'gh:owner/repo#7', origin: 'github' })).toBe('#7')
  })

  test('Markdown lines are [ref](url) title; the html has the same as links, with the text escaped', () => {
    const payload = listPayload([{ title: 'A <b>space</b>', rows: [{ ref: 'gh#41', origin: 'github', url: 'https://x.test/a(1)', title: 'Say <i>hi</i>' }] }])
    expect(payload.plain).toBe('### A <b>space</b>\n\n- [#41](https://x.test/a%281%29) Say <i>hi</i>')
    expect(payload.html).toBe('<h3>A &lt;b&gt;space&lt;/b&gt;</h3><ul><li><a href="https://x.test/a(1)">#41</a> Say &lt;i&gt;hi&lt;/i&gt;</li></ul>')
  })

  test('a row with no address is its ref, never a made-up link', () => {
    expect(listPayload([{ title: null, rows: [{ ref: '!9', url: null, title: 't' }] }]).plain).toBe('- !9 t')
  })
})

describe('select all shown', () => {
  test('adds what is shown to what is selected, keeping what was', () => {
    expect(allShown(['#elsewhere', '!13'], rows)).toEqual({ refs: ['#elsewhere', '!13', '!12', 'gh#41', '!14'], refused: null })
  })

  test('nothing to offer when everything shown is selected', () => {
    expect(allShown(rows.map((one) => one.ref), rows)).toBeNull()
  })

  test('refused, with the reason, past what a selection holds', () => {
    const many = Array.from({ length: LIMITS.REFS + 1 }, (_, i) => ({ ref: `#${i + 1}` }))
    expect(allShown([], many)?.refused).toContain(`At most ${LIMITS.REFS}`)
  })
})

describe('the footer: Copy list of everything shown', () => {
  const facts = { project: '/p/x', showing: 40, total: 90 }
  test('offered with the host carrying the text, waiting while the spaces are read, and its press said', async () => {
    const ready = footerItems(facts, null, { copyShown: { shown: 40, copied: null, list: { plain: '- !1 a' } } })
    expect(ready.find((item) => item.id === FOOTER.copyShown)).toMatchObject({ kind: 'run', label: 'Copy list', copy: { plain: '- !1 a' } })
    const reading = footerItems(facts, null, { copyShown: { shown: 40, copied: null, list: null } })
    expect(reading.find((item) => item.id === FOOTER.copyShown)).toMatchObject({ disabled: 'Reading the spaces the references are in.' })
    let said = 0
    const acts = { copied: () => {}, clear: () => {}, setStack: () => {}, goToEpic: async () => true, shownCopied: () => void (said += 1) }
    expect(await footerPressed(FOOTER.copyShown, undefined, acts)).toBeTruthy()
    await footerPressed(FOOTER.copyShown, undefined, acts, 'copy')
    expect(said).toBe(1)
  })
})

describe('the footer', () => {
  const facts = { project: '/p/x', showing: 3, total: 9 }

  test('Select all while something shown is not selected; Copy list with the selection', async () => {
    const none = footerItems(facts, null, { selectAll: { shown: 3, refused: null } })
    expect(none.find((item) => item.id === FOOTER.selectAll)).toMatchObject({ kind: 'run', label: 'Select all' })
    const some = footerItems(facts, { count: 2, openable: 2, copied: null, epics: null, list: { plain: '- !1 a' } })
    expect(some.find((item) => item.id === FOOTER.copyList)).toMatchObject({ copy: { plain: '- !1 a' } })
    const reading = footerItems(facts, { count: 2, openable: 2, copied: null, epics: null, list: { plain: '- !1 a' }, listReading: true })
    expect(reading.find((item) => item.id === FOOTER.copyList)).toMatchObject({ disabled: 'Reading the spaces the references are in.' })
    let selected = 0
    const kinds: string[] = []
    const acts = { copied: (kind: string) => void kinds.push(kind), clear: () => {}, setStack: () => {}, goToEpic: async () => true, selectAll: () => void (selected += 1) }
    await footerPressed(FOOTER.selectAll, undefined, acts)
    await footerPressed(FOOTER.copyList, undefined, acts, 'copy')
    expect(selected).toBe(1)
    expect(kinds).toEqual(['list'])
  })
})

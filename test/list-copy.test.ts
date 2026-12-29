import { describe, expect, test } from 'bun:test'
import { LIMITS } from 'kehikot-module-protocol'

import { collect } from '@/live/collect.ts'
import type { EpicsReading } from '@/live/epics.ts'
import { NO_SPACE, groupBySpace } from '@/live/list-copy.ts'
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



describe('child headings', () => {
  const space = (path: string, ...refs: string[]) => ({ ids: path.split('/'), names: path.split('/'), refs })
  const tree: EpicsReading = {
    open: null, epics: [],
    spaces: [
      space('Shop'), space('Shop/Cart', '#7'), space('Shop/Cart/Pay'),
      space('Shop/Cart/Pay/Card', 'gh#41'), space('Shop/Cart/Pay/Cash', 'gh#41'),
      space('Shop/Cart/Ship', 'gh#41'), space('Mail', 'gh#41'),
    ],
  }
  const items = collect([row('gh#41', { kind: 'change' }), row('#7'), row('#99')])

  test('one PR in two deep paths appears once per branch, in input order', () => {
    const groups = groupBySpace(items, tree)
    expect(groups[0]?.rows[0]?.spaces).toEqual([
      'Shop › Cart › Pay › Card', 'Shop › Cart › Pay › Cash', 'Shop › Cart › Ship', 'Mail',
    ])
    expect(refsOf(groups)).toEqual([
      ['Shop', ['gh#41', '#7']], ['Mail', ['gh#41']], [NO_SPACE, ['#99']],
    ])
    expect(refsOf(groupBySpace(items, { ...tree, currentPath: ['Shop', 'Cart'] }))).toEqual([
      ['Shop › Cart', ['#7']], ['Shop › Cart › Pay', ['gh#41']],
      ['Shop › Cart › Ship', ['gh#41']], ['Mail', ['gh#41']], [NO_SPACE, ['#99']],
    ])
  })

  test('aliases count once while other repositories and kinds stay separate', () => {
    const refs = ['gh#41', 'gh:example/repo#41', 'gh:other/repo#41']
    const changes = collect(refs.map((ref) => row(ref, { kind: 'change' })))
    const issue = collect([row('gh#41', { kind: 'issue' })])
    const groups = groupBySpace([...changes, ...issue], { ...tree, spaces: [space('Shop', ...refs)] })
    expect(refsOf(groups)).toEqual([['Shop', ['gh#41', 'gh:other/repo#41', 'gh#41']]])
  })
})

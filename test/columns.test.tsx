import { afterEach, describe, expect, test } from 'bun:test'
import { cleanup, fireEvent, render } from '@testing-library/react'

import { collect } from '@/live/collect.ts'
import { KEPT, LIST_CONTAINER, TITLE, TITLE_FROM, TITLE_HIDDEN_UNDER, aloneLayout, markColumns, marksWidth, needsOf, rowLayout, titleKeeps, titleRoom, type TextColumn } from '@/live/columns.ts'
import { fitLook } from '@/live/fit.ts'
import { titleSaid, untitled } from '@/live/title.ts'
import { ReferenceList } from '@/view/reference-list.tsx'
import { row } from './fixtures.ts'

/**
 * One row grammar: whatever the reading holds for a row, its columns are the
 * list's. Held by working out every cell's x from what is really drawn — the
 * grids' own templates and the marks' own widths — since happy-dom does no
 * layout. A browser measured the same list; see the pull request.
 */

afterEach(cleanup)

const act = { login: 'jalez', at: '2026-08-27T08:00:00Z', kind: 'state', mine: true }
const pr = { kind: 'change', author: 'Jalez' }

/** The shapes a list really holds side by side. */
const MIXED = collect([
  row('gh#241', { state: 'closed', stateReason: 'COMPLETED', title: 'Session notes list kehikko-bound conversations twice', links: [{ ref: 'gh#244', relation: 'closed-by' }] }),
  row('gh#244', { ...pr, state: 'merged', title: 'List each conversation once', lastActivity: act, links: [{ ref: 'gh#241', relation: 'closes' }], pipeline: 'success' }),
  row('gh#235', { ...pr, state: 'merged', title: 'Keep the worktree list in step', lastActivity: act }),
  row('gh#246', {
    ...pr,
    draft: true,
    title: 'Read the trackers of every project in one pass, and say which source failed and when it will be asked again',
    labels: ['area::trackers', 'importance::P1'],
    links: [{ ref: 'gh#242', relation: 'closes' }, { ref: 'gh#7', relation: 'closes' }],
    pipeline: 'running',
    assignees: ['ada', 'bob', 'cat', 'dan'],
    reviewers: [{ login: 'mona', state: 'requested' }, { login: 'nina', state: 'changes' }],
    myRoles: ['author'],
    lastActivity: { login: 'nina', at: '2026-08-27T09:00:00Z', kind: 'review', mine: false, verdict: 'changes' },
  }),
  row('gh#1234', { ...pr, title: 'Split the store', stack: { above: ['gh#1235'] }, baseBranch: 'main', headBranch: 'a' }),
  row('gh#1235', { ...pr, title: 'Move the readers', stack: { below: 'gh#1234', above: [] }, baseBranch: 'a', headBranch: 'b' }),
  row('gh#230', { ...pr, state: 'merged', title: '', lastActivity: act }),
  row('gh#7', { title: 'Short one', updatedAt: undefined }),
  row('gh:other/repository#41', { title: 'Somewhere else' }),
  { ref: 'gh#99' },
])

const WIDTHS = [200, 240, 280, 320, 384, 480, 560, 624, 700, 800, 1000, 1200, 1400, 2000]

function drawn(rows: ReturnType<typeof collect>, width?: number, fresh: string[] = []) {
  const { container } = render(
    <ReferenceList rows={rows} landedOn={null} selection={[]} onPick={() => {}} onToggle={() => {}} width={width} fresh={new Set(fresh)} />,
  )
  return [...container.querySelectorAll('li[data-ref]')] as HTMLElement[]
}

const px = (text: string) => Number.parseFloat(text)

/** A template's tracks in pixels, the one flexible track taking what is left; `ch` at the mono font's width. */
function tracks(template: string, gap: number, room: number): number[] {
  const parts = template.match(/minmax\([^)]*\)|\S+/g)!
  const fixed = parts.map((one) => (one.startsWith('minmax') ? null : one.endsWith('ch') ? px(one) * 7.25 : px(one)))
  const left = room - fixed.reduce<number>((sum, one) => sum + (one ?? 0), 0) - gap * (parts.length - 1)
  return fixed.map((one) => one ?? left)
}

/** Every drawn cell's x and width, by name, from what the row itself says: its grids, its gaps, its marks' widths. */
function geometry(li: HTMLElement, width: number): Record<string, [number, number]> {
  const gap = px(li.style.columnGap)
  const outer = tracks(li.style.gridTemplateColumns, gap, width)
  const starts = outer.map((_, i) => outer.slice(0, i).reduce((sum, one) => sum + one + gap, 0))
  const stacked = li.dataset.lines === '2'
  const out: Record<string, [number, number]> = {}
  const button = li.querySelector('button:not([role="checkbox"])') as HTMLElement
  const pad = button.className.split(/\s+/).includes('px-1') ? 4 : 2
  const wide = stacked ? outer[1]! + gap + outer[2]! : outer[1]!
  const inner = tracks(button.style.gridTemplateColumns, px(button.style.columnGap), wide - pad * 2)
  let x = starts[1]! + pad
  const names = [...button.children].map((c, i) => (i === 0 ? 'ref' : i === 1 ? 'title' : (c as HTMLElement).dataset.cell!))
  expect(names).toHaveLength(inner.length)
  names.forEach((name, i) => {
    out[name] = [x, inner[i]!]
    x += inner[i]! + px(button.style.columnGap)
  })
  const cells = [...li.children] as HTMLElement[]
  /* The grid's cells in its columns, in order; a relation only read aloud is no grid cell. */
  const placed = cells.filter((c) => !c.className.split(/\s+/).includes('sr-only'))
  const cluster = li.querySelector('[data-markers]') as HTMLElement
  const at = (el: HTMLElement) => (stacked ? { relation: 1, markers: 2 }[el === cluster ? 'markers' : 'relation']! : placed.indexOf(el))
  const relation = li.querySelector('[data-relation]') as HTMLElement
  if (placed.includes(relation)) out.relation = [starts[at(relation)]!, outer[at(relation)]!]
  const column = at(cluster)
  const marksGap = px(cluster.style.gap)
  let mark = starts[column]!
  const boxes = [...cluster.children] as HTMLElement[]
  for (const box of boxes) {
    const name = (box.dataset.marker ?? box.dataset.slot!).replace(/^new-activity$/, 'activity').split('-')[0]!
    const classes = box.className.split(/\s+/)
    const w = box.style.width ? px(box.style.width) : classes.includes('-ml-1') ? 16 : classes.includes('w-5') ? 20 : 24
    out[`mark:${name}`] = [mark, w]
    mark += w + marksGap
  }
  /* The cluster is exactly its column. */
  expect(Math.round(mark - marksGap - starts[column]!)).toBe(Math.round(outer[column]!))
  if (li.querySelector('[data-copy]')) out.copy = [starts.at(-1)!, outer.at(-1)!]
  return out
}

describe('every row of a list is on the same columns, whatever it holds', () => {
  test.each(WIDTHS)('at %ipx every cell of every row is at the same x and as wide', (width) => {
    const all = drawn(MIXED, width, ['gh#246']).map((li) => geometry(li, width))
    expect(all).toHaveLength(10)
    for (const one of all) expect(one).toEqual(all[0]!)
  })

  test('unmeasured too: the same cells, the same templates', () => {
    const lis = drawn(MIXED)
    expect(new Set(lis.map((li) => li.style.gridTemplateColumns)).size).toBe(1)
    expect(new Set(lis.map((li) => (li.querySelector('button:not([role="checkbox"])') as HTMLElement).style.gridTemplateColumns)).size).toBe(1)
  })

  test('a relation on one row, and no relation on the next, leave both the same title — the row it was reported with', () => {
    const short = MIXED.filter((one) => one.ref.length < 8)
    const [a, b] = ['gh#241', 'gh#235'].map((ref) => geometry(drawn(short, 760).find((li) => li.dataset.ref === ref)!, 760))
    expect(a!.relation).toBeDefined()
    expect(a!.relation).toEqual(b!.relation!)
    expect(a!.ref).toEqual(b!.ref!)
    expect(a!.title).toEqual(b!.title!)
    expect(a!.title![1]).toBeGreaterThanOrEqual(TITLE.keeps)
  })

  test('every row is one line, or every row is two', () => {
    for (const width of WIDTHS) {
      expect(new Set(drawn(MIXED, width).map((li) => li.dataset.lines)).size).toBe(1)
      cleanup()
    }
    /* Two lines only where the title is drawn and has no room beside the marks; under 24rem there is no title on the line. */
    expect(drawn(MIXED, 384)[0]!.dataset.lines).toBe('2')
    cleanup()
    for (const width of [200, 280, 320, 380, 480]) {
      expect(drawn(MIXED, width)[0]!.dataset.lines).toBe('1')
      cleanup()
    }
  })

  test('pressing a bell moves nothing: its column stays while some row has somebody else’s activity', () => {
    const before = geometry(drawn(MIXED, 700, ['gh#246'])[0]!, 700)
    cleanup()
    expect(geometry(drawn(MIXED, 700, [])[0]!, 700)).toEqual(before)
  })

  test('no row sizes itself: no container query of its own and no flex in what lays its columns out', () => {
    const lis = [...drawn(MIXED, 320), ...drawn(MIXED, 700), ...drawn(MIXED, 1400)]
    /* The relation is a drawn column at 1400, read aloud at 700. */
    expect(new Set(lis.map((li) => li.querySelector('[data-relation]')!.className.includes('sr-only')))).toEqual(new Set([true, false]))
    for (const li of lis) {
      for (const el of [li, ...li.querySelectorAll<HTMLElement>('*')]) {
        /* The one query a row carries is the LIST's (`@container/list`, on the <ul>): the title, the same on every row. */
        for (const one of el.className.toString().split(/\s+/).filter((c) => c !== TITLE_HIDDEN_UNDER)) expect(one).not.toMatch(/^@|not-sr-only/)
      }
    }
  })
})

describe('the title wins the width', () => {
  test('from 24rem it is drawn on every row, never the activity in its place, and keeps what it is owed', () => {
    for (const width of WIDTHS) {
      for (const li of drawn(MIXED, width)) {
        const title = li.querySelector('[data-title]') as HTMLElement
        expect(title.textContent).not.toBe('')
        expect(title.textContent).not.toMatch(/merged it|ago/)
        /* Narrower, the list's container query takes it off the screen (the next test). */
        if (width < TITLE_FROM) continue
        const at = geometry(li, width)
        expect(at.title![1]).toBeGreaterThanOrEqual(TITLE.least)
        if (Object.keys(at).some((name) => (KEPT as readonly string[]).includes(name)) && li.dataset.lines === '1') {
          expect(at.title![1]).toBeGreaterThanOrEqual(titleKeeps(width) - 1)
        }
      }
      cleanup()
    }
  })

  test('under 24rem every row is one line of the identifier and the state; the title is spoken and in a tooltip', () => {
    for (const width of [200, 280, 320, 380, TITLE_FROM - 1]) {
      const layout = rowLayout(width, needsOf(MIXED))
      expect(layout).toMatchObject({ titled: false, stacked: false, copy: false, height: 36 })
      expect([...layout.columns]).toEqual([])
      /* The state and, where a row of the list has one, the pipeline: no stack, faces or bell. */
      expect(layout.marks).toMatchObject({ stack: 0, assigned: 0, review: 0, bell: 0 })
      const lis = drawn(MIXED, width, ['gh#246'])
      for (const li of lis) {
        expect(li.dataset.lines).toBe('1')
        expect(li.querySelector('[data-relation]')!.className).toBe('sr-only')
        expect([...li.querySelectorAll('[data-markers] > *')].map((m) => ((m as HTMLElement).dataset.marker ?? (m as HTMLElement).dataset.slot)!.split('-')[0])).toEqual(['state', 'pipeline'])
        const title = li.querySelector('[data-title]') as HTMLElement
        expect(title.className.split(/\s+/)).toContain(TITLE_HIDDEN_UNDER)
        /* The row button's own tooltip, not the row's over it. */
        expect(li.querySelector('button:not([role="checkbox"])')!.getAttribute('title')).toBe('')
      }
      /* Every row on the same columns still. */
      const all = lis.map((li) => geometry(li, width))
      for (const one of all) expect(one).toEqual(all[0]!)
      cleanup()
    }
    /* A fresh row's bold title is not on the line: its identifier is bold instead. */
    const fresh = drawn(MIXED, 280, ['gh#246']).find((li) => li.dataset.ref === 'gh#246')!
    expect(fresh.querySelector('[data-ref-text]')!.className.split(/\s+/)).toContain('font-semibold')
  })

  test('the query and the number are one boundary, asked of the list', () => {
    expect(TITLE_HIDDEN_UNDER).toBe(`@max-[${TITLE_FROM / 16}rem]/list:sr-only`)
    expect(LIST_CONTAINER).toBe('@container/list')
    const { container } = render(<ReferenceList rows={MIXED} landedOn={null} selection={[]} onPick={() => {}} onToggle={() => {}} width={700} />)
    expect(container.querySelector('ul[role="rowgroup"]')!.className.split(/\s+/)).toContain(LIST_CONTAINER)
    /* From 24rem the title is on the line and the button has no tooltip of its own. */
    expect(container.querySelector('ul[role="rowgroup"]')!.getAttribute('data-titled')).toBe('true')
    expect(container.querySelector('li[data-ref] button:not([role="checkbox"])')!.hasAttribute('title')).toBe(false)
  })

  test('the columns go in one stated order, by width alone: labels, date, role, activity, people, relation', () => {
    const needs = needsOf(MIXED)
    let last: TextColumn[] | null = null
    const gone: TextColumn[] = []
    for (let width = 2400; width >= 400; width -= 4) {
      const now = [...rowLayout(width, needs).columns]
      if (last) for (const one of last) if (!now.includes(one)) gone.push(one)
      /* Never one that went and came back. */
      if (last) expect(now.every((one) => last!.includes(one))).toBe(true)
      last = now
    }
    expect(gone).toEqual(['labels', 'day', 'role', 'activity', 'people', 'relation'])
  })

  test('the arithmetic is the layout: what titleRoom says is what the templates leave', () => {
    for (const width of [480, 700, 1000, 1400]) {
      const needs = needsOf(MIXED)
      const layout = rowLayout(width, needs)
      const at = geometry(drawn(MIXED, width)[0]!, width)
      expect(Math.abs(at.title![1] - titleRoom(width, needs, layout.look, layout.columns, layout.copy))).toBeLessThan(1)
      cleanup()
    }
  })
})

describe('a column nobody needs takes no room, and one somebody needs takes the same on every row', () => {
  test('plain issues: no stack, faces, pipeline or bell column anywhere', () => {
    const plain = collect([row('#1'), row('#2')])
    expect(needsOf(plain)).toMatchObject({ stack: 0, assigned: 0, review: 0, pipeline: false, bell: false })
    expect(marksWidth(markColumns(needsOf(plain), fitLook('wide')), 2)).toBe(24)
    for (const li of drawn(plain, 700)) expect([...(li.querySelector('[data-markers]')!.children)]).toHaveLength(1)
  })

  test('an empty slot is drawn where a row has no such mark', () => {
    const lis = drawn(MIXED, 700)
    const plain = lis.find((li) => li.dataset.ref === 'gh#7')!
    expect([...plain.querySelectorAll('[data-slot]')].map((s) => (s as HTMLElement).dataset.slot)).toEqual(expect.arrayContaining(['stack', 'assigned', 'review', 'pipeline', 'activity']))
  })

  test('a row on its own has every column, so nothing about it alone decides', () => {
    expect([...aloneLayout(MIXED.find((one) => one.ref === 'gh#7')!).columns].sort()).toEqual([...KEPT].sort())
  })
})

describe('the identifier’s column', () => {
  test('as wide as the longest in the list, so gh#7 and gh#1234 end at one x', () => {
    const rows = collect([row('gh#7'), row('gh#1234')])
    expect(rowLayout(700, needsOf(rows)).ref).toBe(7)
    const all = drawn(rows, 700)
    expect(new Set(all.map((li) => (li.querySelector('button:not([role="checkbox"])') as HTMLElement).style.gridTemplateColumns)).size).toBe(1)
    for (const li of all) expect((li.querySelector('[data-ref-text]') as HTMLElement).className.split(/\s+/)).toContain('justify-end')
  })

  test('a long one is capped and loses its repository, never its number', () => {
    expect(rowLayout(1400, needsOf(MIXED)).ref).toBe(16)
    expect(rowLayout(320, needsOf(MIXED)).ref).toBe(9)
    const li = drawn(MIXED, 320).find((one) => one.dataset.ref === 'gh:other/repository#41')!
    const [head, tail] = [...li.querySelectorAll('[data-ref-text] > span')] as HTMLElement[]
    expect([head!.textContent, tail!.textContent]).toEqual(['gh:other/repository', '#41'])
    expect(head!.className.split(/\s+/)).toContain('truncate')
    expect(tail!.className.split(/\s+/)).toContain('shrink-0')
    expect(li.querySelector('[data-ref-text]')!.textContent).toBe('gh:other/repository#41')
  })

  test('its column is in its own font’s characters', () => {
    const button = drawn(MIXED, 700)[0]!.querySelector('button:not([role="checkbox"])') as HTMLElement
    expect(button.style.gridTemplateColumns).toStartWith('16ch ')
    expect(button.className.split(/\s+/)).toEqual(expect.arrayContaining(['font-mono', 'text-xs']))
  })
})

describe('the relation, where it has no column', () => {
  test('is still read aloud, and is no grid cell', () => {
    const li = drawn(MIXED, 480).find((one) => one.dataset.ref === 'gh#241')!
    const cell = li.querySelector('[data-relation]') as HTMLElement
    expect(cell.textContent).toBe('Closed by gh#244')
    expect(cell.className).toBe('sr-only')
  })

  test('is on the second line where rows are two, while there is room to say it', () => {
    const tiny = drawn(MIXED, 200).find((one) => one.dataset.ref === 'gh#241')!
    expect((tiny.querySelector('[data-relation]') as HTMLElement).className).toBe('sr-only')
    cleanup()
    const li = drawn(MIXED, 384).find((one) => one.dataset.ref === 'gh#241')!
    expect(li.dataset.lines).toBe('2')
    const cell = li.querySelector('[data-relation]') as HTMLElement
    expect(cell.className.split(/\s+/)).toEqual(expect.arrayContaining(['row-start-2', 'col-start-2']))
  })
})

describe('a title the reading does not have', () => {
  test('is said by the reference, and which kind of nothing it is', () => {
    const base = { title: '', unreadable: false }
    expect(titleSaid({ ...base, ref: 'gh#230', kind: 'change', origin: 'github' })).toBe('Pull request gh#230, title not read')
    expect(titleSaid({ ...base, ref: '!23', kind: 'change', origin: 'gitlab' })).toBe('Merge request !23, title not read')
    expect(titleSaid({ ...base, ref: '#2', kind: 'issue', origin: 'gitlab', title: '  ' })).toBe('Issue #2, title not read')
    expect(titleSaid({ ...base, ref: 'gh#99', kind: 'issue', origin: 'github', unreadable: true })).toBe('gh#99, nothing read about it')
    expect(titleSaid({ ...base, ref: 'gh#1', kind: 'issue', origin: 'github', title: 'It' })).toBe('It')
  })

  test('which refs to ask the host to read: untitled ones it can read, each once', () => {
    const rows = [row('gh#1'), row('gh#2', { title: '' }), row('gh#2', { title: '' }), { ref: 'gh#3' }, { ref: 'not a reference' }, null, { title: '' }]
    expect(untitled(rows)).toEqual(['gh#2', 'gh#3'])
    expect(untitled(rows, new Set(['gh#2']))).toEqual(['gh#3'])
    expect(untitled(Array.from({ length: 300 }, (_, i) => ({ ref: `gh#${i + 1}` })))).toHaveLength(200)
  })
})

test('pressing a row and ticking it are what they were', () => {
  const picked: string[] = []
  const toggled: string[] = []
  const { container } = render(
    <ReferenceList rows={MIXED} landedOn={null} selection={['gh#7']} onPick={(ref) => picked.push(ref)} onToggle={(ref) => toggled.push(ref)} width={700} />,
  )
  const li = container.querySelector('li[data-ref="gh#235"]')!
  fireEvent.click(li.querySelector('button:not([role="checkbox"])')!)
  fireEvent.click(li.querySelector('[role="checkbox"]')!)
  expect([picked, toggled]).toEqual([['gh#235'], ['gh#235']])
  expect(container.querySelector('li[data-ref="gh#7"]')!.getAttribute('data-selected')).toBe('true')
  /* The order a keyboard goes in: the checkbox, the row, its marks, copy. */
  const stops = [...container.querySelector('li[data-ref="gh#246"]')!.querySelectorAll('button, [tabindex="0"], a')].map(
    (el) => el.getAttribute('role') === 'checkbox' ? 'check' : el.hasAttribute('data-copy') ? 'copy' : (el.getAttribute('data-marker') ?? 'row'),
  )
  expect(stops).toEqual(['check', 'row', 'assigned', 'review-changes', 'state-change-draft', 'pipeline-running', 'copy'])
})

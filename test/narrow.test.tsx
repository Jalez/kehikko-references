import { afterEach, describe, expect, test } from 'bun:test'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

import { collect } from '@/live/collect.ts'
import { TITLE_HIDDEN_UNDER } from '@/live/columns.ts'
import { ReferenceList } from '@/view/reference-list.tsx'
import { Heading, ageOf } from '@/view/heading.tsx'
import { SelectionMenu } from '@/view/selection-menu.tsx'
import { row } from './fixtures.ts'

const PROJECT = '/Users/somebody/Projects/kehikko'

/**
 * What a narrow container is allowed to take away, and what it is not.
 *
 * ## Why this file is assertions about class names, which is unusual
 *
 * Because the rule being kept is a rule about CSS, and the failure it guards
 * against is one nobody notices: a row drawn at four hundred pixels looks
 * finished, and the same row in a 220-pixel container on somebody's canvas had
 * twelve pixels of title. Nothing threw, nothing was missing from the document,
 * and the promise in `collect.ts` — every reference becomes exactly one row —
 * was technically kept by a row that could not be read.
 *
 * happy-dom does not do layout, so these tests cannot measure a title's width;
 * the browser probes that were run against a real container did that, and the
 * numbers are in this module's README. What a test CAN hold, and what breaks
 * quietly a year from now when somebody tidies a class list, is which pieces
 * are permitted to carry a hiding rule at all. Leaving the people column out of
 * a narrow list is the design (`columns.ts`). `hidden` anywhere near the identifier, the state or the
 * title is the bug.
 *
 * The other half is reachability. The drop order in `reference-row.tsx` argues
 * that what a narrow container hides is still reachable, and this asserts the
 * mechanism that makes that true rather than the intention: the row carries the
 * whole of itself as a `title`, including the pieces no width is showing.
 */

afterEach(cleanup)

const READING = [
  row('gh#131', {
    title: 'Until steps can be read from a module, a container is a picture of one',
    updatedAt: '2026-08-26T20:44:00Z',
    url: 'https://github.com/example/repo/issues/131',
    labels: ['area::modules', 'importance::P1'],
    assignees: ['ada lovelace'],
  }),
]

/**
 * The one element that carries a row's columns.
 *
 * It is the pressable middle of the row now rather than the row's only child:
 * the checkbox and the tracker link are siblings of it, and they are not part of
 * the layout these tests are about. It is the row's only direct child that is a
 * button — the checkbox is one too, and is nested inside a span for exactly the
 * padding reason given in `reference-row.tsx`, which is what makes `>` enough to
 * tell them apart.
 */
function rowLine(container: HTMLElement): HTMLElement {
  const line = container.querySelector('li[data-ref] button:not([role="checkbox"])')
  if (!(line instanceof HTMLElement)) throw new Error('the row drew nothing pressable inside its <li>')
  return line
}

/** The row itself, which is where the whole-row tooltip hangs. */
function rowBox(container: HTMLElement): HTMLElement {
  const li = container.querySelector('li[data-ref]')
  if (!(li instanceof HTMLElement)) throw new Error('no row was drawn at all')
  return li
}

describe('what a row may never stop showing: the identifier, the state and the title', () => {
  const two: ('identifier' | 'state')[] = ['identifier', 'state']

  /** Every class on the element and its ancestors inside the row. */
  const rulesUp = (found: HTMLElement, line: HTMLElement) => {
    const out: string[] = []
    for (let node: HTMLElement | null = found; node && node !== line.parentElement; node = node.parentElement) {
      out.push(...node.className.toString().split(/\s+/))
    }
    return out
  }

  test.each(two)('the %s carries no rule that hides it at any width', (which) => {
    const { container } = render(<ReferenceList rows={collect(READING)} landedOn={null} selection={[]} onPick={() => {}} onToggle={() => {}} />)
    const line = rowLine(container)
    const spans = [...line.querySelectorAll('span')]
    const identifier = spans.find((s) => s.textContent === 'gh#131')
    /* The state is a glyph beside the pipeline mark now, outside the pressable box. */
    const state = container.querySelector('li[data-ref] [data-marker^="state-"]') as HTMLElement | null
    const found = { identifier, state }[which]
    expect(found).toBeDefined()
    /* Walk up to the row itself: a hiding rule on any ancestor inside the row
       hides the child just as thoroughly as one on the child. */
    for (const rule of rulesUp(found!, line)) expect(rule).not.toMatch(/(^|:)(hidden|sr-only)$/)
  })

  test.each([200, 280, 380, 600])('the title at %ipx: truncated, never `hidden`, its whole in the row’s tooltip', (width) => {
    const { container } = render(<ReferenceList rows={collect(READING)} landedOn={null} selection={[]} onPick={() => {}} onToggle={() => {}} width={width} />)
    const title = rowLine(container).querySelector('[data-title]') as HTMLElement
    expect(title.textContent).toStartWith('Until steps')
    /* The one rule allowed near it: the LIST's container query under 24rem, which leaves it to a screen reader. */
    for (const rule of rulesUp(title, rowLine(container)).filter((one) => one !== TITLE_HIDDEN_UNDER)) expect(rule).not.toMatch(/(^|:)(hidden|sr-only)$/)
    expect(title.className.split(/\s+/)).toContain('truncate')
    expect(rowBox(container).getAttribute('title')).toContain('Until steps can be read from a module, a container is a picture of one')
    /* No second, spoken-only copy: the title is the button's accessible name at every width, after the identifier. */
    expect(container.querySelector('[data-title-spoken]')).toBeNull()
    expect(rowLine(container).textContent).toStartWith('gh#131 Until steps can be read from a module, a container is a picture of one')
  })

  test('under 24rem focusing the row shows its whole title in a tooltip; from 24rem the title is on the line and there is none', async () => {
    const { container } = render(<ReferenceList rows={collect(READING)} landedOn={null} selection={[]} onPick={() => {}} onToggle={() => {}} width={280} />)
    fireEvent.focus(rowLine(container))
    const tip = await screen.findByRole('tooltip')
    expect(tip.textContent).toBe('Until steps can be read from a module, a container is a picture of one')
    cleanup()
    const wide = render(<ReferenceList rows={collect(READING)} landedOn={null} selection={[]} onPick={() => {}} onToggle={() => {}} width={600} />)
    fireEvent.focus(rowLine(wide.container))
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  test('from 24rem the markers carry no rule that hides them (narrower, a row draws only its state: columns.test.tsx)', () => {
    const rows = collect([
      row('gh#131', { kind: 'change', assignees: ['ada'], reviewers: [{ login: 'mona', state: 'requested' }], lastActivity: { login: 'mona', at: '2026-08-27T08:00:00Z', kind: 'comment', mine: false } }),
    ])
    const { container } = render(<ReferenceList rows={rows} landedOn={null} selection={[]} onPick={() => {}} onToggle={() => {}} fresh={new Set(['gh#131'])} />)
    const cluster = container.querySelector('[data-markers]') as HTMLElement
    const marks = [...cluster.querySelectorAll('[data-marker]')] as HTMLElement[]
    /* Mona was asked and has commented: she has started (3.23.0). */
    expect(marks.map((m) => m.dataset.marker)).toEqual(['assigned', 'review-reviewing', 'state-change-open', 'new-activity'])
    for (const m of [cluster, ...marks]) expect(m.className).not.toMatch(/(^|\s|:)hidden(\s|$)/)
  })

  test('the row has no "⋯"; the copy button is dropped under 24rem and drawn from it', () => {
    const { container, rerender } = render(<ReferenceList rows={collect(READING)} landedOn={null} selection={[]} onPick={() => {}} onToggle={() => {}} width={384} />)
    const li = rowBox(container)
    expect(li.querySelector('[data-row-menu]')).toBeNull()
    expect(li.querySelector('[data-copy]')).not.toBeNull()
    /* No loose open link. */
    expect(li.querySelector('a[target="_blank"]')).toBeNull()
    rerender(<ReferenceList rows={collect(READING)} landedOn={null} selection={[]} onPick={() => {}} onToggle={() => {}} width={383} />)
    expect(rowBox(container).querySelector('[data-copy]')).toBeNull()
  })

  test('the row is one line at every width: no stacked layout left to fall back to', () => {
    const { container } = render(<ReferenceList rows={collect(READING)} landedOn={null} selection={[]} onPick={() => {}} onToggle={() => {}} />)
    const className = rowLine(container).className
    expect(className).toContain('h-9')
    expect(className).not.toContain('flex-col')
  })

  test('the width thresholds are the list’s own and never the viewport’s', () => {
    /* The container's width and the window's width are different numbers. A
       stray `sm:` here would make the row decide out of the wrong one, and would
       look completely correct in every test and in a tab. `max-sm:` is one too. */
    const { container } = render(<ReferenceList rows={collect(READING)} landedOn={null} selection={[]} onPick={() => {}} onToggle={() => {}} />)
    const classes = [...container.querySelectorAll('*')].flatMap((e) => e.className.toString().split(/\s+/))
    const viewport = classes.filter((c) => /^(max-|min-)?(sm|md|lg|xl|2xl):/.test(c))
    expect(viewport).toEqual([])
  })
})

describe('what a narrow container hides is still reachable', () => {
  test('the row carries everything it can drop as its own tooltip', () => {
    const { container } = render(<ReferenceList rows={collect(READING)} landedOn={null} selection={[]} onPick={() => {}} onToggle={() => {}} />)
    const overview = rowBox(container).getAttribute("title") ?? ''
    /* Every piece the drop order is allowed to take away has to be in here,
       because this is the answer to "reachable how" for somebody who does not
       know the word to type into the filter. */
    expect(overview).toContain('gh#131')
    expect(overview).toContain('open')
    expect(overview).toContain('Until steps')
    expect(overview).toContain('area::modules')
    expect(overview).toContain('2026-08-26')
    expect(overview).toContain('ada lovelace')
  })

  test('a row with nobody on it says so in the tooltip too, rather than trailing off', () => {
    const rows = collect([row('#1', { title: 'x' })])
    const { container } = render(<ReferenceList rows={rows} landedOn={null} selection={[]} onPick={() => {}} onToggle={() => {}} />)
    expect(rowBox(container).getAttribute("title")).toContain('nobody')
  })

  test('a state nobody could read is named in the tooltip, never left blank', () => {
    const rows = collect([{ ref: '#1', state: 'something-else', title: 'x' }])
    const { container } = render(<ReferenceList rows={rows} landedOn={null} selection={[]} onPick={() => {}} onToggle={() => {}} />)
    const overview = rowBox(container).getAttribute("title") ?? ''
    expect(overview).toContain('state unread')
    expect(overview).not.toContain('· open ·')
  })
})

/**
 * The heading that replaced two rows of chrome.
 *
 * Everything the toolbar drew is somewhere else — the filters and the query in
 * the container's own header, the refresh and the freshness line as
 * `kehikot.refreshable`, the order on the columns it orders — except the count,
 * which could not move because the host cannot count rows it does not render.
 *
 * So what is worth holding here is what the old bar's tests held, translated:
 * that the count always names both numbers, that nothing overflows instead of
 * wrapping, and that every ORDER stays reachable even at widths where its
 * column is not drawn.
 */
describe('the table’s heading, at every width', () => {
  test('the count is always drawn, and always names both numbers', () => {
    /* A filtered list looks exactly like a short list. This is the sentence
       that tells them apart, and it is the one thing on this surface a host
       could not have drawn. */
    const { rerender } = render(<Heading project={PROJECT} showing={24} total={24} />)
    expect(screen.getByText('24 references')).toBeDefined()
    rerender(<Heading project={PROJECT} showing={7} total={24} />)
    expect(screen.getByText('7 of 24 shown')).toBeDefined()
    /* And the short form for a narrow container, which is a shortening rather
       than a dropping: `7/24` is still both numbers. */
    expect(screen.getByText('7/24')).toBeDefined()
  })

  test('the whole of it is on the element’s own title, path and all', () => {
    /* The same rule every row keeps: what a narrow container takes away is
       still on the tooltip, in the order the wide layout would have drawn it. */
    const { container } = render(<Heading project={PROJECT} showing={7} total={24} />)
    const heading = container.querySelector('[data-heading]')!
    expect(heading.getAttribute('title')).toContain(PROJECT)
    expect(heading.getAttribute('title')).toContain('7 of 24 shown')
  })

  test('the count wraps rather than being cut: truncating it hid the scope', () => {
    const { container } = render(<Heading project={PROJECT} showing={0} total={6} scope="epic" />)
    const count = container.querySelector('[data-heading="count"]')!
    expect(count.className).not.toContain('truncate')
    expect(count.className).toContain('break-words')
    expect(count.textContent).toContain('0 of 6 shown')
    expect(count.textContent).toContain('this epic')
  })

  test('says which scope the count is of, and how old the reading is', () => {
    const now = Date.parse('2026-10-05T12:00:00Z')
    const { container } = render(
      <Heading
        project={PROJECT}
        showing={7}
        total={24}
        scope="epic"
        at="2026-09-29T08:00:00Z"
        unread={[
          { ref: '#9', reason: 'pending' },
          { ref: 'gl#3', reason: 'no-tracker' },
        ]}
        now={now}
      />,
    )
    const heading = container.querySelector('[data-heading]')!
    expect(heading.textContent).toContain('this epic')
    expect(heading.textContent).toContain('read 6 d ago')
    /* The age is the shared reading's, and the refs it names without a row are
       counted, and listed with why in the tooltip — never simply absent. */
    expect(heading.textContent).toContain('2 unread')
    expect(heading.getAttribute('title')).toContain('7 of 24 shown · this epic · read 6 d ago · 2 unread')
    expect(heading.getAttribute('title')).toContain('#9: not read yet')
    expect(heading.getAttribute('title')).toContain('gl#3: no tracker this project reads')
  })

  test('the age is coarse, and an undated reading says so', () => {
    const now = Date.parse('2026-10-05T12:00:00Z')
    expect(ageOf('2026-10-05T11:59:40Z', now)).toBe('read just now')
    expect(ageOf('2026-10-05T11:48:00Z', now)).toBe('read 12 min ago')
    expect(ageOf('2026-10-04T12:00:00Z', now)).toBe('read 24 h ago')
    expect(ageOf('2026-09-29T08:00:00Z', now)).toBe('read 6 d ago')
    expect(ageOf(null, now)).toBe('not read yet')
    expect(ageOf('yesterday-ish', now)).toBe('reading not dated')
  })

  test('the heading carries no sort controls: the order is the View menu\'s', () => {
    /* It used to draw five buttons on column headings. The row is the count and
       nothing else now, so a narrow container loses no order and no space. */
    render(<Heading project={PROJECT} showing={24} total={24} />)
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })
})

/**
 * The parts focus, about which the heading says nothing.
 *
 * It used to grow a second line while a part was picked — how many rows were
 * outside and which parts. The line is gone: the host's bar shows the pick,
 * and the heading is the one line it always was. What is held is that the
 * heading has no way to be handed a focus at all.
 */
describe('the parts focus, in the heading', () => {
  test('the heading is one line and draws nothing about picked parts', () => {
    const { container } = render(<Heading project={PROJECT} showing={6} total={24} />)
    expect(container.querySelector('[data-heading="focus"]')).toBeNull()
    expect(container.textContent).not.toContain('outside')
    expect(container.textContent).not.toContain('picked part')
  })
})

describe('the bar at the page’s end', () => {
  test('wraps, keeps its place at the bottom, and keeps the selection menu in it', () => {
    const { container } = render(
      <Heading
        project={PROJECT}
        showing={7}
        total={24}
        action={<SelectionMenu count={3} urls={[]} copied={null} onCopy={() => {}} onClear={() => {}} />}
      />,
    )
    const bar = container.querySelector('[data-heading]') as HTMLElement
    const classes = bar.className.split(/\s+/)
    for (const name of ['sticky', 'bottom-0', 'flex-wrap', 'border-t']) expect(classes).toContain(name)
    expect(classes).not.toContain('border-b')
    const menu = bar.querySelector('[data-selection-menu]') as HTMLElement
    expect(menu.className.split(/\s+/)).toContain('shrink-0')
    for (let node: HTMLElement | null = menu; node && node !== bar; node = node.parentElement) {
      expect(node.className).not.toMatch(/(^|\s|:)(hidden|sr-only)(\s|$)/)
    }
    expect(menu.textContent).toContain('3 selected')
  })
})

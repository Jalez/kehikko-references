import { afterEach, describe, expect, test } from 'bun:test'
import { cleanup, render } from '@testing-library/react'

import { collect } from '@/live/collect.ts'
import { facesShown } from '@/live/faces.ts'
import { TITLE_FROM, TITLE_HIDDEN_UNDER } from '@/live/columns.ts'
import { fitLook, rowFit, type RowFit } from '@/live/fit.ts'
import { ReferenceList } from '@/view/reference-list.tsx'
import { row } from './fixtures.ts'

/**
 * Compact rows: what a row shows at the widths a container is really given
 * (200, 280 and 380 pixels of the list, and a wide one). The fit is decided
 * from the list's own width, never the window's (`live/fit.ts`); happy-dom
 * does no layout, so the width is handed in and what each fit draws is held.
 */

afterEach(cleanup)

const BUSY = collect([
  row('!4013', {
    kind: 'change',
    title: 'feat(triage): tell the centre and the requester when a requested tool reaches the marketplace',
    assignees: ['ada', 'bob', 'cat', 'dan', 'eve'],
    reviewers: [
      { login: 'mona', state: 'approved' },
      { login: 'nils', state: 'requested' },
      { login: 'olga', state: 'changes' },
    ],
    pipeline: 'running',
  }),
])

function drawn(width: number) {
  const { container } = render(<ReferenceList rows={BUSY} landedOn={null} selection={[]} onPick={() => {}} onToggle={() => {}} width={width} />)
  const li = container.querySelector('li[data-ref]') as HTMLElement
  const faces = (name: string) => li.querySelector(`[data-marker^="${name}"] [data-faces]`) as HTMLElement | null
  const shown = (name: string) => {
    const found = faces(name)
    return found ? { shown: Number(found.dataset.shown), more: found.querySelector('[data-more]')?.textContent } : null
  }
  return {
    li,
    fit: li.dataset.fit,
    ref: li.querySelector('[data-ref-text]')?.textContent,
    title: li.querySelector('[data-title]') as HTMLElement,
    state: li.querySelector('[data-marker^="state-"]') as HTMLElement,
    pipeline: li.querySelector('[data-marker^="pipeline-"]') as HTMLElement,
    cluster: li.querySelector('[data-markers]') as HTMLElement,
    assigned: shown('assigned'),
    review: shown('review'),
    button: li.querySelector('li button:not([role="checkbox"])') as HTMLElement,
    check: li.querySelector('li > span') as HTMLElement,
  }
}

const classes = (el: HTMLElement) => el.className.split(/\s+/)

describe('the fit, from the list’s width', () => {
  test('the thresholds', () => {
    expect([200, 239, 240, 280, 319, 320, 380, 383, 384, 900].map(rowFit)).toEqual([
      'tight', 'tight', 'narrow', 'narrow', 'narrow', 'snug', 'snug', 'snug', 'wide', 'wide',
    ])
    /* Unmeasured is wide: the CSS container queries still fold a narrow list. */
    expect([null, undefined, 0, Number.NaN].map(rowFit)).toEqual(['wide', 'wide', 'wide', 'wide'])
  })

  test('faces: one at tight, two at narrow, three from snug, never fewer than one', () => {
    expect([fitLook('tight'), fitLook('narrow'), fitLook('snug'), fitLook('wide')].map((l) => l.faces)).toEqual([1, 2, 3, 3])
    expect(facesShown(['a', 'b', 'c', 'd'].map((n) => ({ login: n, name: n, avatarUrl: null })), 1)).toMatchObject({ more: 3 })
    expect(facesShown([{ login: 'a', name: 'a', avatarUrl: null }], 0).shown).toHaveLength(1)
  })
})

describe('what each width shows', () => {
  /** Under 24rem: one line of the identifier, the state and the pipeline; the title spoken and in the button's tooltip, never `hidden`. */
  function idAndState(at: ReturnType<typeof drawn>) {
    expect(at.li.dataset.lines).toBe('1')
    expect(at.ref).toBe('!4013')
    expect(at.title.textContent).toStartWith('feat(triage)')
    expect(classes(at.title)).toContain(TITLE_HIDDEN_UNDER)
    expect(classes(at.title)).not.toContain('hidden')
    expect(at.li.getAttribute('title')).toContain('reaches the marketplace')
    expect(at.state.getAttribute('aria-label')).toBe('Merge request · open')
    expect(at.pipeline).toBeTruthy()
    expect([at.assigned, at.review]).toEqual([null, null])
    expect([...at.cluster.children].map((m) => (m as HTMLElement).dataset.marker)).toEqual(['state-change-open', 'pipeline-running'])
  }

  test('200px: identifier and state on one line; edge-to-edge 20px marks, state and pipeline overlapping', () => {
    const at = drawn(200)
    idAndState(at)
    expect(at.fit).toBe('tight')
    expect(classes(at.state)).toContain('w-5')
    expect(classes(at.pipeline)).toEqual(expect.arrayContaining(['w-5', '-ml-1']))
    expect(at.cluster.style.gap).toBe('0px')
    expect(at.button.style.columnGap).toBe('4px')
    expect(classes(at.button)).toContain('px-0.5')
    expect(classes(at.check)).toContain('pl-1.5')
  })

  test('280px: the same compact line', () => {
    const at = drawn(280)
    idAndState(at)
    expect(at.fit).toBe('narrow')
    expect(classes(at.state)).toContain('w-5')
    expect(at.cluster.style.gap).toBe('0px')
  })

  test('380px: 24px marks, the row’s insides still without slack', () => {
    const at = drawn(380)
    idAndState(at)
    expect(at.fit).toBe('snug')
    expect(classes(at.state)).toContain('w-6')
    expect(classes(at.pipeline)).not.toContain('-ml-1')
    expect(at.cluster.style.gap).toBe('2px')
    expect(at.button.style.columnGap).toBe('4px')
  })

  test('from 24rem the title and the faces are back, folded as far as the title needs', () => {
    const at = drawn(TITLE_FROM)
    expect(classes(at.title)).toContain('truncate')
    expect(at.assigned!.shown).toBe(fitLook(at.fit as RowFit).faces)
    expect(at.review!.shown).toBe(fitLook(at.fit as RowFit).faces)
    /* Each face overlaps the next further at the tighter looks, so only part of each shows. */
    if (fitLook(at.fit as RowFit).facesTight) expect(classes(at.li.querySelector('[data-face]') as HTMLElement)).toContain('-ml-1.5')
  })

  test('wide: the slack is back', () => {
    const at = drawn(600)
    expect(at.fit).toBe('wide')
    expect(at.button.style.columnGap).toBe('12px')
    expect(classes(at.button)).toContain('px-1')
    expect(classes(at.check)).toContain('pl-2')
  })
})

import { describe, expect, test } from 'bun:test'
import { act, fireEvent, render } from '@testing-library/react'

import { collect } from '@/live/collect.ts'
import { copiedSaid, type Copied } from '@/live/copy.ts'
import { ItemMenu } from '@/view/item-menu.tsx'
import { row } from './fixtures.ts'

/** Jalez/kehikko#880: "Copy ready for review" in the item menu. */

const ROWS = collect([row('!7', { title: 'ready' }), row('!8', { title: 'draft', draft: true })])

function open(ready: { count: number; copy: () => Promise<Copied | null> }) {
  const said: (Copied | null)[] = []
  const view = render(<ItemMenu at={{ ref: '!7', x: 0, y: 0, from: null }} rows={ROWS} shown={ROWS} onClose={() => {}} onCopied={(c) => said.push(c)} ready={ready} />)
  return { said, item: () => view.container.querySelector('[data-action="ready-for-review"]')! }
}

describe('Copy ready for review', () => {
  test('offered with how many are ready, and its press copies and says what it took', async () => {
    let pressed = 0
    const { said, item } = open({ count: 1, copy: async () => (pressed += 1, { count: 1, stacks: 0, plain: '- [!7](u) ready' }) })
    expect(item().textContent).toContain('Copy ready for review')
    expect(item().textContent).toContain('1')
    await act(async () => {
      fireEvent.click(item())
    })
    expect(pressed).toBe(1)
    expect(said).toEqual([{ count: 1, stacks: 0, plain: '- [!7](u) ready' }])
  })

  test('nothing ready: disabled, and says why', async () => {
    let pressed = 0
    const { item } = open({ count: 0, copy: async () => (pressed += 1, null) })
    expect(item().getAttribute('aria-disabled')).toBe('true')
    expect(item().getAttribute('title')).toContain('Nothing shown is ready for review')
    fireEvent.click(item())
    expect(pressed).toBe(0)
  })

  test('what it left out is said beside what it copied, or that nothing was copied', () => {
    expect(copiedSaid({ count: 3, stacks: 0, left: { short: '1 blocked, 2 not known', full: '' } })).toBe('Copied 3 · 1 blocked, 2 not known')
    expect(copiedSaid({ count: 0, stacks: 0, left: { short: '2 not known', full: '' } })).toBe('Nothing copied · 2 not known')
  })
})

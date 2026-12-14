import { describe, expect, test } from 'bun:test'
import { render } from '@testing-library/react'

import { collect } from '@/live/collect.ts'
import { needsOf, rowLayout } from '@/live/columns.ts'
import { decorate } from '@/live/for-review.ts'
import { ReferenceRow } from '@/view/reference-row.tsx'
import { row } from './fixtures.ts'

/** Jalez/kehikko#880: the Space and Reviewer columns. */

const spaces = { open: null, epics: [{ slug: 'cat', title: 'Catalog', refs: ['!7'], parts: [{ id: 'p', heading: 'Tools', refs: ['!7'] }] }] }
const rows = decorate(collect([row('!7', { title: 'Add a tool', authorLogin: 'ann', reviewers: [{ login: 'bo', state: 'requested' }] }), row('#2', {})]), spaces)

describe('the columns', () => {
  test('taken only when some row has something for them', () => {
    expect(needsOf(rows).has.has('space')).toBe(true)
    expect(needsOf(rows).has.has('reviewer')).toBe(true)
    const bare = collect([row('#2', {})])
    expect(needsOf(bare).has.has('space')).toBe(false)
    expect(needsOf(bare).has.has('reviewer')).toBe(false)
  })

  test('drawn on a wide list, given up before the relation as it narrows, never under 24rem', () => {
    expect(rowLayout(1400, needsOf(rows)).columns.has('space')).toBe(true)
    expect(rowLayout(1400, needsOf(rows)).columns.has('reviewer')).toBe(true)
    for (const width of [380, 280, 200]) {
      const layout = rowLayout(width, needsOf(rows))
      expect(layout.columns.has('space')).toBe(false)
      expect(layout.columns.has('reviewer')).toBe(false)
    }
  })

  test('a cell says the space and the reviewer, and the tooltip says the rule', () => {
    const { container } = render(
      <ul>
        <ReferenceRow row={rows[0]!} landed={false} selected={false} onPick={() => {}} onToggle={() => {}} />
      </ul>,
    )
    expect(container.querySelector('[data-cell="space"]')?.textContent).toBe('Catalog › Tools')
    const reviewer = container.querySelector('[data-cell="reviewer"]')!
    expect(reviewer.textContent).toBe('@bo')
    expect(reviewer.getAttribute('title')).toBe('Suggested reviewer: @bo — assigned reviewer')
    expect(reviewer.getAttribute('data-rule')).toBe('assigned')
  })
})

import { expect, setSystemTime } from 'bun:test'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { Recap } from '@/view/recap.tsx'
import type { Held } from '@/live/sight.ts'
import { reading, row } from '../test/fixtures.ts'
import { runFeature, type Step } from './gherkin.ts'

interface World {
  history: Held | null
}

const empty = () => reading([]) as unknown as Held
const steps: Step<World>[] = [
  [/^(complete|incomplete) history with (no merges|one merge today|merges just before and at local midnight)$/, (w, state, events) => {
    setSystemTime(new Date(2026, 2, 30, 12))
    const midnight = new Date(2026, 2, 30).getTime()
    const change = (number: number, title: string, time: number) => row('gh#' + number, {
      title, kind: 'change', state: 'merged', mergedAt: new Date(time).toISOString(),
    })
    const rows = events === 'no merges' ? [] : [change(1, 'First change', midnight)]
    if (events.startsWith('merges')) rows.push(change(2, 'Earlier change', midnight - 1))
    w.history = reading(rows) as unknown as Held
    if (state === 'incomplete') w.history.sources[0]!.error = 'Page missing'
  }],
  [/^I open Recap$/, async w => {
    render(<Recap project="Example" held={empty()} load={async () => w.history} close={cleanup} />)
    await waitFor(() => expect(document.body.textContent).not.toContain('Checking merge history'))
  }],
  [/^today's count is "([^"]+)" and the detail says "([^"]+)"$/, (_, count, detail) => {
    const today = screen.getByRole('button', { name: /^2026-03-30, / })
    expect(today.getAttribute('aria-pressed')).toBe('true')
    expect(today.querySelector('strong')?.textContent).toBe(count)
    expect(document.querySelector('#recap-changes')?.textContent).toContain(detail)
  }],
  [/^the comparison says "([^"]+)"$/, (_, text) => {
    expect(screen.getByText(/^Previous /).textContent).toContain(text)
    expect(screen.queryByRole('status')).toBeNull()
  }],
  [/^Recap warns about incomplete history instead of comparing periods$/, () => {
    expect(screen.getByRole('status').textContent).toContain('Incomplete history')
    expect(screen.getByText(/^Previous /).textContent).not.toContain('this period')
  }],
  [/^I choose yesterday$/, () => {
    fireEvent.click(screen.getByRole('button', { name: '2026-03-29, 1 merge' }))
  }],
  [/^only "([^"]+)" appears for yesterday$/, (_, title) => {
    expect(screen.getAllByRole('link').map(link => link.textContent)).toEqual([title])
  }],
]

runFeature<World>(readFileSync(new URL('./recap.feature', import.meta.url), 'utf8'), () => ({ history: null }), steps, () => {
  setSystemTime()
  cleanup()
})

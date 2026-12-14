import { useEffect, useMemo, useReducer, useRef } from 'react'

import type { Hints, Suggestion } from '@/live/reviewer.ts'
import type { Reference } from '@/live/reference.ts'
import { Suggester, type HintItem, type SuggestSources } from '@/live/suggest.ts'

/**
 * The suggested reviewers of the rows on screen (Jalez/kehikko#880), worked out
 * lazily by a `Suggester` kept for the page's life: the summary's answer at
 * once, and for the shown open changes it leaves unanswered, their detail in
 * bounded batches and then the hints this module's server reads off the
 * checkout. A new reading (`readingAt`) is a new pass, which asks again about
 * the refs the host was still reading and about nothing else.
 *
 * Off (`enabled` false: no host, or no project) it suggests from the summary
 * alone and asks nothing.
 */

/** The page's own server's door for CODEOWNERS and committers (`doors.ts`). */
export const HINTS_PATH = '/api/review-hints'

/** Ask this module's server for the hints of these changes, in this project. Null when it would not say. */
export async function askHints(project: string, items: HintItem[], fetcher: typeof fetch = fetch): Promise<Record<string, Hints> | null> {
  try {
    const response = await fetcher(HINTS_PATH, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ project, items }) })
    if (!response.ok) return null
    const body = (await response.json()) as { ok?: boolean; hints?: Record<string, Hints> }
    return body.ok && body.hints && typeof body.hints === 'object' ? body.hints : null
  } catch {
    return null
  }
}

export function useSuggestions(
  shown: readonly Reference[],
  options: { enabled: boolean; readingAt: string | null; askDetail: SuggestSources['detail']; project: string | null },
): (row: Reference) => Suggestion | null | undefined {
  const [tick, bump] = useReducer((n: number) => n + 1, 0)
  const sources = useRef(options)
  sources.current = options
  const suggester = useMemo(
    () =>
      new Suggester(
        {
          detail: (refs) => sources.current.askDetail(refs),
          hints: (items) => (sources.current.project ? askHints(sources.current.project, items) : Promise.resolve(null)),
        },
        bump,
      ),
    [],
  )
  const { enabled, readingAt } = options
  useEffect(() => {
    if (enabled) void suggester.fill(shown)
  }, [enabled, readingAt, shown, suggester])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => (row: Reference) => (enabled ? suggester.get(row) : row.kind === 'change' ? (suggester.get(row) ?? null) : undefined), [suggester, enabled, tick])
}

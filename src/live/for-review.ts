import type { Enricher } from './enrich.ts'
import type { EpicsReading } from './epics.ts'
import { forgeRef, groupBySpace, listPayload, spacesOf, type Listed } from './list-copy.ts'
import type { Payload } from './copy.ts'
import type { Reference } from './reference.ts'
import { draftsShown, readyForReview, suggestReviewer, type Suggestion } from './review.ts'

/**
 * A list for review (Jalez/kehikko#880): which rows, and the grouped Markdown with a suggested
 * reviewer on each line. The page's "Copy ready for review" and the `list_for_review` tool both go
 * through `forReview`, so the two cannot say different things; the lines are `listPayload`'s.
 */

/** What a list can be narrowed to when no ids are named. */
export const REVIEW_FILTERS = ['ready-for-review', 'drafts', 'not-drafts', 'open'] as const
export type ReviewFilter = (typeof REVIEW_FILTERS)[number]

export const FILTER_SAID: Record<ReviewFilter, string> = {
  'ready-for-review': 'ready for review: open, not a draft, not waiting on its author',
  drafts: 'open drafts',
  'not-drafts': 'open changes that are not drafts',
  open: 'open changes',
}

export type Pick = { ids: readonly string[] } | { filter: ReviewFilter }

/** The rows a pick names: by id (as the list spells it, or as the forge does), or by filter over open changes. */
export function picked(rows: readonly Reference[], pick: Pick): { rows: Reference[]; unknown: string[] } {
  if ('ids' in pick) {
    const out: Reference[] = []
    const unknown: string[] = []
    for (const id of pick.ids) {
      const wanted = id.trim()
      const found = rows.find((row) => row.ref === wanted) ?? rows.find((row) => forgeRef(row) === wanted)
      if (!found) unknown.push(wanted)
      else if (!out.includes(found)) out.push(found)
    }
    return { rows: out, unknown }
  }
  const open = rows.filter((row) => row.kind === 'change' && row.state === 'open')
  switch (pick.filter) {
    case 'ready-for-review':
      return { rows: open.filter((row) => readyForReview(row).ready), unknown: [] }
    case 'drafts':
      return { rows: open.filter((row) => draftsShown(row, 'only')), unknown: [] }
    case 'not-drafts':
      return { rows: open.filter((row) => draftsShown(row, 'none')), unknown: [] }
    case 'open':
      return { rows: open, unknown: [] }
  }
}

export interface ForReview {
  payload: Payload
  rows: Reference[]
  unknown: string[]
}

/** The list: the rows picked, their suggested reviewers (asked lazily, `enrich.ts`), grouped by space. */
export async function forReview(rows: readonly Reference[], pick: Pick, reading: EpicsReading | null, enricher: Enricher | null): Promise<ForReview> {
  const chosen = picked(rows, pick)
  /* With no enricher (no host to ask), the rules the summary answers for nothing. */
  const suggestions = enricher ? await enricher.suggest(chosen.rows) : new Map(chosen.rows.map((row) => [row.ref, suggestReviewer(row)]))
  const listed: (Reference & Listed)[] = chosen.rows.map((row) => ({ ...row, suggested: suggestions.get(row.ref) ?? null }))
  return { payload: listPayload(groupBySpace(listed, reading)), rows: chosen.rows, unknown: chosen.unknown }
}

/**
 * The rows as the page draws them: each with the spaces that name it (once they are read) and, on a
 * change, its suggested reviewer as far as it is known — the summary's rules, or what `known` kept.
 * Unknown is left absent, so a cell says nothing rather than "nobody" before it was worked out.
 */
export function decorate<Row extends Reference>(
  rows: readonly Row[],
  spaces: EpicsReading | null,
  known: (row: Row) => Suggestion | null | undefined = (row) => suggestReviewer(row),
): Row[] {
  return rows.map((row) => {
    const named = spacesOf(row, spaces)
    const suggested = row.kind === 'change' ? known(row) : undefined
    return { ...row, ...(named.length ? { spaces: named } : {}), ...(suggested !== undefined ? { suggested } : {}) }
  })
}

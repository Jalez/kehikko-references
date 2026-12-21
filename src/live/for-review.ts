import type { Enricher } from './enrich.ts'
import type { EpicsReading } from './epics.ts'
import { forgeRef, pathSaid, placesOf, spacesIn } from './list-copy.ts'
import type { LiveReader } from './live-check.ts'
import { buildCopy, type Built, type CopyChoice } from './copy-choice.ts'
import type { Reference } from './reference.ts'
import { draftsShown, readyForReview, suggestReviewer, type Suggestion } from './review.ts'

/**
 * A list for review (Jalez/kehikko#880): which rows, and the grouped Markdown with a suggested
 * reviewer on each line. The page's "Copy ready for review" and the `list_for_review` tool both go
 * through `forReview`, so the two cannot say different things; the lines are `reviewPayload`'s.
 *
 * Ready for review is checked as it stands now (#89): what the reading calls ready is asked about live
 * (`LiveReader`), and what then conflicts is left out. What could not be checked is never in the list;
 * it is handed back beside it, with why.
 */

/** What a list can be narrowed to when no ids are named. */
export const REVIEW_FILTERS = ['ready-for-review', 'drafts', 'not-drafts', 'open'] as const
export type ReviewFilter = (typeof REVIEW_FILTERS)[number]

export const FILTER_SAID: Record<ReviewFilter, string> = {
  'ready-for-review': 'ready for review: passed CI, merge cleanly, no rebase or author action needed',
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

/** The changes the person opened: "My changes". Null when the reading does not say who they are. */
export function myChanges<Row extends Reference>(rows: readonly Row[]): Row[] | null {
  if (!rows.some((row) => row.myRoles !== undefined)) return null
  return rows.filter((row) => row.kind === 'change' && row.myRoles?.includes('author'))
}

export type { Left } from './copy-choice.ts'
export { leftSaid, leftShort } from './copy-choice.ts'

export interface ForReview extends Built {
  unknown: string[]
}

/** What a list for review is, as the page's checklist says it: by space, linked, with reviewers. */
export const FOR_REVIEW: CopyChoice = { selected: false, ready: false, bySpace: true, links: true, stack: false, reviewer: true }

/**
 * The list: the rows picked, through the one copy (`buildCopy`): ready for review is checked as it stands now
 * with `reader` (with none, nothing can be said to be ready), reviewers asked lazily (`enrich.ts`), grouped by space.
 */
export async function forReview(rows: readonly Reference[], pick: Pick, reading: EpicsReading | null, enricher: Enricher | null, reader: LiveReader | null): Promise<ForReview> {
  const ready = 'filter' in pick && pick.filter === 'ready-for-review'
  const chosen = ready ? { rows: [...rows], unknown: [] } : picked(rows, pick)
  const built = await buildCopy(chosen.rows, { ...FOR_REVIEW, ready }, { spaces: reading, enricher, reader })
  return { ...built, unknown: chosen.unknown }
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
  const order = new Map((spaces ? spacesIn(spaces) : []).map((space, at) => [space.ids.join('/'), at]))
  return rows.map((row) => {
    const places = placesOf(row, spaces)
    const named = [...new Set(places.map(pathSaid))]
    const first = places[0]
    const suggested = row.kind === 'change' ? known(row) : undefined
    return {
      ...row,
      ...(first ? { spaces: named, spacePath: first.names, spaceAt: order.get(first.ids.join('/')) ?? 0 } : {}),
      ...(suggested !== undefined ? { suggested } : {}),
    }
  })
}

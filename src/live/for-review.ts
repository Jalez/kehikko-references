import type { Enricher } from './enrich.ts'
import type { EpicsReading } from './epics.ts'
import { forgeRef, pathSaid, placesOf, reviewPayload, spacesIn, type Listed } from './list-copy.ts'
import { LIVE_MOST, liveAsk, type Live, type LiveReader } from './live-check.ts'
import type { Payload } from './copy.ts'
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
  'ready-for-review': 'ready for review: they merge, and nothing waits on their author',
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

/** A change that is not in the list, and why in a few words. */
export interface Left {
  ref: string
  why: string
}

export interface ForReview {
  payload: Payload
  rows: Reference[]
  unknown: string[]
  /** Ready by the reading, blocked as they stand now. */
  blocked: Left[]
  /** Could not be told: not checked, or pushed to since the reading. */
  unsure: Left[]
}

/** The rows of a ready-for-review pick as they stand now: the ready ones, marked when reviewed before, and the rest with why. */
async function standing(rows: readonly Reference[], reader: LiveReader | null): Promise<{ blocked: Left[]; unsure: Left[]; ready: (Reference & Listed)[] }> {
  const asks = rows.slice(0, LIVE_MOST).flatMap((row) => liveAsk(row) ?? [])
  const live: ReadonlyMap<string, Live> = reader && asks.length ? await reader(asks).catch(() => new Map()) : new Map()
  const ready: (Reference & Listed)[] = []
  const blocked: Left[] = []
  const unsure: Left[] = []
  rows.forEach((row, i) => {
    const missing = i >= LIVE_MOST ? `only ${LIVE_MOST} are checked at once` : row.forge ? 'not checked' : 'its target branch is not known'
    const said = readyForReview(row, live.get(row.ref) ?? { at: 'unknown', why: missing })
    if (said.ready) ready.push({ ...row, ...(said.again ? { again: said.again } : {}) })
    else (said.unknown ? unsure : blocked).push({ ref: forgeRef(row), why: said.why })
  })
  return { ready, blocked, unsure }
}

/**
 * The list: the rows picked, their suggested reviewers (asked lazily, `enrich.ts`), grouped by space.
 * Ready for review is checked with `reader` first; with none, nothing can be said to be ready.
 */
export async function forReview(rows: readonly Reference[], pick: Pick, reading: EpicsReading | null, enricher: Enricher | null, reader: LiveReader | null): Promise<ForReview> {
  const chosen = picked(rows, pick)
  const checked = 'filter' in pick && pick.filter === 'ready-for-review' ? await standing(chosen.rows, reader) : null
  const kept: (Reference & Listed)[] = checked ? checked.ready : chosen.rows
  /* One reviewed before names who did; only the others need a suggestion. With no enricher (no host to ask), the summary's rules. */
  const first = kept.filter((row) => !row.again)
  const suggestions = enricher ? await enricher.suggest(first) : new Map(first.map((row) => [row.ref, suggestReviewer(row)]))
  const listed = kept.map((row) => ({ ...row, suggested: suggestions.get(row.ref) ?? null }))
  return { payload: reviewPayload(listed, reading), rows: kept, unknown: chosen.unknown, blocked: checked?.blocked ?? [], unsure: checked?.unsure ?? [] }
}

/** Changes left out, as one line: `!12 (conflicts with main), !15 (not checked)`. */
export const leftSaid = (left: readonly Left[]): string => left.map((one) => `${one.ref} (${one.why})`).join(', ')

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

/** How many were left out and of which kind, for the footer: `2 blocked, 1 not known`. */
export const leftShort = (got: { blocked: readonly Left[]; unsure: readonly Left[] }): string =>
  [got.blocked.length && `${got.blocked.length} blocked`, got.unsure.length && `${got.unsure.length} not known`].filter(Boolean).join(', ')

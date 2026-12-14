import type { Reference } from './reference.ts'

/**
 * "Show only": the question a person asks most with dozens of changes open —
 * what moved since I last looked, among the ones that are mine to act on
 * (Jalez/kehikko#783). Two kinds of switch, in one `toggles` group with the
 * canvas pick (`sift.ts` says why one group):
 *
 * - **Updated within** — 30 min, 1 h, 6 h, today, or a span typed into the
 *   query as `updated:90m`, `updated:2h`, `updated:3d`.
 * - **My role** — assignee, reviewer (asked or done).
 *
 * Within a kind, any switch on is enough: assignee and reviewer is "either
 * role", and two spans on is the wider one, which is what "updated in 6 h or in
 * 30 min" means. Across kinds, and with every other group, all of them hold.
 *
 * Nothing here asks a tracker anything. The times are the ones the host's
 * reading already carries (`updatedAt`, `lastActivity.at`, `lastPushAt`,
 * `mergedAt`, `closedAt`), and the roles are the host's `myRoles`, worked out
 * from who the person is on that tracker. Nothing here runs on a timer either:
 * "now" is taken when the choice or the reading changes, so a row ageing out of
 * a 30-minute window leaves at the next reading, not on its own.
 */

/** A span of time back from now, or since local midnight. */
export type Span = { ms: number } | { today: true }

const MINUTE = 60_000
const HOUR = 60 * MINUTE

/** The spans offered as switches: id, words, span. In order, narrowest first. */
export const SPANS: readonly { id: string; label: string; said: string; span: Span }[] = [
  { id: 'updated-30m', label: 'Updated in 30 min', said: 'updated in 30 min', span: { ms: 30 * MINUTE } },
  { id: 'updated-1h', label: 'Updated in 1 h', said: 'updated in 1 h', span: { ms: HOUR } },
  { id: 'updated-6h', label: 'Updated in 6 h', said: 'updated in 6 h', span: { ms: 6 * HOUR } },
  { id: 'updated-today', label: 'Updated today', said: 'updated today', span: { today: true } },
]

/** The role switches. `reviewer` is asked or done: somebody who reviewed still has new commits to look at. */
export const ASSIGNEE = 'assignee'
export const REVIEWER = 'reviewer'
/** "Ready for review" (Jalez/kehikko#880): open changes, not drafts, not waiting on their author (`ready.ts`). */
export const READY = 'ready-for-review'

/** The instant a span reaches back to, in milliseconds. */
export function cutoffOf(span: Span, now: number): number {
  if ('ms' in span) return now - span.ms
  const midnight = new Date(now)
  midnight.setHours(0, 0, 0, 0)
  return midnight.getTime()
}

/**
 * A span typed into the query, or `null` for a word that is not one.
 *
 * `updated:90m`, `updated:2h`, `updated:3d`, `updated:1w`, `updated:today`; a
 * `<` after the colon is read too (`updated:<2h`), because that is how a
 * tracker's own search spells it. Case does not matter.
 */
export function spanIn(term: string): { span: Span; said: string } | null {
  const word = term.trim().toLowerCase()
  if (word === 'updated:today') return { span: { today: true }, said: 'updated today' }
  const found = /^updated:<?(\d+(?:\.\d+)?)(m|min|mins|h|hr|hrs|d|w)$/.exec(word)
  if (!found) return null
  const n = Number(found[1])
  if (!(n > 0)) return null
  const unit = found[2]!
  const [each, short] =
    unit.startsWith('m') ? [MINUTE, 'min'] : unit.startsWith('h') ? [HOUR, 'h'] : unit === 'd' ? [24 * HOUR, 'd'] : [7 * 24 * HOUR, 'w']
  return { span: { ms: n * each }, said: `updated in ${n} ${short}` }
}

/**
 * When anything last happened on a row, in milliseconds, or `null` when the
 * reading says no time at all.
 *
 * The latest of what the reading carries: `updatedAt` (which a tracker moves on
 * a comment, a label, an edit or a state change), the last activity the host
 * attributed, the last push, and the merge or close. A row with none of them
 * is never counted as recently updated: "recent" is a claim, and nothing here
 * makes one up.
 */
export function activeAt(row: Pick<Reference, 'activeAt'>): number | null {
  if (!row.activeAt) return null
  const at = Date.parse(row.activeAt)
  return Number.isNaN(at) ? null : at
}

/** The latest of some instants as the tracker wrote them, or `undefined` when none parses. */
export function latest(...instants: (string | null | undefined)[]): string | undefined {
  let best: string | undefined
  let bestAt = -Infinity
  for (const one of instants) {
    if (!one) continue
    const at = Date.parse(one)
    if (!Number.isNaN(at) && at > bestAt) {
      best = one
      bestAt = at
    }
  }
  return best
}

/** The words for the roles switched on, for the heading: `assignee`, `reviewer`, `assignee or reviewer`. */
export function rolesSaid(assignee: boolean, reviewer: boolean): string | null {
  if (assignee && reviewer) return 'assignee or reviewer'
  if (assignee) return 'assignee'
  if (reviewer) return 'reviewer'
  return null
}

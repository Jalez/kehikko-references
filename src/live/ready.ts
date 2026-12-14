import type { Reference } from './reference.ts'

/**
 * "Ready for review" (Jalez/kehikko#880): an open change a person could review
 * now. Pure, and read off the summary every row already has: nothing here asks
 * a tracker anything.
 *
 * Ready is an open change that is not a draft and is not waiting on its author.
 * Waiting on its author is what the tracker itself says, never a guess:
 *
 * - a label that says so, the kind a review bot or a team's triage sets:
 *   `waiting on author`, `needs work`, `changes requested`, `needs rebase`,
 *   `work in progress`, `do not review`, GitLab's `workflow::in dev` and their
 *   spellings with `-`, `_`, `:` or spaces;
 * - a reviewer who requested changes, with no push since that review (a push
 *   after it is the author answering, and the change is back with reviewers).
 *
 * A draft is never ready. A failing pipeline is not counted here: it is the
 * row's own mark, and some teams review before CI is green.
 */

/** Labels a tracker or its review bot sets when the next move is the author's. Matched on the label with its separators folded. */
const AUTHOR_LABELS: readonly RegExp[] = [
  /waiting (on|for) (the )?author/,
  /\bneeds? (work|changes|rebase|author)/,
  /\bchanges requested\b/,
  /\bwork in progress\b/,
  /^wip$/,
  /\bdo not (review|merge)\b/,
  /\bauthor action\b/,
  /^workflow in dev$/,
]

/** A label with `-`, `_`, `:` and `/` read as spaces, lower case. */
const folded = (label: string) => label.toLowerCase().replace(/[-_:/]+/g, ' ').replace(/\s+/g, ' ').trim()

const time = (at: string | undefined) => {
  const t = at ? Date.parse(at) : NaN
  return Number.isNaN(t) ? null : t
}

/** Why a change is waiting on its author, in words, or null when it is not. */
export function waitingOnAuthor(row: Pick<Reference, 'labels' | 'reviewers' | 'lastPushAt'>): string | null {
  const label = row.labels.find((one) => AUTHOR_LABELS.some((rule) => rule.test(folded(one))))
  if (label) return `Labelled “${label}”.`
  const push = time(row.lastPushAt)
  const asked = (row.reviewers ?? []).find((r) => {
    if (r.state !== 'changes') return false
    const reviewed = time(r.reviewedAt)
    return push === null || reviewed === null || reviewed >= push
  })
  if (asked) return `${asked.name || asked.login} requested changes, and nothing was pushed since.`
  return null
}

/** Whether a person could review it now: an open change, not a draft, not waiting on its author. */
export function readyForReview(row: Pick<Reference, 'kind' | 'state' | 'draft' | 'labels' | 'reviewers' | 'lastPushAt'>): boolean {
  return row.kind === 'change' && row.state === 'open' && !row.draft && waitingOnAuthor(row) === null
}

/** The refs of the rows that are ready, in their order. */
export function readyRefs(rows: readonly Reference[]): string[] {
  return rows.filter(readyForReview).map((row) => row.ref)
}

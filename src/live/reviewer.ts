import type { ReviewerSignals } from './activity.ts'

/**
 * The suggested reviewer of a change (Jalez/kehikko#880): who to ask, picked
 * from who has already been near it, and why. Pure: what it reads is handed in.
 *
 * The rungs, first that answers wins:
 *
 * 1. **Asked** — a reviewer the tracker says was asked and has not reviewed.
 * 2. **Reviewed or commented** — a reviewer who already reviewed (latest
 *    first), then whoever had the row's last comment or review, then (from the
 *    change's detail) whoever commented most, then whoever approved.
 * 3. **Code owner** — the owner of most of the files it changes, from the
 *    repository's CODEOWNERS.
 * 4. **Committer** — whoever made most commits to those files, in the
 *    project's own history.
 *
 * Never the author, never an account the tracker marks as a bot. Rungs 1 and
 * the first half of 2 are in the summary every row already has, and cost
 * nothing. The rest needs the change's `detail` (a tracker call per ref, asked
 * in bounded batches by whoever calls this) and the hints the module's server
 * reads off the checkout (no tracker call at all). `needsMore` says which rows
 * those are, so nothing is asked about a row the summary already answers.
 */

export type SuggestionFrom = 'asked' | 'reviewed' | 'commented' | 'approved' | 'codeowner' | 'committer'

export interface Suggestion {
  /** A login (`mona`, `org/team`) when `login`, else a name or an email as the source wrote it. */
  who: string
  login: boolean
  from: SuggestionFrom
  /** Why, in one sentence: the column's tooltip, and the tool's. */
  why: string
}

/** What a row says that the rungs read. A `Reference` is one. */
export interface Reviewable {
  kind: 'issue' | 'change'
  authorLogin?: string
  author?: string
  reviewers?: readonly ReviewerSignals[]
  lastActivity?: { login: string; kind: string; at: string; bot?: boolean; name?: string }
}

/** What a change's `detail` adds (protocol 2.98.0), as much as the rungs read. */
export interface DetailFacts {
  comments?: readonly { login?: string; name?: string; bot?: boolean }[]
  approvedBy?: readonly string[]
  files?: readonly string[]
}

/** What the module's server read off the project's checkout for one change (`server/hints.ts`). */
export interface Hints {
  /** The CODEOWNERS owners of its files, most files first, as written (`@mona`, `@org/team`, an email). */
  owners?: readonly { owner: string; files: number }[]
  /** How many files it changes, for "owns 3 of 5". */
  files?: number
  /** Who committed to its files, most commits first. `login` when the email says it (a GitHub noreply address). */
  committers?: readonly { name: string; email: string; login?: string; commits: number }[]
}

const same = (a: string | undefined, b: string | undefined) => Boolean(a && b && a.toLowerCase() === b.toLowerCase())
const time = (at: string | undefined) => {
  const t = at ? Date.parse(at) : NaN
  return Number.isNaN(t) ? -Infinity : t
}
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** Whether this login or name is the change's author. */
function isAuthor(row: Reviewable, login?: string, name?: string): boolean {
  return same(login, row.authorLogin) || same(name, row.author) || same(login, row.author)
}

/** Rungs 1 and 2 from the row alone: what costs no call. */
export function fromSummary(row: Reviewable): Suggestion | null {
  if (row.kind !== 'change') return null
  const reviewers = (row.reviewers ?? []).filter((r) => !isAuthor(row, r.login, r.name))
  const asked = reviewers.find((r) => r.state === 'requested')
  if (asked) return { who: asked.login, login: true, from: 'asked', why: 'Asked to review it on the tracker, and has not reviewed yet.' }
  const reviewed = reviewers
    .filter((r) => r.state !== 'requested')
    .sort((a, b) => time(b.reviewedAt ?? b.activeAt) - time(a.reviewedAt ?? a.activeAt))[0]
  if (reviewed) {
    const did = reviewed.state === 'approved' ? 'approved it' : reviewed.state === 'changes' ? 'requested changes' : 'reviewed it'
    return { who: reviewed.login, login: true, from: 'reviewed', why: `Already ${did}, so knows the change.` }
  }
  const last = row.lastActivity
  if (last && !last.bot && (last.kind === 'comment' || last.kind === 'review') && !isAuthor(row, last.login, last.name)) {
    return { who: last.login, login: true, from: 'commented', why: `Had the last ${last.kind === 'review' ? 'review' : 'comment'} on it.` }
  }
  return null
}

/** Whether the summary leaves this one unanswered, so its detail and hints are worth reading. */
export function needsMore(row: Reviewable & { state: string | null; draft?: boolean }): boolean {
  return row.kind === 'change' && row.state === 'open' && fromSummary(row) === null
}

/** Rung 2's second half, from the change's detail: the most frequent commenter, then an approver. */
export function fromDetail(row: Reviewable, detail: DetailFacts | null | undefined): Suggestion | null {
  if (!detail) return null
  const count = new Map<string, { n: number; name?: string }>()
  for (const comment of detail.comments ?? []) {
    if (!comment.login || comment.bot || isAuthor(row, comment.login, comment.name)) continue
    const was = count.get(comment.login)
    count.set(comment.login, { n: (was?.n ?? 0) + 1, name: comment.name ?? was?.name })
  }
  const top = [...count].sort((a, b) => b[1].n - a[1].n)[0]
  if (top) return { who: top[0], login: true, from: 'commented', why: `Commented on it ${top[1].n === 1 ? 'once' : `${top[1].n} times`}.` }
  const approver = (detail.approvedBy ?? []).find((name) => !isAuthor(row, name, name))
  if (approver) return { who: approver, login: true, from: 'approved', why: 'Approved it.' }
  return null
}

/** Rungs 3 and 4, from what the server read off the checkout. */
export function fromHints(row: Reviewable, hints: Hints | null | undefined): Suggestion | null {
  if (!hints) return null
  const owner = (hints.owners ?? []).find((one) => !isAuthor(row, one.owner.replace(/^@/, ''), one.owner))
  if (owner) {
    const login = owner.owner.startsWith('@')
    const of = hints.files ? ` ${owner.files} of the ${plural(hints.files, 'file')} it changes` : ` ${plural(owner.files, 'file')} it changes`
    return { who: login ? owner.owner.slice(1) : owner.owner, login, from: 'codeowner', why: `Code owner of${of}, by CODEOWNERS.` }
  }
  const committer = (hints.committers ?? []).find((one) => !isAuthor(row, one.login, one.name) && !same(one.email, row.author))
  if (committer) {
    return {
      who: committer.login ?? committer.name,
      login: Boolean(committer.login),
      from: 'committer',
      why: `Made the most commits to the files it changes (${plural(committer.commits, 'commit')}).`,
    }
  }
  return null
}

/** The whole ladder. Null when nothing on it names anybody. */
export function suggestReviewer(row: Reviewable, detail?: DetailFacts | null, hints?: Hints | null): Suggestion | null {
  return fromSummary(row) ?? fromDetail(row, detail) ?? fromHints(row, hints)
}

/** How the suggestion is written: `@mona` for a login, the name as written otherwise. */
export function suggestedSaid(suggestion: Pick<Suggestion, 'who' | 'login'>): string {
  return suggestion.login ? `@${suggestion.who}` : suggestion.who
}

/** The words of each rung, for the column's tooltip: `@mona: asked to review it on the tracker…`. */
export function suggestionTip(suggestion: Suggestion): string {
  return `Suggested reviewer ${suggestedSaid(suggestion)}: ${suggestion.why}`
}

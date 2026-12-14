import { reviewerStanding } from './activity.ts'
import type { Reference } from './reference.ts'

/**
 * Who could review a change, and whether it is ready for somebody to (Jalez/kehikko#880). Pure:
 * the page's Reviewer column, "Copy ready for review" and the `list_for_review` tool all read it.
 *
 * ## Ready for review
 *
 * An open change that is ready for a person to look at: never a draft, never waiting on its author,
 * and never one already approved. Waiting on its author is any of: a reviewer requested changes and
 * nothing was pushed since (`reviewerStanding` says `changes`, not `stale`), the tracker's own
 * verdict is `changes-requested` with no reviewer to read, its pipeline failed, or a label says so.
 *
 * The tracker's own signals come first where they exist: a review bot's or a workflow's label
 * ("waiting-on-author", "workflow::in dev", "needs-review", "ready for review") decides before
 * anything this file works out. A label can never make a draft ready: the draft flag is the
 * tracker's, and it is the one signal this and the Draft filter share (`isDraft`).
 *
 * ## Suggested reviewer
 *
 * The first rule that names somebody, in this order, and the answer says which rule it was:
 *
 * 1. `assigned` — a reviewer the tracker names on it, one still asked before one who already acted;
 * 2. `involved` — somebody who already reviewed or commented: the summary's last activity, else the
 *    comments a detail reading carries, most comments first;
 * 3. `code-owner` — an owner of the files it changes, by the project's CODEOWNERS (`owners.ts`);
 * 4. `committer` — the most frequent other committer on the files it changes (`git log`).
 *
 * Never the author, never a bot. Rules 1 and 2 (by the summary) cost nothing: the reading has them.
 * The rest need what the summary does not carry — the files, the comments — and are worked out only
 * where asked (`Extra`); see `enrich.ts` for what that costs.
 */

/** The one draft signal: the tracker's own flag on a change. The Draft filter and ready-for-review both read it. */
export const isDraft = (row: Pick<Reference, 'kind' | 'draft'>): boolean => row.kind === 'change' && row.draft

/** The Draft filter's three choices; `both` is the default and hides nothing. */
export const DRAFTS = ['both', 'only', 'none'] as const
export type Drafts = (typeof DRAFTS)[number]

export const DRAFTS_SAID: Record<Drafts, string> = { both: 'Drafts and not', only: 'Drafts only', none: 'Not drafts' }

/** Whether the Draft filter shows a row. `none` keeps issues: an issue is not a draft. */
export function draftsShown(row: Pick<Reference, 'kind' | 'draft'>, drafts: Drafts): boolean {
  if (drafts === 'both') return true
  return drafts === 'only' ? isDraft(row) : !isDraft(row)
}

/** A label that says the change waits on its author, in the words review bots and workflows use. */
const WAITING_LABEL = /(waiting|blocked)[\s_:-]*(on|for)[\s_:-]*(the[\s_-]*)?author|needs?[\s_:-]*(author|changes|work|rebase)|changes[\s_:-]*requested|in[\s_-]*(dev|development|progress)\b|\bwip\b|work[\s_-]*in[\s_-]*progress|do[\s_-]*not[\s_-]*(merge|review)/i

/** A label that says it is ready for, or asking for, a review. */
const READY_LABEL = /ready[\s_:-]*(for|to)[\s_:-]*review|needs?[\s_:-]*review|review[\s_:-]*(needed|requested|wanted|please)|workflow::[\s_-]*(in[\s_-]*)?review\b/i

export interface Readiness {
  ready: boolean
  /** Why, in a few words: what decided it. */
  why: string
}

export type ReadyFacts = Pick<Reference, 'kind' | 'state' | 'draft' | 'labels' | 'reviewers' | 'lastActivity' | 'lastPushAt' | 'discussions' | 'pipeline' | 'review'>

/** Whether a row is ready for a person to review, and what decided it. */
export function readyForReview(row: ReadyFacts): Readiness {
  if (row.kind !== 'change') return { ready: false, why: 'not a change' }
  if (row.state !== 'open') return { ready: false, why: row.state ?? 'state unknown' }
  if (isDraft(row)) return { ready: false, why: 'draft' }
  const waitingLabel = row.labels.find((label) => WAITING_LABEL.test(label))
  if (waitingLabel) return { ready: false, why: `waiting on its author: labelled ${waitingLabel}` }
  const readyLabel = row.labels.find((label) => READY_LABEL.test(label))
  if (readyLabel) return { ready: true, why: `labelled ${readyLabel}` }
  if (row.review === 'approved') return { ready: false, why: 'approved' }
  const words = (row.reviewers ?? []).map((r) => reviewerStanding(r, row, 0).word)
  const changes = words.includes('changes') || (!words.length && row.review === 'changes-requested')
  if (changes) return { ready: false, why: 'waiting on its author: changes requested' }
  if (row.pipeline?.state === 'failed') return { ready: false, why: 'waiting on its author: its pipeline failed' }
  return { ready: true, why: 'open, not a draft, nobody waiting on its author' }
}

/** Which rule picked a reviewer. */
export type ReviewerRule = 'assigned' | 'involved' | 'code-owner' | 'committer'

export const RULE_SAID: Record<'assigned' | 'involved', string> = {
  assigned: 'assigned reviewer',
  involved: 'already reviewed or commented',
}

export interface Suggestion {
  /** As the tracker or the CODEOWNERS file spells them: `bo`, `@team/core`; a git name when no login is known. */
  login: string
  rule: ReviewerRule
  /** The rule in words, for the tooltip, the copy and the tool. */
  said: string
}

/** What the summary does not carry, worked out only where asked (`enrich.ts`). */
export interface Extra {
  /** The comments a detail reading carries: who wrote each, and whether a bot did. */
  comments?: readonly { login?: string; bot?: boolean }[]
  /** Owners of the files it changes, by CODEOWNERS, with the file each owns. */
  owners?: readonly { login: string; path: string }[]
  /** Who committed to the files it changes, most first. */
  committers?: readonly { login: string; count: number }[]
}

export type SuggestFacts = Pick<Reference, 'kind' | 'author' | 'reviewers' | 'lastActivity'>

const bare = (login: string) => login.replace(/^@/, '').toLowerCase()
const isBot = (login: string) => /\[bot\]$|^bot$|[-_]bot$|^ghost$/i.test(bare(login))

/** A suggested reviewer for a change, by the first rule that names somebody; null when none does. */
export function suggestReviewer(row: SuggestFacts, extra: Extra = {}): Suggestion | null {
  if (row.kind !== 'change') return null
  const author = row.author ? bare(row.author) : null
  const fits = (login: string | undefined | null): login is string => !!login && !isBot(login) && bare(login) !== author

  /* 1. Assigned: still asked (or with new commits to look at) before somebody who is done. */
  const reviewers = (row.reviewers ?? []).filter((r) => fits(r.login))
  const waiting = reviewers.find((r) => r.state === 'requested') ?? reviewers.find((r) => r.state !== 'approved') ?? reviewers[0]
  if (waiting) return { login: waiting.login, rule: 'assigned', said: RULE_SAID.assigned }

  /* 2. Involved: the last activity when it was a comment or a review, else the most comments. */
  const last = row.lastActivity
  if (last && (last.kind === 'comment' || last.kind === 'review') && fits(last.login)) {
    return { login: last.login, rule: 'involved', said: RULE_SAID.involved }
  }
  const counts = new Map<string, number>()
  for (const comment of extra.comments ?? []) {
    if (comment.bot || !fits(comment.login)) continue
    counts.set(comment.login!, (counts.get(comment.login!) ?? 0) + 1)
  }
  const most = [...counts].sort((a, b) => b[1] - a[1])[0]
  if (most) return { login: most[0], rule: 'involved', said: RULE_SAID.involved }

  /* 3. Code owners: the last-matching rule's owners, as CODEOWNERS says them. */
  const owner = (extra.owners ?? []).find((one) => fits(one.login))
  if (owner) return { login: owner.login, rule: 'code-owner', said: `code owner of ${owner.path}` }

  /* 4. The most frequent other committer on its files. */
  const committer = [...(extra.committers ?? [])].sort((a, b) => b.count - a.count).find((one) => fits(one.login))
  if (committer) return { login: committer.login, rule: 'committer', said: `most commits on its files (${committer.count})` }
  return null
}

/** Whether rules 1 and 2 by the summary named nobody, so the rest needs a detail reading and the project's files. */
export const needsMore = (row: SuggestFacts): boolean => row.kind === 'change' && suggestReviewer(row) === null

/** The name as a line says it: `@bo`, `@team/core`, or a git name as it is. */
export function handle(suggestion: Pick<Suggestion, 'login'>): string {
  const login = suggestion.login
  if (login.startsWith('@')) return login
  return /\s/.test(login) ? login : `@${login}`
}

import { reviewerStanding, type ReviewerSignals } from './activity.ts'
import type { Live } from './live-check.ts'
import type { Reference } from './reference.ts'

/**
 * Who could review a change, and whether it is ready for somebody to (Jalez/kehikko#880). Pure:
 * the page's Reviewer column, "Copy ready for review" and the `list_for_review` tool all read it.
 *
 * ## Ready for review
 *
 * An open change that needs a person to look at it now. Every blocker is asked first, and none is
 * overridden by a label that says it is ready (#89): a draft; a label saying it waits on its author;
 * approved; changes requested and nothing new since; CI not passed on this head; a required rebase; an unresolved thread; a
 * review with nothing new to look at and nobody still asked. Then, where it was checked (`Live`,
 * `live-check.ts`): a conflict with its target.
 *
 * What cannot be told is neither ready nor blocked: not checked, or pushed to since the reading, whose
 * approvals, threads and CI are then about an older commit.
 *
 * ## First review or again
 *
 * Again when a person reviewed it and a commit came after that is not a merge (a merge of the target
 * changes nothing to review). The commit's time is git's where it was checked, else the last push. A
 * bot's review is nobody's. A rebase makes every commit new, so it reads as again.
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
  /** Could not be told: neither ready nor blocked. */
  unknown?: true
  /** On a ready one a person reviewed before its newest commits: who, the latest of them. Absent: a first review. */
  again?: string
}

export type ReadyFacts = Pick<
  Reference,
  'kind' | 'state' | 'draft' | 'labels' | 'reviewers' | 'lastActivity' | 'lastPushAt' | 'discussions' | 'pipeline' | 'review' | 'author' | 'forge' | 'headSha' | 'baseSha' | 'pipelineSha' | 'conflicts' | 'needsRebase'
>

const time = (at: string | undefined): number | null => {
  const t = at ? Date.parse(at) : NaN
  return Number.isNaN(t) ? null : t
}

/** A commit this much newer than the last push the reading knew was pushed after it: clocks differ by less. */
const SKEW_MS = 5 * 60_000

/** When a reviewer last did something on it, as far as the reading says; null when they did nothing or it has no time. */
export function actedAt(r: ReviewerSignals, row: ReadyFacts): number | null {
  const last = row.lastActivity
  const theirs = last && bare(last.login) === bare(r.login) && (last.kind === 'comment' || last.kind === 'review') ? time(last.at) : null
  const all = [time(r.reviewedAt), time(r.activeAt), theirs].filter((at): at is number => at !== null)
  return all.length ? Math.max(...all) : null
}

/**
 * Whether a row is ready for a person to review, and what decided it. With `live` (where it stands
 * now), a conflict blocks it, and what could not be checked is `unknown`; without, the reading alone.
 */
export function readyForReview(row: ReadyFacts, live?: Live): Readiness {
  const no = (why: string): Readiness => ({ ready: false, why })
  if (row.kind !== 'change') return no('not a change')
  if (row.state !== 'open') return no(row.state ?? 'state unknown')
  if (isDraft(row)) return no('draft')
  const waitingLabel = row.labels.find((label) => WAITING_LABEL.test(label))
  if (waitingLabel) return no(`waiting on its author: labelled ${waitingLabel}`)
  if (row.review === 'approved') return no('approved')
  const changes = 'waiting on its author: changes requested'
  const words = (row.reviewers ?? []).map((r) => reviewerStanding(r, row, 0).word)
  if (words.includes('changes') || (!words.length && row.review === 'changes-requested')) return no(changes)
  if (row.pipeline?.state === 'failed') return no('waiting on its author: its pipeline failed')
  if (row.pipeline?.state === 'canceled') return no('its pipeline was canceled')
  if (row.conflicts) return no('the tracker reports conflicts')
  if (row.needsRebase) return no('the tracker requires a rebase')
  const open = row.discussions?.unresolved ?? 0
  if (open > 0) return no(`waiting on its author: ${open} unresolved ${open === 1 ? 'thread' : 'threads'}`)

  const unknown = (why: string): Readiness => ({ ready: false, unknown: true, why })
  if (!row.pipeline) return unknown('no pipeline result')
  if (row.pipeline.state !== 'success') return no('pipeline is ' + row.pipeline.state)
  if (!row.headSha || !row.baseSha || row.pipelineSha !== row.headSha) return unknown('pipeline not verified for the current revisions')
  if (row.needsRebase !== false) return unknown('rebase status unknown')
  if (row.conflicts !== false) return unknown('conflict status unknown')
  if (live) {
    if (live.at === 'unknown') return { ready: false, unknown: true, why: live.why }
    if (live.at === 'conflicts') return no(`waiting on its author: conflicts with ${row.forge?.base ?? 'its target'}`)
    if (live.headSha !== row.headSha || live.baseSha !== row.baseSha) return unknown('source or target changed or could not be verified')
    /* Absent is "not read", never "none": the host leaves them out when it could not read them all. */
    if (!row.reviewers) return { ready: false, unknown: true, why: 'its reviews were not read' }
    if (!row.discussions) return { ready: false, unknown: true, why: 'not all of its threads were read' }
    const pushed = time(row.lastPushAt)
    if (pushed === null) return { ready: false, unknown: true, why: 'when it was last pushed is not known' }
    if ((time(live.headAt) ?? Infinity) > pushed + SKEW_MS) return { ready: false, unknown: true, why: 'pushed to since it was last read' }
  }

  const label = row.labels.find((one) => READY_LABEL.test(one))
  const why = label ? `labelled ${label}` : 'open, not a draft, nobody waiting on its author'
  const changedAt = live ? time((live as { changedAt?: string }).changedAt) : time(row.lastPushAt)
  const people = (row.reviewers ?? []).filter((r) => isPerson(r.login, row))
  const acted = people
    .map((r) => ({ r, at: actedAt(r, row) }))
    .filter((one) => one.at !== null || one.r.state !== 'requested')
    .sort((a, b) => (b.at ?? 0) - (a.at ?? 0))
  // A later push may only merge the target. Check every request against the source
  // commit before another reviewer can make this change ready again.
  const newerCommit = ({ at }: { at: number | null }) => at !== null && changedAt !== null && changedAt > at
  if (acted.some(one => one.r.state === 'changes' && !newerCommit(one))) return no(changes)
  const seen = acted.filter(newerCommit)
  // An observed action may have a later successor outside a partial reading.
  const again = seen.find(({ r }) => r.historyComplete)
  if (seen.some(({ r }) => !r.historyComplete && r.state === 'changes')) return unknown('review history incomplete')
  if (again) return { ready: true, why, again: again.r.login }
  if (seen.length) return unknown('review history incomplete')
  /* Reviewed, and nothing to look at since: still asked for only where the tracker says somebody is. */
  if (acted.length && row.review !== 'required' && !people.some((r) => r.state === 'requested')) return no('reviewed, nothing new since')
  return { ready: true, why }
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
/** Automated accounts by how they are named: GitHub's `[bot]`, GitLab's access-token bots, and reviewers that are programs. */
const isBot = (login: string) => /\[bot\]$|^bot$|[-_]bot$|^ghost$|^(?:project|group)_\d+_bot|^(?:copilot|coderabbit|dependabot|renovate|github-actions)/i.test(bare(login))
/** Whether a login is a person other than the author. The last activity says of its actor whether it is a bot (protocol 2.111.0). */
export function isPerson(login: string, row: Pick<Reference, 'author' | 'lastActivity'>): boolean {
  const last = row.lastActivity
  return !isBot(login) && !(last?.bot && bare(last.login) === bare(login)) && bare(login) !== (row.author ? bare(row.author) : null)
}

/** A suggested reviewer for a change, by the first rule that names somebody; null when none does. */
export function suggestReviewer(row: SuggestFacts, extra: Extra = {}): Suggestion | null {
  if (row.kind !== 'change') return null
  const fits = (login: string | undefined | null): login is string => !!login && isPerson(login, row)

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

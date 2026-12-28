import { LIMITS, trackerReviewerSchema, trackerRowSchema, type TrackerRow } from 'kehikot-module-protocol'

import { reviewerStanding, type ActivitySignals } from './activity.ts'
import { assignedFaces, faceOf, reviewerFaces } from './faces.ts'
import { stackPlaces, type StackPlace } from './markers.ts'
import { latest } from './only.ts'
import type { Pipeline } from './pipeline.ts'
import type { ClosingIn, Reference } from './reference.ts'
import { tiesOf, type Ties } from './ties.ts'

/** The last activity with its actor's display name, when `people` gives one that is not just the login. */
function withName(row: TrackerRow, last: NonNullable<TrackerRow['lastActivity']>): ActivitySignals {
  const name = faceOf(row, last.login).name
  return name && name !== last.login ? { ...last, name } : last
}

/**
 * The host's shared tracker reading, turned into rows.
 *
 * ## Where the rows come from now
 *
 * From `tracker.get({ project: true })` — the reading the host keeps for every
 * module standing in a project, GitHub and GitLab together (issue #4). This
 * file used to read four bags out of a reading this app's own server took with
 * `gh`, and so it saw GitHub and nothing else; a GitLab project showed only a
 * hand-imported snapshot nobody could refresh. The rows are the protocol's
 * `TrackerRow` now, specified so that two modules showing one ref read the same
 * fields with the same meanings — see `tracker.ts` in the protocol package.
 *
 * ## The one promise this file keeps
 *
 * **Every row that names a ref becomes exactly one row on screen.** A row that
 * does not parse as a `TrackerRow` — a host a version ahead, a field out of
 * bounds — is not dropped: if it names a ref it is drawn as that ref, marked
 * `unreadable`, with whatever could not be read left as an honest blank. A
 * missing row looks exactly like a row that was never meant to be there, and
 * that is the failure nobody can detect. The one thing that cannot be drawn is
 * an entry with no ref at all, because there is nothing to call it.
 *
 * And each spelling once. The reading answers one row per spelling, so a
 * spelling handed twice is a host repeating itself and the first is kept.
 * Two DIFFERENT spellings of one item — `gh#41` and `gh:owner/repo#41` — are
 * two rows, as the protocol says, because each is what somebody wrote and the
 * scope and the selection look refs up by their spelling.
 *
 * ## A row is a `Sighting`, untranslated
 *
 * `kind`, `state`, `stateReason` and `closedByMerge` are carried across under
 * the same names with the same words, so `sightingOf` in `sift.ts` hands the
 * row straight to the facets module. There is no mapping to get wrong.
 */

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** A string field, or '' — never `String(v)`, which turns `null` into the word "null" on screen. */
const str = (v: unknown): string => (typeof v === 'string' ? v : '')

/**
 * Only an http(s) address, and only because this string becomes an `href` on
 * a page: a `javascript:` URL out of somebody's tracker would be a script this
 * app volunteered to run. Anything else reads as no link, which is a row you
 * cannot click rather than a row that is gone.
 */
const link = (v: unknown): string | null => {
  const url = str(v)
  return /^https?:\/\//i.test(url) ? url : null
}

/** A change's pipeline: the word, and the link and time only where the reading gave them. */
function pipelineOf(row: TrackerRow): Pipeline {
  const url = link(row.pipelineUrl)
  return { state: row.pipeline!, ...(url ? { url } : {}), ...(row.pipelineAt ? { at: row.pipelineAt } : {}) }
}

/** The merged changes a closed issue's `closed-by` links name, in the reading's order, each once. */
function closersOf(row: TrackerRow, merged: ReadonlySet<string>): { closedBy?: string[] } {
  const refs = [...new Set(row.links.filter((one) => one.relation === 'closed-by' && merged.has(one.ref)).map((one) => one.ref))]
  return refs.length ? { closedBy: refs } : {}
}

/**
 * The changes an OPEN issue is waiting on: its `closed-by` links to a change that has not merged and
 * has not been dropped. The change's row in this reading first, then the link's own word on where it
 * stands (protocol 2.100.0), so a change the reading does not hold is still said when the host knew.
 * A change that stands nowhere we can read is not claimed. Closed ones are `closedBy`, above.
 */
function closingIn(row: TrackerRow, standing: ReadonlyMap<string, { state: string; draft: boolean }>): { closingIn?: ClosingIn[] } {
  if (row.kind !== 'issue' || row.state !== 'open') return {}
  const out = new Map<string, ClosingIn>()
  for (const one of row.links) {
    if (one.relation !== 'closed-by' || out.has(one.ref)) continue
    const held = standing.get(one.ref)
    /* The change's own row, when this reading holds it, is the freshest word. */
    const state = held?.state ?? one.state
    if (state !== 'open') continue
    out.set(one.ref, { ref: one.ref, draft: held ? held.draft : (one.draft ?? false) })
  }
  return out.size ? { closingIn: [...out.values()] } : {}
}

/** When anything last happened on a row, as `activeAt`; nothing when the reading says no time. */
function activity(row: TrackerRow): { activeAt?: string } {
  const at = latest(row.updatedAt, row.lastActivity?.at, row.lastPushAt, row.mergedAt, row.closedAt)
  return at ? { activeAt: at } : {}
}

/** One row of the reading, as this app draws one. */
function fromRow(
  row: TrackerRow,
  merged: ReadonlySet<string>,
  standing: ReadonlyMap<string, { state: string; draft: boolean }>,
  stack: StackPlace | undefined,
  ties: Ties | undefined,
): Reference {
  /* Author first on a change, then assignees: the author is the person
     somebody scanning a list of changes is most often looking for, and the
     list is cut off by width long before it is cut off by length. An issue's
     author is who filed it, which is not who is on it. */
  const people = [...(row.kind === 'change' && row.author ? [row.author] : []), ...row.assignees]
  return {
    key: `${row.tracker}:${row.host}/${row.repo}:${row.kind}:${row.number}:${row.ref}`,
    ref: row.ref,
    kind: row.kind,
    origin: row.tracker,
    trackerHost: row.host,
    headSha: row.headSha,
    baseSha: row.baseSha,
    pipelineSha: row.pipelineSha,
    conflicts: row.conflicts,
    needsRebase: row.needsRebase,
    state: row.state,
    ...(row.kind === 'change' && row.state === 'open' && row.baseBranch ? { forge: { host: row.host, repo: row.repo, number: row.number, base: row.baseBranch } } : {}),
    stateReason: row.stateReason ?? null,
    /* The row's own word when it has one. When it says nothing either way, a
       `closed-by` link to a change this same reading has as merged is the same
       fact read off the other end — never a guess from a title. A change
       that is only PART of the issue ("Part of #3912", `contributedBy`) is
       not a `closed-by` link and never counts here: see `ties.ts`. */
    closedByMerge:
      row.kind === 'issue' &&
      (row.closedByMerge === true ||
        (row.closedByMerge === undefined &&
          row.links.some((one) => one.relation === 'closed-by' && merged.has(one.ref)))),
    ...(row.kind === 'issue' && row.state === 'closed' ? closersOf(row, merged) : {}),
    ...closingIn(row, standing),
    draft: row.draft === true,
    ...((row.authorLogin ?? row.author) ? { author: (row.authorLogin ?? row.author)! } : {}),
    ...(row.kind === 'change' && row.review ? { review: row.review } : {}),
    title: row.title,
    /* When it last moved, preferring the thing that ended it — merged, then
       closed, then updated — so a pull request merged last year does not sit
       above one whose description was edited this morning. */
    at: row.mergedAt || row.closedAt || row.updatedAt || '',
    url: link(row.url),
    labels: row.labels,
    people: [...new Set(people)],
    assignees: row.assignees,
    assignedFaces: assignedFaces(row),
    /* The host's word, or nothing: absent is "not known", never "no role". */
    ...(row.myRoles ? { myRoles: [...row.myRoles] } : {}),
    /* A reviewer the host named by login only takes their display name from
       `people` (2.10.0), so the tooltip says "Mona Lisa" where it can. */
    ...(row.reviewers
      ? {
          reviewers: row.reviewers.map((r) => {
            const named = faceOf(row, r.login).name
            return r.name || named === r.login ? r : { ...r, name: named }
          }),
          /* Each face's badge is their standing from everything they did (`activity.ts`), not
             only the tracker's word: a reviewer who commented has started. */
          reviewerFaces: reviewerFaces(row)?.map((face, i) => ({ ...face, word: reviewerStanding(row.reviewers![i]!, { reviewers: row.reviewers, lastActivity: row.lastActivity, lastPushAt: row.lastPushAt }, 0).word })),
        }
      : {}),
    /* The actor's display name rides along, so the sentence says "Mona Lisa commented". */
    ...(row.lastActivity ? { lastActivity: withName(row, row.lastActivity) } : {}),
    ...(row.lastPushAt ? { lastPushAt: row.lastPushAt } : {}),
    ...activity(row),
    ...(row.createdAt ? { createdAt: row.createdAt } : {}),
    ...(row.discussions ? { discussions: row.discussions } : {}),
    ...(stack ? { stack } : {}),
    /* Absent rather than `[]` when there is no tie, so an older host's rows are the rows they were. */
    ...(ties?.partOf.length ? { partOf: ties.partOf } : {}),
    ...(ties?.contributions.length ? { contributions: ties.contributions } : {}),
    ...(ties?.closes.length ? { closes: ties.closes } : {}),
    ...(row.kind === 'change' && row.pipeline ? { pipeline: pipelineOf(row) } : {}),
    unreadable: false,
  }
}

/**
 * A row that named a ref and nothing else this app could trust.
 *
 * Read for what can be read without the schema's say-so — a title, a link —
 * and no state, because a state that could not be read is not `open`.
 */
function unreadableRow(ref: string, raw: Record<string, unknown>): Reference {
  return {
    key: `unreadable:${ref}`,
    ref,
    kind: raw.kind === 'change' ? 'change' : 'issue',
    origin: raw.tracker === 'gitlab' ? 'gitlab' : 'github',
    state: null,
    stateReason: null,
    closedByMerge: false,
    draft: false,
    title: str(raw.title),
    at: str(raw.mergedAt) || str(raw.closedAt) || str(raw.updatedAt),
    url: link(raw.url),
    labels: [],
    people: [],
    assignees: [],
    assignedFaces: [],
    unreadable: true,
  }
}

/**
 * Every reference in one reading's `rows`, most recently moved first.
 *
 * `at` is an ISO-8601 instant from the protocol and is compared as a string,
 * which is correct for them and is deliberately not made cleverer: `new
 * Date(...)` over an unparseable string gives `NaN`, and a `NaN` comparator can
 * leave a sort in an order nobody can explain. Rows with no `at` sort last:
 * they are the damaged ones, and the top of the list belongs to what just
 * moved.
 */
export function collect(rows: unknown): Reference[] {
  if (!Array.isArray(rows)) return []
  const parsed = rows.map((raw: unknown) => ({ raw, row: referenceSchema.safeParse(raw) }))
  const standing = new Map(
    parsed.flatMap(({ row }) =>
      row.success && row.data.kind === 'change' ? [[row.data.ref, { state: row.data.state, draft: row.data.draft === true }] as const] : [],
    ),
  )
  const merged = new Set(
    parsed.flatMap(({ row }) =>
      row.success && row.data.kind === 'change' && row.data.state === 'merged' ? [row.data.ref] : [],
    ),
  )

  /* Stacks are worked out over every row read, not over what is shown: a
     filter that hides the change underneath does not unstack this one. */
  const readable = parsed.flatMap(({ row }) => (row.success ? [row.data] : []))
  const stacks = stackPlaces(readable)
  /* So are the ties between a change and the issue it is part of: both ends, across the reading. */
  const ties = tiesOf(readable)

  const out: Reference[] = []
  const seen = new Set<string>()
  for (const { raw, row } of parsed) {
    const ref = row.success ? row.data.ref : isObject(raw) ? str(raw.ref) : ''
    if (!ref || seen.has(ref)) continue
    seen.add(ref)
    out.push(row.success ? fromRow(row.data, merged, standing, stacks.get(row.data.ref), ties.get(row.data.ref)) : unreadableRow(ref, raw as Record<string, unknown>))
  }

  return out.sort((a, b) => {
    if (!a.at && !b.at) return 0
    if (!a.at) return 1
    if (!b.at) return -1
    return a.at < b.at ? 1 : a.at > b.at ? -1 : 0
  })
}

// Protocol #312 while pinned before 2.216.0. Drop this extension when the pin catches up.
const referenceSchema = trackerRowSchema.extend({
  reviewers: trackerReviewerSchema.extend({ reviewedSha: trackerRowSchema.shape.headSha })
    .array().max(LIMITS.REVIEWERS).optional(),
})

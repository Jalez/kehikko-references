/**
 * One row, as this app understands one.
 *
 * The protocol package is explicit that a response is `unknown`: "a client that
 * asserted a shape here would be asserting something no host promised." So this
 * type is not a claim about what a host sends. It is what this app has managed
 * to read out of what a host sent, which is a different thing, and the fields
 * are shaped for that — every one of them is either something we definitely
 * read or an honest blank, and none of them is a guess.
 *
 * The pointed absences:
 *
 * - `title` may be empty. A row with no title is a row; a row silently dropped
 *   for having no title is a reference nobody will ever look for again.
 * - `url` may be null, and is NEVER constructed. Building
 *   `https://github.com/…` out of a ref and a guess at the repository produces
 *   a link that looks right, opens, and is somewhere else.
 * - `state` may be null, for the same reason: a state we could not read is not
 *   `open`, and drawing it as open would be this app inventing the one fact
 *   somebody came here to check.
 */

import type { MyRole, TrackerDiscussions } from 'kehikot-module-protocol'

import type { ActivitySignals, ReviewerSignals } from './activity.ts'

import type { Face, ReviewerFace } from './faces.ts'
import type { StackPlace } from './markers.ts'
import type { Pipeline } from './pipeline.ts'
import type { Suggestion } from './review.ts'

/** Which tracker it lives on, as the host's reading says — the row's `tracker`, never parsed out of the ref. */
export type Origin = 'gitlab' | 'github'

/**
 * Issue or change, and `change` covers both a merge request and a pull request.
 *
 * One word for the two because they are the same thing under two trackers'
 * names, and a filter offering "merge requests" and "pull requests" separately
 * would be asking somebody to know which tracker a repository is on before they
 * can look for their own work. The identifier still shows which it is: `!1848`
 * is GitLab's spelling and `gh#2073` is GitHub's, and neither is translated.
 */
export type Kind = 'issue' | 'change'

/**
 * The three words the shared reading uses, which are the facets module's words
 * too — so a row with a state IS a `Sighting`, with nothing to translate. Null
 * when the row could not be read at all.
 */
export type State = 'open' | 'closed' | 'merged'

/** One change an open issue is waiting on. */
export interface ClosingIn {
  ref: string
  draft: boolean
}

/** Where a change is: what git needs to find its source and its target (`live-check.ts`). */
export interface Forge {
  host: string
  repo: string
  number: number
  /** The branch it would merge into. */
  base: string
}

export interface Reference {
  /**
   * A stable key for this row, distinct from `ref`.
   *
   * The shared reading answers one row per spelling, and `collect` keeps the
   * first of any spelling handed twice, so `ref` happens to be unique today.
   * The key still says which tracker, repository and number the row is, so
   * that two spellings of one item — `gh#41` and `gh:owner/repo#41`, which the
   * protocol says are two rows — are told apart by React by more than luck.
   */
  key: string
  /** Same across tracker spellings of one item. */
  itemKey?: string
  /** As people write it: `#2274`, `!1848`, `gh#41`. */
  ref: string
  kind: Kind
  origin: Origin
  trackerHost?: string
  headSha?: string
  baseSha?: string
  pipelineSha?: string
  conflicts?: boolean
  needsRebase?: boolean
  state: State | null
  /** On an open change the reading names the target of (`baseBranch`, protocol 2.8.0). Absent otherwise. */
  forge?: Forge
  /**
   * Why the tracker says it closed, in the tracker's own word — GitHub's
   * `stateReason`: `COMPLETED`, `NOT_PLANNED`, `DUPLICATE`. Null where the
   * row carried none, which is every GitLab row and every change.
   * Passed to the facets module as it arrived; `deriveDisposition` there is
   * what reads it.
   */
  stateReason: string | null
  /**
   * True when the reading says a change that closes this issue has merged —
   * GitLab's only sign that a closed issue was done, since GitLab records no
   * reason. The row's own `closedByMerge`, or its `closed-by` links to a merged
   * change in the same reading; never guessed from a title. See `collect.ts`.
   */
  closedByMerge: boolean
  /** On an issue: the merged changes in this reading its `closed-by` links name, for "closed by !4019". Absent when none. */
  closedBy?: string[]
  /**
   * On an open issue: the changes that say they close it and have not merged (protocol 2.100.0, a
   * `closed-by` link's `state`), each with whether it is a draft — "Closing in !56 (open)". When one
   * merges it moves to `closedBy`. Absent when none.
   */
  closingIn?: ClosingIn[]
  /** A change the tracker says is not finished being written. Never inferred. */
  draft: boolean
  /** Who opened it, by login on its tracker (`authorLogin`, else `author`). Absent when the reading names nobody. */
  author?: string
  /** On a change: where its review stands, in the tracker's own word (`approved`, `changes-requested`, `required`). */
  review?: 'approved' | 'changes-requested' | 'required'
  title: string
  /** When it last moved, as the tracker wrote it. An opaque string here. */
  at: string
  url: string | null
  labels: string[]
  /**
   * Whoever the tracker names on it, in one list, deduped and in the order it
   * named them: assignees for an issue; author, assignees and reviewers for a
   * change. Flattened because the question this surface answers is "who is on
   * it", and three separate columns for that answer would cost the width that
   * the title needs.
   */
  people: string[]
  /**
   * The person's roles on it, as the host worked them out from who they are
   * on its tracker (protocol 2.7.0): asked to review, reviewed, author,
   * assignee. Absent when the host did not say — it does not know who the
   * person is there, or is older — which is not the same as `[]`, no role.
   * See `roles.ts`.
   */
  myRoles?: MyRole[]
  /** Who is assigned, as the tracker names them, apart from `people`: the assigned marker says only these. */
  assignees: string[]
  /**
   * Who is assigned, as the assigned marker draws them: a face each, with a picture only from the
   * forge's own avatar hosts (protocol 2.10.0 `people`; see `faces.ts`). Initials where there is none.
   */
  assignedFaces: Face[]
  /**
   * A change's reviewers and where each stands (protocol 2.7.0), with when they reviewed, last
   * acted and the threads they opened where the host says (2.67.0). Absent when the host did not
   * say. Their standing is worked out from all of it in `activity.ts`.
   */
  reviewers?: ReviewerSignals[]
  /** The same reviewers as faces with their state, for the review marker. Absent with `reviewers`. */
  reviewerFaces?: ReviewerFace[]
  /**
   * The last thing done on it, by whom, and whether that was the person (protocol 2.8.0). `mine` is
   * the host's word; absent when the host does not know who the person is. See `markers.ts`.
   */
  lastActivity?: ActivitySignals
  /** On a change: when its head was last pushed (protocol 2.7.0). A review older than this is of an older head. */
  lastPushAt?: string
  /**
   * When anything last happened on it — the latest of `updatedAt`, the last activity, the last push, the
   * merge or the close — as the tracker wrote it. Absent when the reading says no time. What "Updated
   * within" narrows by (`only.ts`).
   */
  activeAt?: string
  /** When it was opened, as the tracker wrote it: tells an opening from a reopening. */
  createdAt?: string
  /** On a change: its resolvable review threads, resolved and not (protocol 2.7.0). */
  discussions?: TrackerDiscussions
  /** Where it sits in a stack of open changes, from the host's `stack` links across the reading (2.8.0). */
  stack?: StackPlace
  /**
   * On a change: the issues it says it delivers PART of — "Part of #3912" (protocol 2.26.0
   * `contributes`, and the issues' `contributedBy` read back). Never a closing: see `ties.ts`.
   * Absent when there is none, and from a host that does not say.
   */
  partOf?: string[]
  /** On an issue: the changes that are part of it, the other end of `partOf`. Never makes it closed or done. */
  contributions?: string[]
  /** On a change: the issues it closes. Only widens what "This epic" reaches; the closing itself stays in `closedByMerge`. */
  closes?: string[]
  /**
   * On a change: its head pipeline, where the reading says where it is and when it moved (protocol
   * `pipeline`, and 2.34.0 `pipelineUrl`/`pipelineAt`). Absent when none ran or none was read. See
   * `pipeline.ts`.
   */
  pipeline?: Pipeline
  /**
   * The row filed under this reference was not a row the protocol describes —
   * it named a ref, and little else this app could read.
   *
   * It earns a field because the alternative is a row that is simply blank, and
   * a blank row invites the reader to assume this app failed to draw it. It did
   * not: it drew what it was given. The row says so, and the reference stays on
   * the list where somebody can go and look it up by hand.
   */
  unreadable: boolean
  /**
   * The spaces that name it, each its whole path `a › b › c` at any depth (`spacesOf` in `list-copy.ts`),
   * decorated by the page once the spaces are read. Absent until then. Jalez/kehikko#880.
   */
  spaces?: string[]
  /** The first of those spaces' path, top-level space first, for drawing it shortened. */
  spacePath?: string[]
  /** Where the first of them comes in the project's tree, for "Sort by Space". Absent: in no space. */
  spaceAt?: number
  /**
   * Who could review it and which rule picked them (`review.ts`), decorated by the page: the summary's
   * rules for every change, the rest for the rows asked about (`enrich.ts`). Absent: not worked out.
   */
  suggested?: Suggestion | null
}

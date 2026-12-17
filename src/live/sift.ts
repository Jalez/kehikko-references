import {
  LIMITS,
  emptySaid,
  isFocused,
  narrowToFocus,
  pickedParts,
  type Anchors,
  type Disposition,
  type EpicPart,
  type FilterChoice,
  type FilterGroup,
} from 'kehikot-module-protocol'
import {
  HIDE_GROUP,
  countFacets,
  dispositionOf,
  facetsOf,
  hiddenIn,
  offer as offerFacets,
  sift as siftFacets,
  type Facet,
  type Sighting,
} from 'kehikot-module-protocol/facets'

import { ASSIGNEE, MY_CHANGES, REVIEWER, SPANS, activeAt, cutoffOf, rolesSaid, spanIn } from './only.ts'
import type { Reference } from './reference.ts'
import { draftsShown, isDraft, type Drafts } from './review.ts'
import type { RoleRefs } from './roles.ts'

/**
 * Narrowing the list, which is the only place this app is allowed to hide a
 * row — and only because somebody asked it to, with the count of what is
 * hidden on screen.
 *
 * That is the whole rule this file exists to keep, and it survived the control
 * leaving. `collect` never drops anything; a filter drops things by definition,
 * so every part of the design here is about making the dropping visible: the
 * count of what matched out of what exists is always drawn, a narrowed list
 * that matches nothing says so in its own words rather than in the words used
 * for a project with no references, and one press puts everything back.
 *
 * ## This file has argued four different things, and this is the fourth
 *
 * **First**, that the module kept all of its filtering, because the protocol
 * had no way for a module to write its own choice back. **Second**, that `kind`
 * and `state` should move to the host's header and the typed query should stay.
 * **Third**, that all of it goes: the protocol grew a `text` kind, so this
 * module offers its groups, holds none of them, and reads every one out of
 * `context.filters`. What that bought was consistency first and about a
 * hundred pixels of chrome as a consequence.
 *
 * **Fourth, and this is what the code does now:** the two single-choice groups
 * for kind and state are gone, replaced by ONE `toggles` group built from the
 * shared ref facets in `kehikot-module-protocol/facets`, and the group that
 * frees is spent on a scope that is on by default.
 *
 * Two reasons, either of which would have been enough. A pair of single
 * choices can only say a cell of their product — "issues" AND "closed" — and
 * the thing people actually wanted was "hide closed MRs/PRs, keep closed
 * issues", because a closed issue is usually finished and a closed change is
 * usually abandoned. And the vocabulary was References' own, so any other list of
 * references would have had to copy it and the copies would have drifted. The facets are the
 * protocol's, so `hide` means the same thing in every container and is stored
 * under the same group id.
 *
 * Then the cap. `LIMITS.FILTER_GROUPS` is four, and the four were spent —
 * kehikko, kind, state, search — so there was no room for the scope issue #1
 * asked for. Kind and state in one group is what made room.
 *
 * ## What stayed here, and could not have gone
 *
 * **The sifting itself.** The host holds the CHOICE and this holds what it
 * means. The facets module says what `change:closed` is; only this module knows
 * how to read a facet off one of its own rows, and only this one knows which
 * refs the open epic names.
 *
 * **The count.** `37 of 412 shown` is drawn by this module, in this module's
 * words, from numbers only this module can count. It lives in the table's
 * heading; `view/heading.tsx` has the argument.
 *
 * **The order.** It is not a filter: it hides nothing, so it has no business in
 * a control a reader has learned to check when a list looks short. It is on the
 * column headings.
 *
 * ## The counts ride in the labels, and are counted over the whole reading
 *
 * `filterOptionSchema` has no count field, because a separate one would be the
 * host deciding how a count is phrased. So `Everything 412` is one string, and
 * the offer is re-sent whenever the words change.
 *
 * The numbers deliberately ignore the query and each other. A count that
 * narrowed with the query would re-send the whole offer on every keystroke; a
 * count that narrowed with another group would make `closed issues (9)` mean
 * something different depending on what else was pressed, which is a number
 * nobody can act on. `closed issues (9)` means "nine of the references in this
 * project are closed issues", every time — and that includes the scope: the
 * facet counts are of the reading, not of the epic.
 *
 * ## A facet nothing has is not offered, unless it is on
 *
 * A GitHub-only reading has no merged rows, so `merged MRs/PRs (0)` would be a
 * toggle whose press hides nothing. The facets module drops a zero-count facet
 * unless it is currently switched on, so a person can always switch off what
 * they switched on. Two groups are exempt from dropping anything, each for a
 * reason given where it is built: the scope, and the kehikko pick.
 *
 * ## The parts focus, which is a narrowing nobody set HERE
 *
 * An epic may be divided into parts, and a person may pick some of them out in
 * the host's bar. `context.parts` lists every part of the open epic with the
 * refs the host says belong to it, and flags the picked ones. While any is
 * picked this list draws only the rows a picked part lists — a row's anchor is
 * its ref (`anchorOf`), and the protocol's one rule decides, applied by the
 * protocol (`narrowToFocus`) — and a ref no part lists is in no part. The rows
 * a person has selected are in hand and are kept (`held`): a tick in the
 * host's bar does not take a selection away.
 *
 * It is the fifth thing that can hide a row and the first that is not a filter
 * group: this module does not offer it, cannot set it, and `filters.set` does
 * not move it. So it is deliberately NOT part of `narrowing`, which is "what
 * one press here can put back", and it is counted on its own — `focusOf` says
 * how many rows the rest of the narrowing would draw and the focus alone is
 * hiding. That number is never printed: the heading used to grow a second
 * line for it (`14 references outside the picked part (The posting seam).`),
 * which cost a row at every width when the host's bar already shows the pick
 * and the rows drawn are the message. It is kept for one thing — telling a
 * list the focus EMPTIED from one with no rows, so that the empty place can
 * say one sentence about why: the protocol's `emptySaid`, drawn by
 * `NothingInFocus` in `view/absence.tsx`.
 *
 * With nothing picked — an epic with no parts, no epic, a host that has never
 * heard of parts — every function below behaves exactly as it did before the
 * field existed.
 */

/**
 * The refs a scope narrows to, and where they came from.
 *
 * `containers` when one or more containers on the kehikko are picked out, and
 * the refs are the union of what they say they are showing; `epic` otherwise,
 * and the refs are what the open epic names — its steps' refs and its
 * umbrella. See `scopeOf`.
 */
export interface Scope {
  from: 'epic' | 'containers' | 'review' | 'mine' | 'failing'
  refs: readonly string[]
}

export interface Sifting {
  query: string
  /**
   * The facets switched on in the `hide` group. A row with any of them is
   * hidden. Ids the facets module does not know are already dropped by
   * `hiddenIn`, so a stored choice from a newer or older vocabulary narrows
   * nothing rather than everything.
   */
  hidden: readonly Facet[]
  /**
   * The refs the scope group narrows to, or `null` for "not narrowed by it".
   *
   * ## On by default, which is the first group here that is
   *
   * Issue #1 is the argument. On a real project the list held every one of
   * 466 references while the epic on the canvas named about 80, and a reader
   * could not tell which belonged to the work in front of them. So the
   * fallback of the scope group — the option the host stores by not storing
   * anything — is `epic`, and "Everything" is the press away from it.
   *
   * `null` in two cases: the reader chose Everything, or the scope has nothing
   * to narrow to yet — no epic is open, or what it names has not been read.
   * The second is deliberate: a scope that hid every row while the epic was
   * still being asked about would draw an empty list for the length of a round
   * trip, and one whose read was refused would draw it forever. The heading
   * says which scope is in force, so a list that is NOT narrowed says so too.
   *
   * `[]` is different: an epic that names nothing, or picked containers that
   * show nothing. That hides every row, and `app.tsx` draws `NothingInScope`
   * for it rather than an empty list.
   */
  scope: Scope | null
  /**
   * The refs the kehikko group narrows to, or `null` for "not narrowed to any".
   *
   * ## The group that holds a list rather than a word
   *
   * The others are choices a person made in this container's header. This one
   * is a choice in the header AND a fact from somewhere else: the person turns
   * it on, and WHAT it narrows to is the canvas selection — the references
   * picked out on this kehikko, in this container or in any other. So the
   * choice is read out of `context.filters` like the rest and the list is read
   * out of `context.selection`, and they are folded together here so that
   * nothing downstream has to know there are two sources.
   *
   * `null` and `[]` are different states and the difference is the feature.
   * `null` is the group at rest. `[]` is the group ON with nothing picked on
   * the canvas, which hides every row — and must not be drawn as an empty list,
   * because nothing is wrong: `app.tsx` draws `NothingPicked` for it.
   */
  picked: readonly string[] | null
  /**
   * The marks people have put on why a ref closed, from `context.dispositions`.
   *
   * Not a choice, but it decides which `closed:*` facet a row has — a mark
   * always wins over the tracker's reason — so it travels with the choice, for
   * the reason `picked` does: `sift`, `hides` and `goto` must all read a row's
   * facets the same way, and the only way to make sure they do is to hand them
   * the same value.
   */
  marks: readonly Disposition[]
  /**
   * `context.parts`: every part of the open epic, the picked ones flagged.
   *
   * The whole list rather than only the picked parts, for the reason the host
   * sends the whole list: the heading names what is picked out of how many.
   * `[]`, or a list with nothing picked, narrows nothing. Not a choice made in
   * this container — see the essay above — so `narrowing` does not read it.
   */
  parts: readonly EpicPart[]
  /**
   * The refs a person has in hand: the canvas's selection, whether or not the
   * `Kehikko` group is narrowing to it.
   *
   * Read by the parts focus and by nothing else. A selected row is drawn
   * whatever parts are picked — it is what `keep` is, in the protocol's rule —
   * and every other narrowing treats it as any row: a person's own filter
   * still hides what they asked it to hide.
   */
  held: readonly string[]
  /**
   * The refs the "Show only" group's role switches narrow to — the union of the roles switched on — or
   * `null` for "not narrowed by role". `null` as well when a role is switched on and the reading does
   * not say who the person is: a role nobody knows narrows nothing, as an epic not read does.
   */
  mine: readonly string[] | null
  /**
   * The instant, in milliseconds, a row's last activity has to be at or after: the "Show only" group's
   * spans and any span typed into the query (`updated:2h`). `null` for "not narrowed by time". See
   * `only.ts`.
   */
  since: number | null
  /** What the role and time switches say, for the heading: `reviewer`, `updated in 6 h`. Empty when neither narrows. */
  only: readonly string[]
  /**
   * The Draft filter (Jalez/kehikko#880): `only` drafts, `none` (not drafts), or `both`, the default.
   * The draft signal is `isDraft` in `review.ts`, the same one ready-for-review reads.
   */
  drafts?: Drafts
}

export const EVERYTHING: Sifting = {
  query: '',
  hidden: [],
  scope: null,
  picked: null,
  marks: [],
  parts: [],
  held: [],
  mine: null,
  since: null,
  only: [],
  drafts: 'both',
}

/**
 * The four group ids, named because three things have to agree on them: the
 * offer, the reading of what the host chose, and the tests. `hide` is the
 * protocol's, so any module offering the same group stores it under the same id.
 */
export const SCOPE = 'scope'
export const HIDE = HIDE_GROUP
export const SEARCH = 'search'
export const KEHIKKO = 'kehikko'

/** The scope group's resting option: what the open epic names, or what the picked containers show. */
export const IN_SCOPE = 'epic'
/** The other option of the scope and kehikko groups, and the one every "show me everything" press asks for. */
export const ALL = 'all'

/**
 * The Scope group's two My role options (review orchestration, C6): the rows
 * where the person is asked to review, and the rows where they have any role.
 *
 * ## Why in the Scope group, and not a fifth
 *
 * `LIMITS.FILTER_GROUPS` is four and all four are spent. Scope already answers
 * "which references", and "what am I asked to review" is a set of references —
 * usually across the whole project, not one epic — so it is one press from the
 * default here, where the Kehikko group (about the canvas pick) would have
 * needed two and the `hide` group is the protocol's facets and takes no other
 * ids. Offered only while the reading says who the person is; see `roleRefs`.
 */
export const REVIEW = 'review'
export const MINE = 'mine'

/**
 * The Scope group's "Pipeline failing" option (issue #38): open changes whose
 * pipeline failed, across the project, for the same reason the My role options
 * are here. Offered only while some row in the reading has a pipeline; see
 * `failingRefs`.
 */
export const FAILING = 'failing'

/**
 * The option of the `kehikko` group that narrows to the canvas selection.
 *
 * ## The `kehikko` group is "Show only" now, and holds the role and time switches too
 *
 * Jalez/kehikko#783 asked for two more narrowings — updated within a span, and
 * my role — that combine with each other and with everything else. A fifth
 * group was not there to take: `LIMITS.FILTER_GROUPS` is four, and raising it
 * would make every released host refuse this module's offer. The Scope group
 * is one answer, so a role there cannot combine with "This epic"; `hide` is the
 * protocol's facets. The kehikko pick was a choice with two options — a switch
 * spelled as a choice — so it became a `toggles` group, `Show only`, and its
 * switches are `Picked here`, `I’m assignee`, `I’m reviewer` and the spans
 * (`only.ts`). Its id stayed `kehikko`, so a container keeps its place; a
 * stored `picked` from before is a string under a toggles group, which the host
 * reads as nothing on, and which this module still reads as the pick.
 */
export const PICKED = 'picked'

/**
 * The Draft filter's two switches in "Show only" (Jalez/kehikko#880): drafts only, not drafts. The
 * four filter groups are spent, and a three-way choice whose middle is "both" is two switches: one on
 * narrows, neither or both on is both, as the role switches already read.
 */
export const DRAFT_ONLY = 'drafts'
export const NOT_DRAFT = 'not-drafts'
export { ASSIGNEE, MY_CHANGES, REVIEWER }

/**
 * The choice that shows every row: Everything in the scope, every other group
 * at rest.
 *
 * Not `{}`, and that is the one place the default-on scope costs something.
 * `{}` puts every group back to its fallback, and the scope's fallback is the
 * epic — so a "Show all" that sent `{}` would show all of the epic. Every press
 * that promises the whole project sends this instead.
 */
export const SHOW_ALL: FilterChoice = { [SCOPE]: ALL }

/** Whether anything is being hidden by choice. Drives the count and what `goto` has to undo. */
export function narrowing(sifting: Sifting): boolean {
  return (
    sifting.query.trim() !== '' ||
    sifting.hidden.length > 0 ||
    sifting.scope !== null ||
    sifting.picked !== null ||
    sifting.mine !== null ||
    sifting.since !== null ||
    (sifting.drafts ?? 'both') !== 'both'
  )
}

/**
 * What one row is, in the facets module's terms, or `null` for a row whose
 * state nobody could read.
 *
 * The row itself. The shared tracker reading spells `kind`, `state`,
 * `stateReason` and `closedByMerge` exactly as `Sighting` does, and
 * `collect.ts` carries them across untouched, so there is nothing to map —
 * which is the whole of why the protocol made a row a sighting.
 *
 * `null` is the rule this module has always kept — a state that could not be
 * read is not `open` — carried into the shared vocabulary: a row with no
 * sighting has no facets, and the facets module's `sift` never hides a row
 * with none. Hiding open issues must not hide an unreadable row, and neither
 * must hiding closed ones.
 */
export function sightingOf(row: Reference): Sighting | null {
  if (row.state === null) return null
  return row as Reference & { state: NonNullable<Reference['state']> }
}

/** Every facet one row has, with a person's mark winning over the tracker's reason. */
export function facetsOfRow(row: Reference, marks: readonly Disposition[]): Facet[] {
  const sighting = sightingOf(row)
  if (!sighting) return []
  return facetsOf(sighting, dispositionOf(row.ref, sighting, marks))
}

/**
 * Which scope the `epic` option means right now, or `null` for "nothing to
 * narrow to".
 *
 * Picked-out containers win over the epic, and that order is the protocol's
 * argument for `containers` rather than this module's: a person ticking
 * containers is aiming at them, here and now, and the epic is the standing
 * answer to "what is on this canvas" when nobody is aiming at anything. So
 * `aimed` — the union of the picked containers' `showing.refs`, or `null` when
 * none is picked — is asked first.
 */
export function scopeOf(epicRefs: readonly string[] | null, aimed: readonly string[] | null): Scope | null {
  if (aimed) return { from: 'containers', refs: aimed }
  if (epicRefs) return { from: 'epic', refs: epicRefs }
  return null
}

/** What else the narrowing is read against, besides the choice: five facts from the canvas. */
export interface Canvas {
  /** `context.selection`. */
  selection?: readonly string[]
  /** What the open epic names, or `null` when no epic is open or it has not been read. */
  epicRefs?: readonly string[] | null
  /** The union of the picked containers' `showing.refs`, or `null` when no container is picked out. */
  aimed?: readonly string[] | null
  /** `context.dispositions`. */
  marks?: readonly Disposition[]
  /** `context.parts`. */
  parts?: readonly EpicPart[]
  /** The refs the My role options narrow to, from the reading; `null` when it does not say who the person is. */
  roles?: RoleRefs | null
  /** The refs "Pipeline failing" narrows to, from the reading; `null` when no row has a pipeline. */
  failing?: readonly string[] | null
  /**
   * The host is on "All epics" (`context.scope: 'project'`, protocol 2.9.0). See `wholeProject`.
   */
  wholeProject?: boolean
  /** What "Updated within" measures back from, in milliseconds. Now, unless a test holds it still. */
  now?: number
}

/**
 * ## "All epics": the scope rests on Everything, and comes back to the epic by itself
 *
 * With the host on every epic at once there is no ONE epic for "This epic" to name, and the
 * project's whole reading is what the person asked to see. So while `wholeProject` is true the
 * scope group is offered with Everything as its resting option (`fallback`) and without "This
 * epic" — the host draws Everything chosen, and the list shows every row — and the stored choice
 * is not written: nothing here calls `filters.set`. When an epic is picked again the offer has
 * "This epic" back as its fallback, and the list is on the epic's scope again by itself.
 *
 * Picked containers still narrow while any are picked (the option is offered, labelled so), and
 * the My role options are offered as ever: both are about references, not about one epic.
 */
export function restsOnEverything(canvas: Canvas): boolean {
  return canvas.wholeProject === true
}

/**
 * What this module offers to be narrowed by, or `null` for "nothing to say yet".
 *
 * ## Three answers, and the third is the one that is easy to leave out
 *
 * An empty offer is a CLAIM — "there is nothing here to narrow by" — and the
 * host acts on it by withdrawing the control and pruning this container's stored
 * choice. That is right for a project whose tracker is genuinely empty, and it
 * is catastrophic before a reading has arrived: the effect that sends this first
 * runs on mount, with no rows, and a module that answered `[]` there would erase
 * the remembered choice on every single load. So `read` is the caller's answer
 * to "has a reading actually arrived", and until it has, this returns `null` and
 * the caller sends nothing at all.
 *
 * `hidden` is what the `hide` group has on now, so that a facet counted zero
 * stays offered while it is on — see `offer` in the facets module.
 */
export function offer(
  rows: readonly Reference[],
  read: boolean,
  canvas: Canvas = {},
  hidden: readonly string[] = [],
): FilterGroup[] | null {
  if (!read) return null
  if (rows.length === 0) return []
  const { selection = [], epicRefs = null, aimed = null, marks = [], roles = null, failing = null } = canvas
  const whole = restsOnEverything(canvas)
  const reach = (refs: readonly string[]) => {
    const here = new Set(refs)
    return rows.filter((row) => here.has(row.ref)).length
  }

  /*
   * The scope, which is offered whole — both options, whatever the counts —
   * because its fallback is the option that narrows, and a group whose fallback
   * had been dropped is an offer the protocol's own schema refuses.
   *
   * The `epic` option's word says which scope it means right now, because the
   * same press means two things: what the picked containers show, while any
   * are picked, and what the epic names otherwise. A label that said "This
   * epic" while the list was narrowed to two picked containers would be the
   * header describing a list that is not on screen. When there is nothing to
   * narrow to yet it says so instead of a count, because `This epic 0` would
   * read as "the epic names nothing".
   */
  const scope = scopeOf(epicRefs, aimed)
  const scoped = !scope
    ? 'This epic (not read)'
    : scope.from === 'containers'
      ? `Picked containers ${reach(scope.refs)}`
      : `This epic ${reach(scope.refs)}`
  const scopeGroup: FilterGroup = {
    id: SCOPE,
    label: 'Scope',
    options: [
      /* On "All epics" there is no epic to scope to; picked containers still are one. */
      ...(whole ? (aimed ? [{ id: IN_SCOPE, label: `Picked containers ${reach(aimed)}` }] : []) : [{ id: IN_SCOPE, label: scoped }]),
      { id: ALL, label: whole ? `Everything (all epics) ${rows.length}` : `Everything ${rows.length}` },
      /* Whatever the counts, like the rest of this group: `Asked to review 0`
         is the answer to the question somebody opened the menu with. */
      ...(roles
        ? [
            { id: REVIEW, label: `Asked to review ${roles.review.length}` },
            { id: MINE, label: `Mine, any role ${roles.mine.length}` },
          ]
        : []),
      ...(failing ? [{ id: FAILING, label: `Pipeline failing ${failing.length}` }] : []),
    ],
    fallback: whole ? ALL : IN_SCOPE,
  }

  /*
   * The kehikko pick, which is always offered whole — both options, whatever
   * the count. Dropping `Picked here 0` when the selection emptied would make
   * the host reconcile the stored choice back to `Everything`, and the filter
   * would silently switch itself OFF and stay off when the next pick arrived.
   * A control that switches itself off is a control the person does not hold.
   *
   * The count is of the ROWS the selection reaches, not of the selection: a
   * pick can name references this project's tracker does not hold.
   */
  /*
   * The role and time switches beside it (see `PICKED`), always offered whole for
   * the same reason: a switch that is on and no longer offered is dropped by the
   * host, and would silently switch itself off. The roles only while the reading
   * says who the person is, as in the Scope group. The time counts are taken now
   * and go stale until the next reading: nothing here ticks.
   */
  const now = canvas.now ?? Date.now()
  const since = (cutoff: number) => rows.filter((row) => (activeAt(row) ?? -Infinity) >= cutoff).length
  const kehikko: FilterGroup = {
    id: KEHIKKO,
    label: 'Show only',
    kind: 'toggles',
    options: [
      { id: PICKED, label: `Picked here ${reach(selection)}` },
      ...(roles
        ? [
            { id: MY_CHANGES, label: `My changes ${roles.author.length}` },
            { id: ASSIGNEE, label: `I’m assignee ${roles.assignee.length}` },
            { id: REVIEWER, label: `I’m reviewer ${roles.reviewer.length}` },
          ]
        : []),
      ...SPANS.map((one) => ({ id: one.id, label: `${one.label} ${since(cutoffOf(one.span, now))}` })),
      /* Offered whole, like the rest of this group: a switch on and then dropped would switch itself off. */
      { id: DRAFT_ONLY, label: `Drafts ${rows.filter(isDraft).length}` },
      { id: NOT_DRAFT, label: `Not drafts ${rows.filter((row) => !isDraft(row)).length}` },
    ],
  }

  /* The shared vocabulary, counted over the whole reading with the marks in
     force — a ref somebody marked `wont-do` is counted under "won't do", not
     under the tracker's guess. */
  const hide = offerFacets({ counts: countFacets(rows, (row) => facetsOfRow(row, marks)), hidden })

  return [
    scopeGroup,
    kehikko,
    hide,
    /*
     * The typed query, whose label is doing two jobs at once: the host uses it
     * as both the input's placeholder and its accessible name, so it says what
     * this search LOOKS AT. No count in it — the number a reader wants about a
     * query changes on every keystroke, and is drawn in the page instead.
     */
    { id: SEARCH, label: SEARCH_LABEL, kind: 'text', options: [] },
  ]
}

/**
 * The typed query's label, which the host uses as its placeholder and accessible name: what the
 * search looks at, and that a span can be typed (`updated:2h`, `only.ts`). At most `FILTER_LABEL`.
 */
export const SEARCH_LABEL = 'Number, title, label, person or updated:2h'

/** The switches on in the `kehikko` group: a list, or the pick as it was stored before it was one. */
function switchesIn(value: string | readonly string[] | undefined): Set<string> {
  if (Array.isArray(value)) return new Set(value)
  return new Set(value === PICKED ? [PICKED] : [])
}

/** The words of a query that are not a typed span. */
function termsOf(query: string): string[] {
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter((term) => term && !spanIn(term))
}

/**
 * The role and time switches, and any typed span, as one narrowing. See `only.ts`.
 *
 * Several spans switched on are the widest of them (any is enough); a typed span narrows on top of
 * them, as every group narrows on top of the others.
 */
function onlyOf(on: ReadonlySet<string>, query: string, roles: RoleRefs | null, now: number): Pick<Sifting, 'mine' | 'since' | 'only' | 'drafts'> {
  const only: string[] = []
  const assignee = on.has(ASSIGNEE)
  const reviewer = on.has(REVIEWER)
  const author = on.has(MY_CHANGES)
  let mine: string[] | null = null
  if (roles && (assignee || reviewer || author)) {
    mine = [...new Set([...(author ? roles.author : []), ...(assignee ? roles.assignee : []), ...(reviewer ? roles.reviewer : [])])]
    only.push(rolesSaid({ author, assignee, reviewer })!)
  }
  const cutoffs: number[] = []
  const widest = SPANS.filter((one) => on.has(one.id)).sort((a, b) => cutoffOf(a.span, now) - cutoffOf(b.span, now))[0]
  if (widest) {
    cutoffs.push(cutoffOf(widest.span, now))
    only.push(widest.said)
  }
  for (const term of query.split(/\s+/)) {
    const typed = spanIn(term)
    if (!typed) continue
    cutoffs.push(cutoffOf(typed.span, now))
    only.push(typed.said)
  }
  const drafts: Drafts = on.has(DRAFT_ONLY) === on.has(NOT_DRAFT) ? 'both' : on.has(DRAFT_ONLY) ? 'only' : 'none'
  if (drafts !== 'both') only.push(drafts === 'only' ? 'drafts' : 'not drafts')
  return { mine, since: cutoffs.length ? Math.max(...cutoffs) : null, only, drafts }
}

/**
 * The whole narrowing, read out of what the host says this container is set to
 * and what the canvas is showing.
 *
 * Lenient about what arrives, and that is required rather than defensive. The
 * host reconciles a stored choice against what a module offers, but it cannot
 * do that before the module has offered anything, and the greeting goes first —
 * so the first choice this page ever receives may name an option from a version
 * of itself that no longer exists. A container stored under the old `kind` and
 * `state` groups arrives as `{ kind: 'issue', state: 'closed' }`; neither is a
 * group this reads any more, so both narrow nothing, and the host prunes them
 * the moment the new offer lands. A `hide` that arrives as a string rather than
 * a list is the resting state too — `hiddenIn` says so.
 *
 * The query is clipped rather than dropped, on the protocol's own bound. A
 * clipped query is still a query; a dropped one is a filter that silently stops
 * working the first time somebody pastes something long into it.
 */
export function siftingOf(chosen: FilterChoice, canvas: Canvas = {}): Sifting {
  const { selection = [], epicRefs = null, aimed = null, marks = [], parts = [], roles = null, failing = null } = canvas
  const query = chosen[SEARCH]
  const typed = typeof query === 'string' ? query.slice(0, LIMITS.FILTER_TEXT) : ''
  const on = switchesIn(chosen[KEHIKKO])
  const scope = chosen[SCOPE]
  /* "All epics": Everything unless a person asked for picked containers or a role. See `restsOnEverything`. */
  const whole = restsOnEverything(canvas)
  return {
    query: typed,
    hidden: hiddenIn(chosen, HIDE),
    /* Anything but an explicit `all` is the resting option, which narrows. */
    /* A My role option narrows to the rows the reading says; with no word on
       who the person is it narrows nothing, as an epic not read does. */
    scope:
      scope === ALL || (whole && scope !== REVIEW && scope !== MINE && scope !== FAILING && !(scope === IN_SCOPE && aimed))
        ? null
        : scope === FAILING
          ? failing
            ? { from: FAILING, refs: [...failing] }
            : null
        : scope === REVIEW || scope === MINE
          ? roles
            ? { from: scope, refs: [...roles[scope]] }
            : null
          : copied(scopeOf(epicRefs, aimed)),
    /* Copied, so that a sifting is a value: the arrays the host handed over are
       state elsewhere and a later context replaces them. */
    picked: on.has(PICKED) ? [...selection] : null,
    marks: [...marks],
    parts: [...parts],
    held: [...selection],
    ...onlyOf(on, typed, roles, canvas.now ?? Date.now()),
  }
}

const copied = (scope: Scope | null): Scope | null => (scope ? { from: scope.from, refs: [...scope.refs] } : null)

/**
 * Every word has to match something; the words do not have to match the same
 * thing.
 *
 * `jaakko rbac` finds the change `jaakko` wrote about `rbac` — one word from the
 * people, one from the title — which is how somebody looking for a reference
 * they half remember actually types. The haystack includes the identifier, the
 * title, every label and every person; `1848` finds `!1848`, and so does
 * `!1848`, because the spelling is in the haystack exactly as it is drawn.
 */
function matches(row: Reference, terms: string[]): boolean {
  if (!terms.length) return true
  const hay = [row.ref, row.title, ...row.labels, ...row.people].join(' ').toLowerCase()
  return terms.every((term) => hay.includes(term))
}

/**
 * Whether this narrowing would hide this row.
 *
 * Written in terms of `sift` rather than beside it, because two implementations
 * of "is this row hidden" is exactly the pair that would drift and leave `goto`
 * answering `found: true` about an invisible row.
 */
export function hides(sifting: Sifting, row: Reference): boolean {
  return sift([row], sifting).length === 0
}

/**
 * Whether the kehikko group alone is hiding every row: it is on, and nothing
 * the canvas has picked is in this reading.
 *
 * Asked so that the page can say the right sentence: the remedy for an empty
 * pick is to pick something, not to loosen a menu.
 */
export function nothingPicked(rows: readonly Reference[], sifting: Sifting): boolean {
  if (sifting.picked === null) return false
  return sift(rows, { ...EVERYTHING, picked: sifting.picked }).length === 0
}

/**
 * Whether the scope alone is hiding every row: the epic names nothing this
 * reading holds, or the picked containers show nothing it holds.
 *
 * The same reasoning as `nothingPicked`, and the more common case of the two —
 * an epic whose steps cite GitLab issues over a project whose tracker read only
 * GitHub, say. "Nothing here matches what you asked for" would be wrong about
 * that: nobody asked for anything, because the scope is on by default.
 */
export function nothingInScope(rows: readonly Reference[], sifting: Sifting): boolean {
  if (sifting.scope === null) return false
  return sift(rows, { ...EVERYTHING, scope: sifting.scope }).length === 0
}

/**
 * What the parts focus is doing to this list, for the one sentence an emptied
 * list says: `null` when nothing is picked out.
 *
 * `outside` is counted against what the REST of the narrowing would draw, not
 * against the whole reading. "14 outside the picked parts" then means fourteen
 * rows that would be on screen this minute if no part were picked — the number
 * a reader wondering where their row went can act on — where a count over the
 * reading would fold in every row the scope and the toggles were hiding
 * anyway, and say four hundred about a list that was never going to show them.
 * `shown + outside` is exactly the list as it was before the focus.
 *
 * The numbers are the protocol's (`narrowToFocus`), so that no two modules
 * count two ways.
 */
export interface Focus {
  /** What a person calls each picked part — its heading, or its id where it has none — in the epic's order. */
  picked: string[]
  shown: number
  outside: number
  /** The protocol's sentence for a list the focus emptied; `''` while the focus leaves any row. */
  empty: string
}

/** What one row is called in the protocol's sentence for an empty view. */
export const NOUN = 'reference'

/**
 * What ties a row to a part: the reference it is. THE anchor function of this module.
 *
 * And, for a change that is part of an issue ("Part of #3912", protocol 2.26.0), that issue too: a
 * part that lists `#3912` shows the work on it. Only that way round — see `withContributions`.
 */
export const anchorOf = (row: { ref: string; partOf?: readonly string[]; closes?: readonly string[] }): Anchors => {
  const up = [...(row.partOf ?? []), ...(row.closes ?? [])]
  return up.length ? [{ ref: row.ref }, ...up.map((ref) => ({ ref }))] : { ref: row.ref }
}

/** The rows the picked parts leave, by the protocol's rule, with what is in hand kept. Every row when nothing is picked. */
function inFocus<Row extends { ref: string }>(rows: readonly Row[], sifting: Sifting) {
  const held = new Set(sifting.held)
  return narrowToFocus(sifting.parts, rows, anchorOf, { keep: (row) => held.has(row.ref) })
}

/** Whether the picked parts alone are what keeps this row from being drawn. */
export function outOfFocus(sifting: Sifting, row: Reference): boolean {
  return inFocus([row], sifting).shown.length === 0
}

export function focusOf(rows: readonly Reference[], sifting: Sifting): Focus | null {
  if (!isFocused(sifting.parts)) return null
  const unfocused = sift(rows, { ...sifting, parts: [] })
  const { shown, outside } = inFocus(unfocused, sifting)
  return {
    picked: pickedParts(sifting.parts).map((part) => part.heading || part.id),
    shown: shown.length,
    outside,
    empty: unfocused.length > 0 && shown.length === 0 ? emptySaid(sifting.parts, NOUN) : '',
  }
}

/**
 * The rows to draw, in the order `collect` put them.
 *
 * Order is never changed here. A filter that also reordered would mean pressing
 * a toggle moves every remaining row, and the reader loses the place they had
 * just found.
 */
export function sift(rows: readonly Reference[], sifting: Sifting): Reference[] {
  const terms = termsOf(sifting.query)
  const mine = sifting.mine === null ? null : new Set(sifting.mine)
  const since = sifting.since
  const picked = sifting.picked === null ? null : new Set(sifting.picked)
  const scope = sifting.scope === null ? null : new Set(sifting.scope.refs)
  /* The parts picked out in the host's bar, first, and by the protocol's own
     rule over the list: every row when none is picked; otherwise the rows a
     picked part lists and the ones a person has selected. `focusOf` counts
     what it put aside. */
  const narrowed = inFocus(rows, sifting).shown.filter((row) => {
    /* Exact strings, on both sides. `gh#41` and `#41` are two different
       references, and every module on this canvas spells them the way this
       list draws them — see `select` in `use-kehikot.ts` — so normalising here
       would show a row for a pick that was never about it. */
    if (scope && !scope.has(row.ref)) return false
    if (picked && !picked.has(row.ref)) return false
    if (mine && !mine.has(row.ref)) return false
    if (since !== null && (activeAt(row) ?? -Infinity) < since) return false
    if (!draftsShown(row, sifting.drafts ?? 'both')) return false
    return matches(row, terms)
  })
  /* The toggles through the facets module's own `sift`, so that "a row with no
     facets is never hidden" is its rule and not a copy of it. It keeps order. */
  return siftFacets(narrowed, sifting.hidden, (row) => facetsOfRow(row, sifting.marks)).kept
}

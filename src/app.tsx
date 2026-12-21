import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { TrackerSource } from 'kehikot-module-protocol'
import { probeServer } from 'kehikot-module-protocol/client'
import { Cover, coverFor, useServerStanding } from 'kehikot-module-protocol/client/react'

import { Recap } from '@/view/recap.tsx'
import { ID } from '../manifest.ts'
import { collect } from '@/live/collect.ts'
import { copiedSaid, copyPayloadLater, selectedInOrder, urlsOf, type Copied } from '@/live/copy.ts'
import { filedAt, hasNewActivity, isUnseen, markSeen, oneUpFits, oneUpOrder, positionSaid, seenOf, type SeenBook } from '@/live/one-up.ts'
import { avatarHostsOfReading, pinImagePolicy } from '@/live/faces.ts'
import { reading, writing, type QuietBook } from '@/live/keep.ts'
import { closing, shownTroubles, stillFailing, troubleSaid } from '@/live/trouble.ts'
import { failingRefs } from '@/live/pipeline.ts'
import { roleRefs } from '@/live/roles.ts'
import { epicsFor, type EpicsReading, type EpicsState } from '@/live/epics.ts'
import { withContributions } from '@/live/ties.ts'
import { LOADING_REFERENCES, drawnOf } from '@/live/drawn.ts'
import { declaresFooter, footerItems, footerPressed } from '@/live/footer.ts'
import { DEFAULT_ORDER, groupItem, groupPressed, order, orderItem, orderPressed, type Ordering } from '@/live/order.ts'
import { groupBySpace } from '@/live/list-copy.ts'
import {
  KEHIKKO,
  PICKED,
  SHOW_ALL,
  focusOf,
  outOfFocus,
  hides,
  narrowing,
  nothingInScope,
  nothingPicked,
  offer,
  sift,
  siftingOf,
} from '@/live/sift.ts'
import { useKehikot, type GotoHandler, type Settled } from '@/wire/use-kehikot.ts'
import {
  Asking,
  NothingFound,
  NothingInFocus,
  NothingInScope,
  NothingMatches,
  NothingPicked,
  Troubled,
} from '@/view/absence.tsx'
import { ReadingUrls, StackChoice, takesCopyKey, useCopied } from '@/view/copy-many.tsx'
import { buildCopy, choosesSelected, copiedOf, DEFAULT_CHOICE, leftSaid, nothingSaid, rowsFor, type Built, type CopyAsks, type CopyChoice } from '@/live/copy-choice.ts'
import { CopyMenu } from '@/view/copy-menu.tsx'
import { Enricher } from '@/live/enrich.ts'
import { decorate } from '@/live/for-review.ts'
import type { Reference } from '@/live/reference.ts'
import { liveReader } from '@/wire/live.ts'
import { ownersReader } from '@/wire/owners.ts'
import { Heading } from '@/view/heading.tsx'
import { SelectAllButton, SelectionMenu, type SelectAll } from '@/view/selection-menu.tsx'
import { ReviewDialog } from '@/view/review-list.tsx'
import { allShown } from '@/live/select-all.ts'
import { followPicks } from '@/wire/picks.ts'
import { batchNote, batchNoun, batchOf, batchRefs, spaceOptions, type BatchNote } from '@/live/batch.ts'
import { BatchNoteLine, ShownMenu, type Batch } from '@/view/batch-menu.tsx'
import { ReferenceList } from '@/view/reference-list.tsx'
import { SourceTrouble } from '@/view/sources.tsx'
import { ItemMenu, useItemMenu } from '@/view/item-menu.tsx'
import { OneUp } from '@/view/one-up.tsx'

/**
 * The composition, and only the composition.
 *
 * Every hard thing this app does is somewhere else: the wire in `wire/`, the
 * questions to the host's shared tracker reading in `src/live/ask.ts`, the
 * reading of a reading in
 * `src/live/collect.ts`, the narrowing in `src/live/sift.ts`, the words for each
 * absence in `src/view/absence.tsx`. What is left here is the one job nothing
 * else can do — deciding which of them the reader is looking at — and that
 * decision is a single run of `if`s over `Sight`, which is the shape it should
 * be. If this file ever grows a second concern, the concern is in the wrong
 * file.
 */

/** How long a card stays on screen before its activity counts as seen. */
/** No sources, one array, so a memo over it does not change on every render. */
const NO_SOURCES: readonly TrackerSource[] = []

const SEEN_AFTER_MS = 800

/** The words for an item-menu copy the clipboard refused. */
export const MENU_REFUSED = 'The clipboard did not take that copy.'

/** One row, in CSS pixels. Stated once, because two places believe it: the row's height and the height we ask for. */
const ROW_HEIGHT = 36

/**
 * The tallest frame this app will ask for.
 *
 * A module can ask for its full content height, and with four hundred rows that
 * is fourteen thousand pixels — a host page with a scrollbar the length of a
 * street, inside which this list has no scrollbar of its own, so the reader
 * scrolls the host to read the module and loses the container's own header —
 * and its filter control — off the top on the way. Asking for a height the list
 * is worth reading in, and scrolling inside it, keeps the count and the column
 * headings on screen while somebody works through four hundred rows. The host clamps whatever we ask for regardless;
 * this is the number we mean.
 */
const TALLEST = 720

/**
 * The whole page. It takes nothing: every row comes from the host, over the
 * same bridge as everything else, so `test/app.test.tsx` drives the whole
 * composition by being the host — no server, no subprocess and no network.
 */
export function App() {
  /**
   * The order, which is the only setting this page still holds.
   *
   * The scope, the toggles and the typed query are all the host's now — offered as
   * `kehikot.filters`, drawn in the container's own header, and sent back in
   * `context.filters`. There is no local copy of any of them, for the same
   * reason there is no local copy of the selection: a second answer would go
   * stale on its own schedule, and a page that drew what it asked for rather
   * than what the host settled on would disagree with the header in exactly the
   * cases that matter.
   *
   * The order stays because it is not a filter. It hides nothing, so the host
   * neither draws it nor remembers it, and it is the View menu's "Sort by"
   * switch (`kehikot.header`), which costs no row of its own.
   */
  const [ordering, setOrdering] = useState<Ordering>(DEFAULT_ORDER)
  /* "Group by space": a heading per space in the list itself (`groupBySpace`, the copy's rule). Kept with the order. */
  const [grouped, setGrouped] = useState(false)
  const [landedOn, setLandedOn] = useState<string | null>(null)
  /**
   * Why the last `filters.set` did not take, if it did not.
   *
   * The host may decline — the container is pinned, or is not on the kehikko
   * that is open — and every way this page has of putting the narrowing back
   * goes through that one call now. Held so the page can say what did not
   * happen, in the host's own words, beside the list. Null the moment anything
   * is asked again.
   */
  const [filterRefused, setFilterRefused] = useState<string | null>(null)
  const frame = useRef<HTMLDivElement>(null)
  const server = useServerStanding()

  /**
   * The `goto` handler, reached through a ref so that the bridge can be
   * connected before the handler exists.
   *
   * Answering a walk now needs `setFilters`, which comes out of `useKehikot`,
   * which is handed the handler — so one of the two has to be indirect. It is
   * this one, because `use-kehikot.ts` already reads the newest handler out of a
   * ref on every `goto` for its own reason (a listener rebuilt on every render
   * would be a torn-down listener during the millisecond a host chose to greet
   * in). This trampoline is stable and the thing it calls is not, which is
   * exactly the arrangement that file expects.
   */
  const walk = useRef<GotoHandler>(() => {})
  const onGoto = useCallback<GotoHandler>((message, answer) => walk.current(message, answer), [])
  const [recapProject, showRecap] = useState<string | null>(null)

  /* A press on the footer the host draws, reached through a ref for the same reason as `walk`:
     what it acts on (the selection, the copy) is defined below the bridge. */
  const footerPress = useRef<(item: string, value: unknown, carried?: 'copy' | 'open') => Promise<string | void> | string>(
    () => 'This app has nothing in its footer yet.',
  )

  const {
    sight,
    where,
    projectPath,
    busy,
    read,
    refresh,
    refreshNote,
    resize,
    selection,
    select,
    selectionRefused,
    chosen,
    offerFilters,
    header,
    footer,
    drawsFooter,
    hostCarries,
    refreshable,
    setFilters,
    kept,
    keep,
    epicRefs,
    aimed,
    instance,
    marks,
    parts,
    wholeProject,
    openAddress,
    readEpics,
    goToEpic,
    askDetail,
    mergeHistory,
    inboxAct,
    ready,
    loading,
  } = useKehikot(ID, onGoto, ({ item, value, place, carried }) => {
    if (place === 'footer') return footerPress.current(item, value, carried)
    if (item === 'recap') {
      if (sight.at !== 'read') return 'Wait for the project reading.'
      showRecap(sight.project)
      return
    }
    const group = groupPressed(item, value)
    if (group !== null) return void setGrouped(group)
    const asked = orderPressed(item, value)
    if (!asked) return `Nothing here sorts by ${String(value)}.`
    setOrdering(asked)
  })

  /**
   * Every row of the current reading, before any narrowing.
   *
   * Held apart from the sifted list because three things need the whole of it:
   * the count that says how much is hidden, the "show all" that puts it back,
   * and `goto`, which has to be able to find a reference the filter is hiding.
   *
   * ## Derived in the same render as `sight`, never an effect behind it
   *
   * It used to be state set by an effect on `sight`, which left one commit in
   * which `sight.at` was already `'read'` and `rows` was still `[]`. The offer
   * below ran in that commit and said `[]` — "there is nothing here to narrow
   * by" — and the host, which keeps this container's filters and prunes them
   * against every offer, wrote `{}` over them. Every reload, every module
   * restart and every app start forgot the filters, and the next offer a
   * millisecond later had nothing left to restore. A memo cannot be a render
   * behind what it is made from, so that commit no longer exists.
   */
  const collected = useMemo(() => {
    if (sight.at !== 'read') return []
    /* Pinned here, before the first row with a face is drawn, so no picture is
       ever asked for outside the page's image policy. Once per page: a second
       call is a no-op (see `pinImagePolicy`). */
    pinImagePolicy(avatarHostsOfReading(sight.reading))
    return collect(sight.reading.rows)
  }, [sight])

  /*
   * The Space and Reviewer columns (Jalez/kehikko#880). The spaces are the last reading of them that
   * answered, kept while a new one is out, so the column does not blink. The reviewer is the
   * summary's rules for every change, and the rest (`enrich.ts`) for the rows selected or copied,
   * never for every row on a refresh; `enriched` moves when a lazy answer lands.
   */
  const [spacesKept, setSpacesKept] = useState<EpicsReading | null>(null)
  const [enriched, setEnriched] = useState(0)
  const enricher = useMemo(
    () => (where === 'hosted' ? new Enricher({ detail: askDetail, owners: ownersReader(projectPath) }) : null),
    [where, askDetail, projectPath],
  )
  const rows = useMemo(
    () => decorate(collected, where === 'hosted' ? spacesKept : null, enricher ? (row) => enricher.known(row) : undefined),
    /* `enriched` is not read here: it is what says the enricher learned something. */
    [collected, where, spacesKept, enricher, enriched],
  )

  /**
   * The whole narrowing, which is entirely the host's now.
   *
   * Read on every render rather than stored, because storing it would be the
   * local copy `chosen` exists to avoid. Everything downstream — `sift`, the
   * count, `narrowing`, `goto` — takes this and cannot tell one group from
   * another, which is right: a reader looking at four rows of four hundred does
   * not care which of the four controls did it.
   *
   * The canvas is the second input, and five facts in it arrive from
   * elsewhere: the selection, which the `Kehikko` group narrows to while it
   * is on; what the open epic names and what the picked-out containers show,
   * which the scope narrows to by default; the marks people put on why a
   * reference closed, which decide which `closed:*` facet a row has; and the
   * parts of the epic picked out in the host's bar, which narrow the list to
   * the refs those parts list. Those are the reactions the manifest declares.
   * See `Sifting` in `sift.ts`.
   */
  /* The refs the Scope group's My role options narrow to, read off the rows. */
  const roles = useMemo(() => roleRefs(rows), [rows])
  const failing = useMemo(() => failingRefs(rows), [rows])
  /* What "This epic" reaches: the refs it names, and the changes on the list that are part of or close one of
     them ("Part of #3912", protocol 2.26.0; "Closes #3913"), so a partial merge request is shown with its issue. The
     same list from a host that does not say. See `withContributions` in `ties.ts`. */
  const inEpic = useMemo(() => (epicRefs ? withContributions(epicRefs, rows) : null), [epicRefs, rows])
  const inAimed = useMemo(() => (aimed ? withContributions(aimed, rows) : null), [aimed, rows])
  const canvas = useMemo(
    () => ({ selection, epicRefs: inEpic, aimed: inAimed, marks, parts, roles, failing, wholeProject }),
    [selection, inEpic, inAimed, marks, parts, roles, failing, wholeProject],
  )
  const sifting = useMemo(() => siftingOf(chosen, canvas), [chosen, canvas])

  /**
   * What this module can be narrowed by, announced whenever the words change.
   *
   * The words carry counts — `Issues 17` — so "whenever the words change" is
   * "whenever a reading changes", which is what this effect depends on. The
   * counts are over the whole reading and ignore the query, deliberately;
   * otherwise this would re-send the whole offer on every keystroke to keep a
   * number current in a menu that is usually closed. See `offer` in `sift.ts`.
   *
   * `null` is "nothing to say yet" and is NOT sent. An empty offer is a claim
   * the host acts on by pruning this container's stored choice, and making that
   * claim before a reading has arrived would erase the remembered filter on
   * every single load — the setting would appear to work perfectly and be
   * forgotten every time the page was reloaded. An empty ARRAY is a different
   * message and is sent: a project whose tracker holds nothing has genuinely
   * nothing to be narrowed by, and the control should go away rather than sit
   * there offering `Issues 0`.
   */
  useEffect(() => {
    /* And on every change to the canvas, because `Picked here 3` and `This
       epic 37` are counts of rows a pick or a scope reaches; and on every
       change to what is hidden, because a facet counted zero stays offered
       only while it is on. See `offer`. */
    const groups = offer(rows, sight.at === 'read', canvas, sifting.hidden)
    if (groups) offerFilters(groups)
  }, [rows, sight.at, canvas, sifting.hidden, offerFilters])

  /**
   * The order, declared as the container's View menu (`kehikot.header`).
   *
   * Declared again whenever it changes, because the module owns the state and
   * the host remembers nothing of it. A press — from the menu, or an agent's —
   * lands in the handler passed to `useKehikot` and sets `ordering`, which is
   * also the one thing written back to be remembered.
   */
  useEffect(() => {
    header([
      orderItem(ordering),
      groupItem(grouped),
      { kind: 'run', id: 'recap', label: 'Recap', pinned: true, surface: 'fullscreen' },
    ])
  }, [ordering, grouped, header])

  /**
   * What this page says about being read again, which is the whole of the
   * host's refresh control.
   *
   * Three facts, re-announced whenever any of them changes, and the middle one
   * is why this message exists at all.
   *
   * **`can`** — there is something to read. False when no project has been
   * named, because the host reads trackers for a project, and a refresh button
   * over a page that says "a host is here and it named no project folder"
   * is a button that cannot work. It is also false while nothing has greeted us
   * yet, which is silent anyway.
   *
   * **`at`** — when the shared reading last changed, as the reading says, and
   * NOT when this page last asked. A source that failed keeps its older rows,
   * and the reading's `at` is the honest date of what is on screen; the
   * per-source dates and errors are drawn under the heading.
   *
   * **`busy`** — something is being read: this page's question, a refresh it
   * asked for, or the host reading on its own account. The host disables its
   * own button and spins its own icon on this.
   */
  useEffect(() => {
    const at = sight.at === 'read' ? sight.reading.at : null
    refreshable({ can: sight.at === 'read' || sight.at === 'trouble' || sight.at === 'asking', at, busy })
  }, [sight, busy, refreshable])

  /**
   * One press puts everything back — including the two thirds this page does not
   * hold.
   *
   * One call, because `filters.set` takes a whole choice and `SHOW_ALL` is
   * exactly "clear the narrowing" — the scope on Everything and every other
   * group back to its resting option, the typed query included, since an empty
   * string is how a text group says it is at rest. Not `{}`, which would put
   * the scope back on the epic: see `SHOW_ALL` in `sift.ts`. Per-group
   * clearing would produce a context per group and a page seen part-way
   * through its own reset.
   *
   * This is now the only way this page can undo anything it is showing, and
   * that is the shape of the whole change: nothing here holds a filter, so
   * nothing here can clear one on its own. It reaches all three where it used
   * to reach one, which is why the promise is stronger than it was rather than
   * weaker.
   *
   * The host may decline, and then this says so rather than pretending. That is
   * the honest half of a request: silently doing nothing would teach a reader
   * that the control does not work.
   */
  const clearAll = useCallback(async (): Promise<Settled> => {
    setFilterRefused(null)
    const settled = await setFilters(SHOW_ALL)
    if (!settled.ok) setFilterRefused(settled.why)
    return settled
  }, [setFilters])

  /**
   * Turn off the narrowing to picks, and nothing else.
   *
   * The one press `NothingPicked` offers, and it is deliberately not `clearAll`:
   * a person looking at open issues who turned on "picked here" and then
   * cleared the canvas selection wants their open issues back, not every row in
   * the project. So the whole choice is re-sent with only this group at rest —
   * `filters.set` takes a whole choice, and leaving a key out is how a group is
   * put back to its fallback. The same refusal handling as `clearAll`, for the
   * same reason.
   */
  const everythingInProject = useCallback(async (): Promise<Settled> => {
    setFilterRefused(null)
    /* Only the pick: the role and time switches in the same group stay as they were. */
    const { [KEHIKKO]: switches, ...rest } = chosen
    const others = Array.isArray(switches) ? switches.filter((id) => id !== PICKED) : []
    const settled = await setFilters(others.length ? { ...rest, [KEHIKKO]: others } : rest)
    if (!settled.ok) setFilterRefused(settled.why)
    return settled
  }, [chosen, setFilters])

  /**
   * Turn the scope to Everything, and nothing else.
   *
   * The press `NothingInScope` offers, for the reason `everythingInProject`
   * above leaves the other groups alone: somebody hiding closed changes whose
   * epic named nothing in this tracker wants the project's open work, not
   * every closed change as well.
   */
  const outOfScope = useCallback(async (): Promise<Settled> => {
    setFilterRefused(null)
    const settled = await setFilters({ ...chosen, ...SHOW_ALL })
    if (!settled.ok) setFilterRefused(settled.why)
    return settled
  }, [chosen, setFilters])

  /**
   * Answering a host that says "go to this reference".
   *
   * Four things happen here that are easy to get wrong and all four matter:
   *
   * 1. **What is hiding the target is cleared.** Answering `found: true` while
   *    the row is filtered out walks the reader to a page where their reference
   *    is invisible, which is worse than the fallback link they would have got
   *    for `found: false`. Every group is the host's now, so all of it is
   *    ASKED for — there is nothing left here to clear locally, which makes this
   *    simpler than it was rather than more fragile.
   * 2. **The answer is read rather than assumed.** What comes back from
   *    `filters.set` is what the host SETTLED on, which is deliberately not what
   *    was asked for. So the settled choice is put back through the same `hides`
   *    the list uses, against the actual row — and only a row that survives that
   *    is answered `found: true`.
   * 3. **A host that declines gets the honest answer, which is the old one.**
   *    `found: false` with the host's own sentence, so a reader gets the
   *    fallback link instead of a page where their reference is not drawn. This
   *    is the behaviour the essay in `sift.ts` used to protect by refusing to
   *    move the control at all; it is protected now by reading a refusal.
   * 4. **`found` is answered from the whole reading, not from what is drawn.**
   *    What is drawn is a function of a narrowing; what exists is not.
   *
   * And a `goto` naming a step rather than a reference is refused rather than
   * answered vaguely. This app lists references and has never known anything
   * about steps.
   *
   * 5. **A row outside the parts focus is refused, and nothing is asked for.**
   *    The parts picked out in the host's bar are not a filter of this
   *    container: `filters.set` does not move them and nothing else this page
   *    can call does. So clearing the filters for such a row would throw away
   *    the reader's narrowing and still land them on a page where the
   *    reference is not drawn. The answer is `found: false` with a sentence
   *    that says where the row is and why it is not on screen.
   */
  walk.current = (message, answer) => {
    if (!message.ref) {
      answer(false, 'This app lists references and knows nothing about steps.')
      return
    }
    const row = rows.find((candidate) => candidate.ref === message.ref)
    if (!row) {
      answer(
        false,
        rows.length
          ? `Nothing in the reading this app is showing names ${message.ref}.`
          : `This app has no reading yet, so it cannot say where ${message.ref} is.`,
      )
      return
    }

    if (outOfFocus(sifting, row)) {
      answer(
        false,
        `${message.ref} is in this list, but it is outside the parts of the epic picked out in the host’s bar, so it is not drawn.`,
      )
      return
    }

    setLandedOn(row.ref)

    /* Nothing is hiding it, so there is nothing to ask for and nothing to wait
       on. The common case, and it answers in the same breath it always did.
       Asked of the row rather than of the narrowing, now that the scope is on
       by default: a walk to a ref the epic names must not throw away the
       scope, the toggles and the query to land on a row that was already
       drawn. */
    if (!narrowing(sifting) || !hides(sifting, row)) {
      answer(true, '')
      return
    }

    setFilterRefused(null)
    void setFilters(SHOW_ALL).then((settled) => {
      if (!settled.ok) {
        setFilterRefused(settled.why)
        answer(
          false,
          `${message.ref} is in this list, and the host would not move this container’s filters off it: ${settled.why}`,
        )
        return
      }
      /* What the host settled on, against this row, through the same function
         the list uses. A settled choice that still hides it is not a success
         with a caveat — it is a walk to an invisible row, which is the one thing
         this handler exists to refuse. */
      if (hides(siftingOf(settled.filters, canvas), row)) {
        answer(false, `${message.ref} is in this list, but this container’s filters are still hiding it.`)
        return
      }
      answer(true, '')
    })
  }

  /**
   * The kept string this page has already acted on.
   *
   * It holds the VALUE rather than a "have we done it yet" flag, and the
   * difference is what happens when a second greeting arrives. A boolean would
   * make the first greeting the only one that could ever restore anything; a
   * greeting means the conversation is new — see the note in `use-kehikot.ts` —
   * and the string that comes with it is authoritative again. Comparing values
   * means a repeated greeting carrying the same string does nothing, which is
   * the behaviour a boolean was reaching for, and a greeting carrying a
   * different one is obeyed, which a boolean would have refused.
   *
   * It guards the write as well: while this is `undefined` nothing has been
   * restored, so writing would save the defaults this component starts with over
   * the settings the host is in the middle of handing back — the memory erased
   * by the very load that was meant to restore it.
   */
  const restored = useRef<string | null | undefined>(undefined)
  /* What each space has seen, by its instance key, for the one-up view's order (`live/one-up.ts`); kept with the order. */
  const [seenBook, setSeenBook] = useState<SeenBook>({})
  /* The copy's checklist (`live/copy-choice.ts`): what a copy takes, as the person left it, kept per container with the order. */
  const [copyChoice, setCopyChoice] = useState<CopyChoice>(DEFAULT_CHOICE)
  /* The read-failure notices closed in each space, by its instance key (`live/trouble.ts`), kept with the order. */
  const [quietBook, setQuietBook] = useState<QuietBook>({})

  useEffect(() => {
    /* `undefined` is "no greeting yet", and it is the whole reason `kept` has
       three values: applying defaults during it looks exactly like applying them
       because the host genuinely had nothing, and only one of those is a
       decision. Standalone, this never fires, `restored` stays undefined, and
       nothing is ever written — which is right, because there is nobody to
       write to. */
    if (kept === undefined || kept === restored.current) return
    restored.current = kept
    /* A host that keeps nothing, or keeps something unreadable, puts the page in
       its defaults rather than leaving whatever is on screen. On a first load
       those are the same thing and the line looks redundant; on a re-greeting
       they are not, and the alternative is a filter that survives the host
       explicitly saying it has forgotten one. */
    const remembered = reading(kept) ?? { ordering: DEFAULT_ORDER }
    setOrdering(remembered.ordering)
    setSeenBook(remembered.seen ?? {})
    setCopyChoice(remembered.copy ?? DEFAULT_CHOICE)
    setGrouped(remembered.grouped === true)
    setQuietBook(remembered.quiet ?? {})
  }, [kept])

  /**
   * Write the order back, a moment after it stops changing.
   *
   * The delay used to be for the query, which changed on every keystroke; the
   * query is the host's now and an order changes on a press, so the four
   * hundred milliseconds are doing much less work than they were. They are kept
   * anyway, because the reason they were chosen has not gone: a person trying
   * two orders in a row should produce one write and not two, and nothing here
   * is waiting on the write.
   *
   * The delay is the client's (`remember`'s `after`), not a timer here: the
   * host keeps the order per instance — this module in one space — and a
   * write still waiting when the person moves to another space is sent for
   * the space it was made in, before that one's order arrives. A timer here
   * was cancelled by the move, and the order chosen just before it was lost.
   */
  useEffect(() => {
    if (restored.current === undefined) return
    const now = writing({ ordering, seen: seenBook, copy: copyChoice, quiet: quietBook, grouped })
    /* Nothing is sent when the settings are still exactly what the host handed
       back. Restoring them sets state, which runs this effect, which would
       otherwise write the same string back on every single load — a call whose
       only possible effect is to overwrite a value with itself, made once per
       page, by every framed copy of this module. */
    if (now === restored.current) return
    restored.current = now
    keep(now, 400)
  }, [ordering, seenBook, copyChoice, quietBook, grouped, keep])

  /**
   * The plain click: this row becomes the whole selection.
   *
   * And clicking the one selected row again clears the selection, which is the
   * only reason there is no "clear selection" button anywhere on this page. A
   * canvas has to be able to get back to nothing selected — the protocol says so
   * explicitly, an empty `refs` is a real call rather than an absence — and the
   * gesture people already reach for is pressing the thing again. A dedicated
   * button would be a control that is useless in the state it is most often
   * seen in, in a strip of chrome this module no longer has at all.
   *
   * It reads `selection` rather than any local memory, so "is this the only one
   * selected" is a question about what the host said, not about what was last
   * clicked here. Two containers disagreeing about that is exactly the failure the
   * round trip exists to prevent.
   */
  const pick = useCallback(
    (ref: string) => {
      const alone = selection.length === 1 && selection[0] === ref
      select(alone ? [] : [ref])
    },
    [selection, select],
  )

  /**
   * The checkbox: add or remove, leaving everything else alone.
   *
   * The order of what is already there is preserved and a new ref goes on the
   * end. It is the order somebody picked things in, it is the only order this
   * page has any information about, and sorting it would mean the list a
   * neighbouring module receives changes shape for reasons the reader did not
   * cause.
   */
  const toggle = useCallback(
    (ref: string) => {
      select(selection.includes(ref) ? selection.filter((other) => other !== ref) : [...selection, ref])
    },
    [selection, select],
  )

  /*
   * An agent's pick (Jalez/kehikko#1107, `live/agent-pick.ts`): `select_references` on this module's
   * door sends the refs here, and this page asks the host to make them the selection, exactly as a
   * tick does. It is the one selection: changed and cleared with the same controls as ever.
   */
  useEffect(() => {
    if (where !== 'hosted' || !projectPath) return
    return followPicks(projectPath, (pick) => select(pick.refs))
  }, [where, projectPath, select])

  /* A new reading — or a different project's — puts nobody on any row. The rows
     themselves are `rows` above, a memo of the same `sight`, so a different
     project REPLACES them in the same render rather than leaving the previous
     project's on screen while the next arrives. */
  useEffect(() => {
    setLandedOn(null)
  }, [sight])

  /* Narrowed first, then ordered, and the order of those two is not arbitrary:
     ordering the whole reading and then filtering it does the same sort over
     rows nobody is going to see, which on four hundred references is most of the
     work for none of the result. Neither step can change what the other decides
     — a filter does not care about position and an order does not remove
     anything — so the cheaper arrangement is simply the right one. */
  const shown = useMemo(() => order(sift(rows, sifting), ordering), [rows, sifting, ordering])
  /* Under a heading per space when "Group by space" is on and the spaces are read; null draws the list as one. */
  const spaceGroups = useMemo(
    () => (grouped && where === 'hosted' && spacesKept ? groupBySpace(shown, spacesKept) : null),
    [grouped, where, spacesKept, shown],
  )

  /* What the parts focus is doing to that list — which parts, and how many
     rows the rest of the narrowing would have drawn — or `null` when no part
     is picked out, which is every project that has never divided an epic.
     Nothing prints it; it tells an emptied list apart. See `focusOf` in `sift.ts`. */
  const focus = useMemo(() => focusOf(rows, sifting), [rows, sifting])

  /**
   * The one-up view, for a tiny container (`oneUpFits`): measured on the list's
   * own box, since a container is resized on the canvas and the window is not.
   */
  const list = useRef<HTMLDivElement | null>(null)
  const [listElement, setListElement] = useState<HTMLDivElement | null>(null)
  const listRef = useCallback((element: HTMLDivElement | null) => {
    list.current = element
    setListElement(element)
  }, [])
  const [box, setBox] = useState<{ width: number; height: number } | null>(null)
  useEffect(() => {
    const element = listElement
    const Observer = (globalThis as { ResizeObserver?: typeof ResizeObserver }).ResizeObserver
    if (!element || !Observer) return
    const observer = new Observer((entries) => {
      const rect = entries[entries.length - 1]?.contentRect
      if (rect) setBox((was) => (was && was.width === rect.width && was.height === rect.height ? was : { width: rect.width, height: rect.height }))
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [listElement])
  const oneUp = oneUpFits(box?.width, box?.height)
  /* The clock "unseen" is measured against for a kehikko with no record yet, fixed for this page. */
  const [opened] = useState(() => Date.now())
  const seen = useMemo(() => seenOf(seenBook, instance, opened), [seenBook, instance, opened])
  /* The order is worked out from what was seen when the list last changed, not on every card seen:
     a card marked seen must not jump to the back while it is on screen. */
  const seenRef = useRef(seen)
  seenRef.current = seen
  const ordered = useMemo(
    () => (oneUp ? oneUpOrder(shown, seenRef.current) : shown),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [oneUp, shown, instance],
  )
  const unseen = useMemo(() => new Set(shown.filter((row) => isUnseen(row, seen)).map((row) => row.ref)), [shown, seen])
  /* Somebody else's activity this kehikko has not seen: the row's bell and bold title, and the footer's count. */
  const fresh = useMemo(() => new Set(shown.filter((row) => hasNewActivity(row, seen)).map((row) => row.ref)), [shown, seen])
  /* Seen when the person looks at it: selects it (here or anywhere on the kehikko), or presses its bell. */
  const seeRefs = useCallback(
    (refs: readonly string[]) => {
      const looked = rows.filter((row) => refs.includes(row.ref))
      if (looked.length) setSeenBook((book) => looked.reduce((next, row) => markSeen(next, instance, row, opened), book))
    },
    [rows, instance, opened],
  )
  const onSeen = useCallback((ref: string) => seeRefs([ref]), [seeRefs])
  const selectedBefore = useRef<ReadonlySet<string>>(new Set())
  useEffect(() => {
    const before = selectedBefore.current
    selectedBefore.current = new Set(selection)
    const added = selection.filter((ref) => !before.has(ref))
    if (added.length) seeRefs(added)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection])
  const [oneUpAt, setOneUpAt] = useState<{ at: number; ref: string | null }>({ at: 0, ref: null })
  const onCardAt = useCallback((at: number, ref: string | null) => setOneUpAt({ at, ref }), [])
  /* A card on screen for a moment is seen, on this kehikko. */
  useEffect(() => {
    if (!oneUp || !oneUpAt.ref) return
    const row = shown.find((one) => one.ref === oneUpAt.ref)
    if (!row || !isUnseen(row, seen)) return
    const timer = setTimeout(() => setSeenBook((book) => markSeen(book, instance, row, opened)), SEEN_AFTER_MS)
    return () => clearTimeout(timer)
  }, [oneUp, oneUpAt.ref, shown, seen, instance, opened])

  /* The item menu (right-click, Shift+F10, a long press) and what its last copy said. */
  const itemMenu = useItemMenu()
  const [menuSaid, setMenuSaid] = useState<{ said: string; tooltip?: string } | null>(null)
  const menuTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => void (menuTimer.current && clearTimeout(menuTimer.current)), [])
  const onMenuCopied = useCallback((copied: Copied | null) => {
    setMenuSaid(copied ? { said: copiedSaid(copied), tooltip: [copied.left?.full, copied.plain].filter(Boolean).join('\n\n') } : { said: MENU_REFUSED })
    if (menuTimer.current) clearTimeout(menuTimer.current)
    menuTimer.current = setTimeout(() => setMenuSaid(null), copied && copied.stacks === 0 && !copied.left ? 2500 : 6000)
  }, [])

  /**
   * The selected rows as listed, for copying several at once: the bar in the
   * heading when two or more are selected, and Cmd+C in the list (`takesCopyKey`
   * says when the key is this page's rather than a text copy's).
   */
  const selected = useMemo(() => selectedInOrder(shown, selection), [shown, selection])
  /* Every row of the reading's URL: a copy with its stack links each member from here, copied or not. */
  const readingUrls = useMemo(() => urlsOf(rows), [rows])
  /* Protocol 2.40.0: the footer the host draws is declared only where the host also carries out the
     selection's copy and open in the person's click; anywhere else the page keeps its own bar. */
  const footing = declaresFooter(drawsFooter, hostCarries)

  /* "In epics": read from the host each time the menu opens, and worked out over the selection as it stands. */
  const [epicsRead, setEpicsRead] = useState<{ reading: EpicsReading } | { why: string } | null>(null)
  const epicsAsked = useRef(0)
  const readEpicsNow = useCallback(() => {
    const mine = (epicsAsked.current += 1)
    setEpicsRead(null)
    void readEpics().then((answer) => {
      if (epicsAsked.current !== mine) return
      setEpicsRead(answer.ok ? { reading: answer.reading } : { why: answer.why })
      if (answer.ok) setSpacesKept(answer.reading)
    })
  }, [readEpics])
  const inEpicsState = useMemo<EpicsState>(() => {
    if (!epicsRead) return { state: 'reading' }
    if ('why' in epicsRead) return { state: 'failed', why: epicsRead.why }
    return { state: 'read', links: epicsFor(selected.map((one) => one.ref), epicsRead.reading, rows) }
  }, [epicsRead, selected, rows])
  /* The spaces a copy as a list is headed by: the same reading, when it has arrived; none outside a host. */
  const spaces = where === 'hosted' && epicsRead && 'reading' in epicsRead ? epicsRead.reading : null
  /* "Select all shown" (#792): every row the filtered list draws, added to what is selected. */
  const all = useMemo(() => allShown(selection, shown), [selection, shown])
  const selectAll = useMemo<SelectAll | null>(
    () => (all ? { shown: shown.length, refused: all.refused, onSelect: () => select(all.refs) } : null),
    [all, shown.length, select],
  )
  /* Move to a space and Don't track, on many at once (#792; protocol 2.172.0): the selected rows shown, else every
     row shown. The host does each as one act with one Undo, on the person's press; the note says what it did. */
  const [batchSaid, setBatchSaid] = useState<BatchNote | null>(null)
  const spaceList = useMemo(
    () => (where !== 'hosted' ? null : epicsRead === null ? null : 'reading' in epicsRead ? spaceOptions(epicsRead.reading) : []),
    [where, epicsRead],
  )
  const runBatch = useCallback(
    (method: 'inbox.adoptMany' | 'inbox.untrackMany', params: Record<string, unknown>) =>
      void inboxAct(method, params).then((answer) => setBatchSaid(batchNote(batchOf(answer)))),
    [inboxAct],
  )
  const undoBatch = useCallback(() => {
    const act = batchSaid?.act
    if (!act) return
    void inboxAct('inbox.undo', { module: act.module, id: act.id }).then((answer) => {
      const done = answer.ok && (answer.data as { outcome?: unknown } | null)?.outcome === 'done'
      setBatchSaid({
        said: done ? 'Undone: each reference is back where it was.' : `Not undone: ${(answer.ok ? (answer.data as { why?: string } | null)?.why : answer.why) || 'the host would not.'}`,
        act: null,
      })
    })
  }, [batchSaid, inboxAct])
  const batch = useMemo<Batch | null>(() => {
    if (where !== 'hosted' || shown.length === 0) return null
    const refs = batchRefs(shown, selected)
    return {
      noun: batchNoun(shown.length, selected.length),
      spaces: spaceList,
      onMove: (space) => runBatch('inbox.adoptMany', { refs, epic: space.epic, parts: space.parts }),
      onUntrack: () => runBatch('inbox.untrackMany', { refs }),
    }
  }, [where, shown, selected, spaceList, runBatch])
  /* With the footer the host draws there is no menu opening here to read the epics on, so they are
     read when something becomes selected, for its "In epics" jump. */
  const anySelected = selected.length > 0
  useEffect(() => {
    if (footing && where === 'hosted' && anySelected) readEpicsNow()
  }, [footing, where, anySelected, readEpicsNow])
  /* The footer's "Copy list" hands the host its text before the press, so with the footer the host draws and nothing
     selected the spaces are read once per reading. The page's own button reads them on its press instead. */
  const readingAt = sight.at === 'read' ? sight.reading.at : null
  /* And once per reading in any case, for the Space column (Jalez/kehikko#880): the host's own material, no tracker call. */
  useEffect(() => {
    if (where === 'hosted' && readingAt !== null && !(footing && anySelected)) readEpicsNow()
  }, [footing, where, readingAt, anySelected, readEpicsNow])

  /* The selected changes' reviewers, worked out in full once per head (`enrich.ts` keeps them; this keeps what was asked). */
  const askedFor = useRef<Set<string>>(new Set())
  useEffect(() => {
    askedFor.current = new Set()
  }, [readingAt])
  useEffect(() => {
    if (!enricher) return
    const ask = selected.filter((row) => row.kind === 'change' && row.suggested === undefined && !askedFor.current.has(`${row.ref}@${row.lastPushAt ?? row.at}`))
    if (!ask.length) return
    for (const row of ask) askedFor.current.add(`${row.ref}@${row.lastPushAt ?? row.at}`)
    let standing = true
    void enricher.suggest(ask).then(() => standing && setEnriched((n) => n + 1))
    return () => {
      standing = false
    }
  }, [enricher, selected])

  /**
   * The copy: ONE way of making its text (`buildCopy`, `live/copy-choice.ts`), from the rows the checklist starts
   * from and the checklist itself. The page's own Copy menu and ⌘C build it in the person's press (the clipboard
   * is handed a promise, `copyPayloadLater`); the footer the host draws needs the text before the press, so it is
   * built whenever what it is built from changes, and its Copy waits for it.
   */
  const { copied, say } = useCopied()
  /* With nothing selected, or all of it, "Only the selected" means nothing: the copy is of what is shown. */
  const offersSelected = choosesSelected(selected.length, shown.length)
  const copyFrom = useMemo(() => rowsFor(copyChoice, shown, selected), [copyChoice, shown, selected])
  const readLive = useMemo(() => (where === 'hosted' ? liveReader(projectPath) : null), [where, projectPath])
  const copySpaces = where === 'hosted' ? (spaces ?? spacesKept) : null
  const asks = useMemo<CopyAsks>(() => ({ spaces: copySpaces, urls: readingUrls, enricher, reader: readLive }), [copySpaces, readingUrls, enricher, readLive])
  const copyNow = useCallback(
    async (choice: CopyChoice, from: readonly Reference[]) => {
      if (from.length === 0) return
      const built = buildCopy(from, choice, asks)
      const ok = await copyPayloadLater(built.then((got) => (got.rows.length ? got.payload : Promise.reject(new Error('nothing to copy')))))
      if (enricher && choice.reviewer) setEnriched((n) => n + 1)
      const got = await built
      const what = copiedOf(got, choice)
      if (ok || (got.rows.length === 0 && what.left)) say(what)
    },
    [asks, enricher, say],
  )
  const tick = useCallback((key: keyof CopyChoice, on: boolean) => setCopyChoice((now) => ({ ...now, [key]: on })), [])
  const [footerBuilt, setFooterBuilt] = useState<{ from: Reference[]; choice: CopyChoice; asks: CopyAsks; built: Built } | null>(null)
  useEffect(() => {
    if (!footing || copyFrom.length === 0) return
    let standing = true
    void buildCopy(copyFrom, copyChoice, asks).then((built) => standing && setFooterBuilt({ from: copyFrom, choice: copyChoice, asks, built }))
    return () => {
      standing = false
    }
  }, [footing, copyFrom, copyChoice, asks])
  const builtNow = footerBuilt && footerBuilt.from === copyFrom && footerBuilt.choice === copyChoice && footerBuilt.asks === asks ? footerBuilt.built : null

  const [reviews, setReviews] = useState(false)
  footerPress.current = (item, value, carried) =>
    footerPressed(
      item,
      value,
      {
        copied: () => void (builtNow && say(copiedOf(builtNow, copyChoice))),
        setChoice: tick,
        review: () => setReviews(true),
        clear: () => select([]),
        selectAll: () => selectAll?.refused === null && selectAll.onSelect(),
        moveTo: (id) => {
          const space = batch?.spaces?.find((one) => one.id === id)
          if (batch && space) batch.onMove(space)
        },
        untrack: () => batch?.onUntrack(),
        retry: refresh,
        closeTroubles: () => closeTroubles(troubled),
        goToEpic,
      },
      carried,
    )

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (selected.length === 0) return
      const textSelected = (document.getSelection()?.toString() ?? '') !== ''
      if (!takesCopyKey(event, list.current, textSelected)) return
      event.preventDefault()
      /* ⌘C is a copy of the selection, each line as the checklist says. */
      void copyNow({ ...copyChoice, selected: true, ready: false }, selected)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [selected, copyNow, copyChoice])

  /**
   * Scrolling to the row a `goto` landed on, once it is actually drawn.
   *
   * This used to be a `requestAnimationFrame` inside the handler, which was
   * right when everything hiding the row was cleared by a `setState` in the same
   * tick. It is not right any more: clearing the host's two groups is a round
   * trip, and the rows do not change until the context comes back a few
   * milliseconds after the answer. A scroll in the next frame would look for a
   * row that is still filtered out and quietly do nothing.
   *
   * So the scroll waits for the list instead of for a frame. It fires once per
   * landing — the ref holds which one — because scrolling again on every later
   * render would drag a reader who had scrolled away back to the row they left.
   */
  const scrolledTo = useRef<string | null>(null)
  useEffect(() => {
    if (!landedOn) {
      scrolledTo.current = null
      return
    }
    if (scrolledTo.current === landedOn) return
    const row = frame.current?.querySelector(`[data-ref="${CSS.escape(landedOn)}"]`)
    if (!row) return
    scrolledTo.current = landedOn
    row.scrollIntoView({ block: 'center' })
  }, [landedOn, shown])

  /* What we would like to be, recomputed when the length of the list changes.
     Fire and forget: the host may ignore it, and this page is laid out to be
     correct at whatever height it actually gets. */
  useEffect(() => {
    resize(Math.min(96 + shown.length * ROW_HEIGHT, TALLEST))
  }, [shown.length, resize])

  const again = useCallback(() => read(), [read])

  /* The sources that could not be read, less the notices closed in this space (`live/trouble.ts`). */
  const sources = sight.at === 'read' ? sight.reading.sources : NO_SOURCES
  const quiet = filedAt(quietBook, instance)
  const troubled = useMemo(() => shownTroubles(sources, quiet), [sources, quiet])
  /* A closed notice is forgotten once its source stops failing (or fails differently), so the next failure shows. */
  useEffect(() => {
    if (sight.at !== 'read' || !quiet) return
    const standing = stillFailing(quiet, sources)
    if (standing.length === quiet.length) return
    setQuietBook((book) => {
      const next = { ...book }
      if (standing.length) next[instance] = standing
      else delete next[instance]
      return next
    })
  }, [sight.at, sources, quiet, instance])
  const closeTroubles = useCallback(
    (those: readonly TrackerSource[]) => setQuietBook((book) => ({ ...book, [instance]: closing(filedAt(book, instance), those) })),
    [instance],
  )
  const troubleNow = useMemo(() => {
    if (!troubled.length) return null
    const said = troubled.map((source) => {
      const words = troubleSaid(source)
      return `${source.host}/${source.repo}: ${words.said}${words.known ? ` Details: ${words.details}` : ''}`
    })
    return {
      text: troubled.length === 1 ? `${troubled[0]!.host}/${troubled[0]!.repo} could not be read` : `${troubled.length} sources could not be read`,
      tooltip: said.join('\n'),
      busy,
    }
  }, [troubled, busy])

  const cover = coverFor({ where, projectPath, server })

  /**
   * The footer the host draws, when it says it draws one (`drawsFooter`, protocol 2.38.0): the
   * heading's facts and the selection menu's acts as `kehikot.footer` items (`live/footer.ts`),
   * declared again whenever they change, and `[]` while no list is on screen. With any other host
   * nothing is declared and the page draws `Heading` itself, below.
   */
  const listed = !cover && sight.at === 'read' && (rows.length > 0 || Boolean(sight.trouble))
  const footerNow = useMemo(() => {
    if (!listed || sight.at !== 'read') return []
    return footerItems(
      {
        project: sight.project,
        showing: shown.length,
        total: rows.length,
        scope: sifting.scope?.from ?? null,
        also: sifting.only,
        at: sight.reading.at,
        unread: sight.reading.missing,
        fresh: fresh.size,
      },
      selected.length
        ? {
            count: selected.length,
            openable: selected.filter((row) => Boolean(row.url)).length,
            copied,
            epics: where === 'hosted' ? inEpicsState : null,
            urls: selected.flatMap((row) => (row.url ? [row.url] : [])),
          }
        : null,
      {
        position: oneUp && ordered.length ? positionSaid(oneUpAt.at, ordered.length) : null,
        menu: menuSaid,
        trouble: troubleNow,
        review: true,
        selectAll: selectAll ? { shown: selectAll.shown, refused: selectAll.refused } : null,
        copy: shown.length
          ? {
              choice: copyChoice,
              offersSelected,
              text: builtNow && builtNow.rows.length ? builtNow.payload : null,
              working:
                copyChoice.bySpace && where === 'hosted' && !copySpaces
                  ? 'Reading the spaces the references are in.'
                  : builtNow
                    ? null
                    : copyChoice.ready
                      ? 'Checking which are ready for review as they stand now.'
                      : 'Working out what to copy.',
              nothing:
                builtNow && !builtNow.rows.length
                  ? [nothingSaid(0, copyChoice), builtNow.blocked.length + builtNow.unsure.length ? `Left out: ${leftSaid([...builtNow.blocked, ...builtNow.unsure])}` : ''].filter(Boolean).join(' ').slice(0, 400)
                  : null,
              copied,
            }
          : null,
        batch: batch ? { noun: batch.noun, spaces: batch.spaces } : null,
      },
    )
  }, [troubleNow, listed, sight, shown.length, rows.length, sifting.scope, sifting.only, fresh.size, selected, copied, where, inEpicsState, oneUp, ordered.length, oneUpAt.at, menuSaid, selectAll, copyChoice, offersSelected, builtNow, copySpaces, batch])
  useEffect(() => {
    if (footing) footer(footerNow)
  }, [footing, footerNow, footer])

  /* Try again, on the cover for a server that did not answer: ask whether it is
     there now, and if it is, ask the host for the reading as it holds it. */
  const knock = useCallback(() => {
    void probeServer().then((now) => {
      if (now === 'up') read()
    })
  }, [read])

  /* Once the list (or what this page says instead of one) is on screen, the host's cover comes off
     (protocol 2.70.0). The first read of the trackers is the host's cover, not a panel here; only a
     read that outlasts the host's wait shows `Asking`. Never gated on `visible`. */
  const waiting =
    sight.at === 'read' && rows.length === 0 && !sight.trouble && sight.reading.at === null && (sight.reading.refreshing || busy)
  useEffect(() => {
    if (recapProject !== projectPath) showRecap(null)
  }, [projectPath, recapProject])
  const drawn = drawnOf(cover, sight, waiting)
  /* While another project's references are read, the host's cover in this module's words (2.84.0). */
  useEffect(() => {
    if (drawn) ready()
    else loading(LOADING_REFERENCES)
  }, [drawn, ready, loading])

  /**
   * The states every module has, drawn by the cover every module shares:
   * waiting to be greeted, nothing framing the page, no project folder, this
   * app's own server gone, and a page older than its server (which reloads
   * itself). The absences that are this app's own — the ones about a reading —
   * are the paragraphs in `view/absence.tsx`, below.
   *
   * The second half of the test is for the compiler and for one frame at most:
   * the three states `Sight` starts in are the ones the cover has just
   * answered for.
   */
  if (cover || sight.at === 'listening' || sight.at === 'unhosted' || sight.at === 'no-project') {
    return <Cover state={cover ?? 'waiting'} name="Issues & PRs" onRetry={knock} />
  }
  if (sight.at === 'asking') return <Asking project={sight.project} />
  if (sight.at === 'trouble') return <Troubled project={sight.project} trouble={sight.trouble} again={again} />

  const held = sight.reading
  const recapDialog = recapProject === sight.project &&
    <Recap project={sight.project} held={held} load={mergeHistory} close={() => showRecap(null)} />
  if (rows.length === 0 && !sight.trouble) {
    /* Nothing read yet and a read under way is a wait, not an empty tracker:
       the host answered at once with what it had, which was nothing, and the
       context says when the read lands. */
    if (waiting) return <Asking project={sight.project} />
    return <><NothingFound project={sight.project} reading={held} />{recapDialog}</>
  }

  return (
    /* `@container` is the one thing this element does beyond stacking three
       boxes, and it is what every size decision below it is measured against. A
       module's width is its container's width, and a reader changes that by dragging
       a corner on somebody else's canvas: the window is never resized, no
       viewport breakpoint fires, and a layout keyed to `md:` would sit at its
       widest inside a column two hundred pixels across. So the heading asks
       this element how wide it is. The list's rows do not: their columns come
       from the list's own measured width (`live/columns.ts`). */
    <StackChoice.Provider value={copyChoice.stack}>
    <ReadingUrls.Provider value={readingUrls}>
    <div data-kehikot-page ref={frame} className="@container/frame flex h-full flex-col">
      {recapDialog}
      {/*
        A source that could not be read, over the rows it gave before.

        This is the state the shared reading keeps exactly as the old cache did,
        and the sentence is what stops it being the quiet lie: the rows below
        are real, they are what that source said when it was last read, and the
        newer read did not happen for the reason the host gives. Without this
        the container would show a perfectly ordinary list that happened to be
        hours old for one tracker, which is exactly how a stale list gets
        believed. Per source, because "gitlab.example.org could not be reached"
        is more use than "something failed" in a project that reads two.

        Drawn between the heading and the list rather than over them, because
        each is a fact about the rows underneath it and belongs against them.
      */}
      <SourceTrouble sources={held.sources} quiet={quiet} busy={busy} onRetry={refresh} onClose={(source) => closeTroubles([source])} />
      {sight.trouble && (
        <p className="border-b border-border bg-destructive/10 px-3 py-1.5 text-xs text-muted-foreground">
          {sight.trouble.why} What is below is the reading as the host last handed it over.
        </p>
      )}
      {refreshNote && (
        <p className="border-b border-border bg-destructive/10 px-3 py-1.5 text-xs text-muted-foreground">
          {refreshNote}
        </p>
      )}
      {/* A refused `selection.set` gets a sentence, because the symptom without
          one is a checkbox that will not tick and a page that looks broken. It
          is drawn between the heading and the list rather than over them: this
          is a fact about what just happened to a click, and it belongs where the
          click was, not in a corner. It disappears the moment the next set is
          asked for — see `selectionRefused` in `use-kehikot.ts`. */}
      {/* A refused `filters.set` gets a sentence for the same reason a refused
          `selection.set` does, and a sharper one: the symptom without it is a
          `Clear` that empties the query box and leaves the list exactly as short
          as it was, which reads as a broken button. The host's own words are
          used because they are the only ones that say what to do — "pinned" and
          "not on the kehikko that is open" send a person to two different
          places, and neither is something this page could work out. It goes
          above the list, against the rows it is about. */}
      {batchSaid && <BatchNoteLine note={batchSaid} onUndo={undoBatch} onClose={() => setBatchSaid(null)} />}
      {filterRefused && (
        <p className="border-b border-border bg-destructive/10 px-3 py-1.5 text-xs text-muted-foreground">
          The host would not put this container’s filters back ({filterRefused}) The typed filter has been
          cleared; whatever the header is narrowing by is still narrowing this list.
        </p>
      )}
      {selectionRefused && (
        <p className="border-b border-border bg-destructive/10 px-3 py-1.5 text-xs text-muted-foreground">
          The host would not record that selection ({selectionRefused.reason}). Nothing on this list has
          changed, and the rows are still exactly what the last reading found.
        </p>
      )}
      <div ref={listRef} data-kehikot-scroll className="relative min-h-0 flex-1 overflow-y-auto" {...itemMenu.handlers}>
        {rows.length === 0 ? (
          <NothingFound project={sight.project} reading={held} />
        ) : shown.length === 0 && nothingPicked(rows, sifting) ? (
          /* Before `NothingMatches`, because when the pick alone reaches no row
             the menus are not what to change — see `NothingPicked`. */
          <NothingPicked
            picked={sifting.picked?.length ?? 0}
            total={rows.length}
            everything={() => void everythingInProject()}
          />
        ) : shown.length === 0 && nothingInScope(rows, sifting) ? (
          /* Before `NothingMatches` too, and for the same reason: nobody asked
             for this narrowing — the scope is on by default — so "nothing
             matches what you asked for" would be wrong about it. */
          <NothingInScope
            scope={sifting.scope!}
            total={rows.length}
            everything={() => void outOfScope()}
          />
        ) : shown.length === 0 && focus?.empty ? (
          /* Before `NothingMatches` as well: there ARE rows that match what the
             header asks for, and the parts picked in the host's bar are what
             is hiding them. "Show all" would not bring them back. */
          <NothingInFocus focus={focus} />
        ) : shown.length === 0 && narrowing(sifting) ? (
          <NothingMatches total={rows.length} clear={() => void clearAll()} />
        ) : (
          oneUp ? (
            <OneUp rows={ordered} unseen={unseen} selection={selection} onPick={pick} onAt={onCardAt} />
          ) : (
            <ReferenceList rows={shown} groups={spaceGroups} landedOn={landedOn} selection={selection} onPick={pick} onToggle={toggle} onOpenLink={openAddress} fresh={fresh} onSeen={onSeen} />
          )
        )}
      </div>
      {reviews && <ReviewDialog rows={shown} asks={asks} select={select} close={() => setReviews(false)} />}
      {itemMenu.menu && (
        <ItemMenu at={itemMenu.menu} rows={rows} shown={oneUp ? ordered : shown} onClose={itemMenu.close} onCopied={onMenuCopied} stack={copyChoice.stack} onStack={(on) => tick('stack', on)} />
      )}
      {/*
        The table's heading, which is the only chrome left, and the module's footer:
        it ends the page, after the list, because the host's frame header
        overlaps the top of a page whose container is folded or collapsed and
        would sit over it there. Sticky at the bottom, with the list scrolling
        above it.

        Two rows stood here: a header with the project name, the freshness line
        and a Refresh button, and a toolbar with the query, the seven filter
        buttons, the order trigger, the count and Clear. At 220 pixels they came
        to about a hundred pixels over a list that had three hundred to divide.
        Every one of those things is somewhere better now — the filters and the
        query in the container's own header as `kehikot.filters`, the refresh
        and the freshness line as `kehikot.refreshable`, the order in the
        View menu — except the count, which could not go, because the
        host cannot count rows it does not render. `view/heading.tsx` has the
        whole argument.
      */}
      {!footing && (
        <Heading
          project={sight.project}
          showing={shown.length}
          total={rows.length}
          scope={sifting.scope?.from ?? null}
          also={sifting.only}
          at={held.at}
          unread={held.missing}
          fresh={fresh.size}
          readout={
            oneUp || menuSaid ? (
              <span data-heading="readout" className="shrink-0 font-mono text-[11px] leading-tight tabular-nums text-muted-foreground">
                {[oneUp && ordered.length ? positionSaid(oneUpAt.at, ordered.length) : null, menuSaid?.said].filter(Boolean).join(' · ')}
              </span>
            ) : null
          }
          action={
            <>
              {where === 'hosted' && <button data-review-lists className="shrink-0 text-xs" onClick={() => setReviews(true)}>Review lists</button>}
              {selected.length >= 1 ? (
                <SelectionMenu
                  count={selected.length}
                  urls={selected.map((row) => row.url)}
                  copied={copied}
                  onClear={() => select([])}
                  epics={where === 'hosted' ? inEpicsState : null}
                  onOpen={readEpicsNow}
                  onGo={(slug) => void goToEpic(slug)}
                  selectAll={selectAll}
                  batch={batch}
                />
              ) : (
                <>
                  {selectAll && <SelectAllButton selectAll={selectAll} />}
                  {batch && <ShownMenu batch={batch} onOpen={readEpicsNow} />}
                </>
              )}
              {shown.length > 0 && (
                <CopyMenu
                  choice={copyChoice}
                  offersSelected={offersSelected}
                  onTick={tick}
                  onCopy={() => void copyNow(copyChoice, copyFrom)}
                  copied={copied}
                  nothing={nothingSaid(copyFrom.length, { ...copyChoice, ready: false })}
                />
              )}
            </>
          }
        />
      )}
    </div>
    </ReadingUrls.Provider>
    </StackChoice.Provider>
  )
}

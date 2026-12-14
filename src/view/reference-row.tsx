import type { ReactElement } from 'react'

import { Checkbox } from '@/components/ui/checkbox'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { activitySaid, reviewOf } from '@/live/activity.ts'
import { assignedSaid } from '@/live/markers.ts'
import type { Reference } from '@/live/reference.ts'
import type { AddressOpenResult } from 'kehikot-module-protocol'
import { pipelineSaid } from '@/live/pipeline.ts'
import { roleSaid } from '@/live/roles.ts'
import { suggestedSaid, suggestionTip } from '@/live/reviewer.ts'
import { relationCell, tieSaid } from '@/live/ties.ts'
import { stackSentence } from '@/live/stack.ts'
import { Markers } from './markers.tsx'
import { TITLE_HIDDEN_UNDER, aloneLayout, gapsOf, type RowLayout } from '@/live/columns.ts'
import { titleSaid, whatItIs } from '@/live/title.ts'
import { CopyButton } from './copy-button.tsx'

/**
 * One reference, in as little vertical space as the column it is in allows.
 *
 * ## Three things a row does, and which one the plain click belongs to
 *
 * A row used to be a link and nothing else: the whole of it was an `<a>`, and
 * clicking anywhere on it opened the issue on GitHub or GitLab. That was right
 * while opening the tracker was the only thing anybody could want from a row.
 * It stopped being right the moment this app could tell the canvas what the
 * reader has picked out — because then a row has two plausible meanings for one
 * gesture, and the browser's own convention gives the whole area to whichever of
 * them is wrapped around it.
 *
 * The plain click is now SELECTION, and the argument is about what the click is
 * for rather than about which is more important. Selecting is the cheap,
 * repeated, in-place act: it is done dozens of times while reading a list,
 * it changes what the containers beside this one are showing, and it costs nothing to
 * undo. Opening the tracker is the rare, expensive, one-way act — a new tab, a
 * different application, the end of whatever scan was in progress. A surface
 * that gives its whole click area to the expensive one and asks for a modifier
 * key for the cheap one has the frequencies backwards.
 *
 * So the tracker gets an affordance of its own rather than a gesture: an icon at
 * the end of every row, with the tracker named in its tooltip. It is a visible
 * thing to press, which is the whole requirement — a person who wants GitHub
 * must not have to discover that ⌘-click, or a long press, or a double click
 * does it. A hidden gesture is a feature only its author knows about.
 *
 * A row with no `url` still draws that icon, dimmed and inert, with a tooltip
 * saying the reading carried no link. The alternative is a gap where every other
 * row has something to press, and a gap is read as a rendering failure rather
 * than as a fact about the reading — the same argument that puts the word
 * "nobody" on a row with no assignee instead of leaving a blank.
 *
 * ## The checkbox is a separate control because the two gestures mean different
 * things
 *
 * Plain click REPLACES the selection; the checkbox ADDS to it and takes away
 * from it. Both are needed and neither can be the other: a list where every
 * click accumulated would make picking one row a two-step operation (clear, then
 * pick), and a list where every click replaced would make picking four rows
 * impossible without a modifier key nobody is told about. Shift-click and
 * ⌘-click are the conventions for this on a desktop and they are exactly the
 * hidden gestures this file has just argued against, so the accumulating gesture
 * gets a control that can be seen. It costs 24 pixels of the row's width at
 * every size, which is paid out of the title.
 *
 * The tick is drawn from the canvas's selection as the host last stated it, not
 * from anything this row remembers — see `selection` in `use-kehikot.ts`. A row
 * ticked here was ticked by the host.
 *
 * ## One grammar, worked out for the list
 *
 * Checkbox, identifier, title, then activity, labels, date, role and people,
 * the relation, the markers, copy: the same columns at the same x on every row
 * of a list, whatever the reading holds for each. `live/columns.ts` works the
 * layout out once per list — from the list's own width, never the window's, and
 * from what its rows need between them — and this file only draws it. A row
 * never measures itself: it used to, through a container query on its own
 * middle, and a row with a relation had a narrower middle than one without, so
 * the two were drawn in different columns and one of them without its title.
 *
 * Every column is a fixed width except the title, which takes what is left and
 * always wins it. What narrowing takes away, and in what order, is in
 * `columns.ts`; whatever goes is in the row's tooltip, and the relation is
 * still read aloud.
 *
 * Never dropped, at any width: **the identifier and the state**. The
 * identifier is what somebody is looking for; the state is what they came to
 * check. Nor is the checkbox: selecting is the row's verb. From 24rem of the
 * list the title and the markers are drawn too (`markers.tsx`: the stack, who
 * is assigned, where the review stands, and activity by somebody else): the
 * title, truncated, tells two rows apart without hovering each; the markers say
 * whether somebody already holds it (#25).
 *
 * Under 24rem — a container one or two canvas columns wide, tall and thin — a
 * row is ONE line: the checkbox, the identifier and the state, with a change's
 * pipeline beside it (`columns.ts`, `TITLE_FROM`). The title leaves the screen
 * through a container query on the list and stays the button's accessible
 * name; pointing at or focusing the button shows it whole in a tooltip, and the
 * rest is in the row's tooltip as at any width.
 *
 * From 24rem, one line, 36 pixels, wherever the title has room on it. Where it
 * has not, EVERY row of the list is two — the markers and the relation under
 * the title — rather than only the rows with the most to say.
 *
 * A row with no title says what it is by its reference (`live/title.ts`); the
 * last activity never stands in the title's place.
 *
 * ## The identifier is right-aligned, on purpose
 *
 * `#41` and `#2274` in a left-aligned column put their digits in different
 * places, and scanning a column of numbers means comparing digits. Right
 * alignment with tabular figures gives them one edge, and the column is as wide
 * as the longest identifier in the list, in its own font's characters (`ch`).
 * The cost is that the sigils — `#`, `!`, `gh#` — end up ragged, which is a
 * real loss and the smaller one: the sigil is also carried by the kind filter,
 * and the digits are carried by nothing else. An identifier longer than the
 * column (`gh:owner/repo#41`) loses the end of its repository, never its number.
 */

/** Just the date. The hour is noise on a list where the freshest thing is hours old. */
function day(at: string): string {
  return at.slice(0, 10)
}

/**
 * The whole row as one sentence, hung on the row as its `title`.
 *
 * The drop order above is defensible only while what it drops stays reachable,
 * and "the filter searches it" is a poor answer to somebody who does not yet
 * know the word to type. This is the other half: hovering any part of a row
 * says everything the row would say at full width, including the pieces this
 * width has taken away. It is deliberately built from the same fields in the
 * same order as the wide layout, so the tooltip and the row never disagree.
 *
 * The state glyph and every marker carry their own tooltip, and the cluster's
 * empty `title` keeps this one from opening over theirs.
 */
export function overview(row: Reference, now: number = Date.now()): string {
  /* The kind is second, right after the identifier, because it is the thing the
     row itself says least about and the thing somebody hunting for their pull
     request among two dozen issues most needs. It is spelled out in words here
     even though the row draws it as a glyph — a tooltip is where a glyph gets
     explained, and "pull request" is what the person is looking for. */
  const parts = [row.ref, whatItIs(row), row.state ?? 'state unread', titleSaid(row)]
  if (row.labels.length) parts.push(row.labels.join(', '))
  if (row.at) parts.push(day(row.at))
  parts.push(row.people.length ? row.people.join(', ') : 'nobody')
  const mine = roleSaid(row.myRoles)
  if (mine) parts.push(`my role: ${mine}`)
  const space = spaceSaid(row)
  if (space) parts.push(`space: ${space}`)
  if (row.suggested) parts.push(suggestionTip(row.suggested))
  const tie = tieSaid(row)
  if (tie) parts.push(tie)
  if (row.stack) parts.push(stackSentence(row.stack, row.ref))
  const assigned = assignedSaid(row)
  if (assigned) parts.push(assigned)
  const review = reviewOf(row, now)
  if (review) parts.push(`${review.said.split('\n')[0]}: ${review.lines.join('; ')}`)
  if (row.kind === 'change' && row.pipeline) parts.push(pipelineSaid(row.pipeline, now))
  const last = activitySaid(row, now)
  if (last) parts.push(`Last activity: ${last.full}`)
  return parts.join(' · ')
}

/** The spaces a row is in, in words: `Bundles › Tool packages · Catalog`. '' for none or not read. */
export function spaceSaid(row: Pick<Reference, 'spaces'>): string {
  return (row.spaces ?? []).map((space) => (space.parts.length ? `${space.title} › ${space.parts.join(', ')}` : space.title)).join(' · ')
}

/**
 * The identifier: its number is never cut, its repository is when the column has no room for both.
 * `strong` where it stands for a fresh row's bold title, which a narrow list does not draw.
 */
function Identifier({ text, strong = false }: { text: string; strong?: boolean }) {
  const at = text.search(/[#!]\d+$/)
  const head = at > 0 ? text.slice(0, at) : ''
  return (
    <span data-ref-text className={cn('flex min-w-0 justify-end font-mono text-xs tabular-nums', strong ? 'font-semibold text-foreground' : 'text-muted-foreground')}>
      <span className="min-w-0 truncate">{head}</span>
      <span className="shrink-0">{text.slice(head.length)}</span>
    </span>
  )
}

/**
 * The whole title as the row button's tooltip, on hover and on keyboard focus, where the list
 * does not draw it (under 24rem, `layout.titled`). With no title to say, the button alone.
 */
function TitleTip({ title, children }: { title: string | null; children: ReactElement }) {
  if (title === null) return children
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>{title}</TooltipContent>
    </Tooltip>
  )
}

/** The relation's cell, on every row: the first relation and "+N", empty when there is none. Read aloud where there is no column for it. */
function RelationCell({ row, layout }: { row: Reference; layout: RowLayout }) {
  const cell = relationCell(row)
  const drawn = layout.columns.has('relation')
  return (
    <span
      role="cell"
      data-tie
      data-relation
      data-cell="relation"
      title={cell.all || undefined}
      className={cn(
        drawn ? 'flex min-w-0 items-center gap-1 self-center overflow-hidden text-xs text-muted-foreground' : 'sr-only',
        drawn && layout.stacked && 'col-start-2 row-start-2 h-5 self-start pl-0.5',
      )}
    >
      <span className="truncate">{cell.first}</span>
      {cell.more > 0 && (
        <>
          <span data-relation-more aria-hidden="true" className="shrink-0 rounded bg-muted px-1 tabular-nums">
            +{cell.more}
          </span>
          <span className="sr-only">{`, and ${cell.more} more: ${cell.all}`}</span>
        </>
      )}
    </span>
  )
}

export function ReferenceRow({
  row,
  landed,
  selected,
  onPick,
  onToggle,
  onOpenLink,
  now,
  layout: given,
  fresh = false,
  onSeen,
}: {
  row: Reference
  landed: boolean
  /** Somebody else acted on it since this kehikko last saw it (`live/activity.ts`): the bell, and a bold title. */
  fresh?: boolean
  /** The bell was pressed: its activity is seen. */
  onSeen?: (ref: string) => void
  /** How every row of the list is drawn (`live/columns.ts`). A row on its own has every column. */
  layout?: RowLayout
  /** Hand a marker's link to the canvas (`address.open`), or null to follow it in a new tab. Not the open icon's: that opens the person's browser. */
  onOpenLink?: ((url: string) => Promise<AddressOpenResult | null>) | null
  /** The clock the activity marker says "3 h ago" against. Tests pass one; the page reads it at drawing. */
  now?: number
  /** As the host last said the canvas's selection stands. Never what this page asked for. */
  selected: boolean
  /** Plain click: this row becomes the whole selection. */
  onPick: (ref: string) => void
  /** The checkbox: this row joins or leaves whatever is already selected. */
  onToggle: (ref: string) => void
}) {
  const at = now ?? Date.now()
  const layout = given ?? aloneLayout(row)
  const { look, columns } = layout
  const gap = gapsOf(look)
  const last = activitySaid(row, at)
  return (
    <li
      role="row"
      data-ref={row.ref}
      data-fresh={fresh ? 'true' : undefined}
      data-fit={layout.fit}
      data-lines={layout.stacked ? 2 : 1}
      data-kind={row.kind}
      data-selected={selected ? 'true' : 'false'}
      className={cn(
        /* The columns are the list's (`columns.ts`), never this row's contents. */
        'relative grid items-stretch border-b border-border/60 last:border-b-0',
        landed && 'landed',
        /* An inset shadow rather than a border, because a border on a selected
           row would make it one pixel taller than an unselected one and the
           whole list would shift by a pixel every time somebody picked
           something. The tint is the scannable signal at a glance and the tick
           is the unambiguous one; neither is enough on its own in a list where
           a reader is looking at forty rows and one checkbox. */
        selected && 'bg-primary/10 shadow-[inset_2px_0_0_0_var(--primary)]',
      )}
      title={overview(row, at)}
      /* `content-visibility` is why there is no windowing library in this
         project. The browser skips laying out and painting rows that are
         nowhere near the viewport, and `contain-intrinsic-size` tells it what
         height to reserve for one it has skipped — so scrolling is smooth and
         the scrollbar does not lie, while every row stays in the DOM where the
         browser's own find-in-page, a screen reader and Ctrl+F can all reach
         it. A windowed list buys the same paint cost by removing rows from the
         document, which on this surface would mean the browser's find can miss
         a reference that is genuinely there. The measurement behind that
         choice is in this module's README.

         The `auto` in `contain-intrinsic-size` makes the height only a first
         guess: once the browser has laid a row out for real it remembers that
         height for the next time it skips it. The guess is the list's own, one
         line or two.

         It is also why the row's columns are widths and not a subgrid of the
         list's: a row the browser may skip is contained, and a contained box's
         `subgrid` is ignored. */
      style={{
        contentVisibility: 'auto',
        containIntrinsicSize: `auto ${layout.height}px`,
        gridTemplateColumns: layout.outer,
        columnGap: `${gap.outer}px`,
      }}
    >
      {/* Its own padded box rather than a margin on the box, so that the
          pressable area of the checkbox reaches the left edge of the row: at
          220 pixels a 16-pixel target with 3 pixels of slack either side is a
          thing people miss, and the misses land on the row and replace their
          selection. */}
      <span role="cell" className={cn('flex h-9 items-center', look.compactRow ? 'pl-1.5' : 'pl-2')}>
        <Checkbox
          checked={selected}
          onCheckedChange={() => onToggle(row.ref)}
          aria-label={`Include ${row.ref} in the selection`}
        />
      </span>

      {/* A button and not a div with a handler. It is a thing that does
          something when pressed, so it is focusable, it answers the space bar
          and the return key, and a screen reader says so — none of which is
          true of a clickable `div`, and all of which used to be true here for
          free because the row was a link. Replacing a link with something that
          only responds to a mouse would have been a regression dressed as a
          feature. */}
      <span role="cell" className={cn('flex min-w-0', layout.stacked && 'col-span-2')}>
      <TitleTip title={layout.titled ? null : titleSaid(row)}>
      <button
        type="button"
        onClick={() => onPick(row.ref)}
        /* Under 24rem the title's own tooltip, not the row's over it (the markers' reason). */
        title={layout.titled ? undefined : ''}
        className={cn(
          /* The identifier's font, so that its column's `ch` are its own characters. */
          'grid h-9 min-w-0 flex-1 items-center text-left font-mono text-xs hover:bg-accent/60',
          look.compactRow ? 'px-0.5' : 'px-1',
        )}
        style={{ gridTemplateColumns: layout.inner, columnGap: `${gap.inner}px` }}
      >
        <Identifier text={row.ref} strong={fresh && !layout.titled} />
        {/* A space between the two, so the accessible name reads "#41 Fix the login", not "#41Fix". A grid drops it from the layout. */}
        {' '}
        {/* The title, truncated, from 24rem of the list: the row's tooltip says all of it, and a
            few words of it are what tell two rows apart at a glance. Under 24rem a container
            query on the list takes it off the screen and leaves it the button's accessible name;
            the button's tooltip says it whole. */}
        <span data-title className={cn('block min-w-0 truncate font-sans text-sm', TITLE_HIDDEN_UNDER, !row.title.trim() && 'text-muted-foreground italic', fresh && 'font-semibold')}>
          {titleSaid(row)}
        </span>

        {/* Every cell below is drawn on every row of the list or on none (`columns`), empty when
            the reading has nothing for it: a cell that is only there when it has something shifts
            every column to its right. Each in a fixed column, starting at one x down the list. */}

        {/* The last activity, truncated — "Mona commented on line 42 of api.ts · 5 min ago" — with
            the whole sentence (the path in full) as its own tooltip. Where there is no column for
            it, the row's tooltip and the bell say it. */}
        {columns.has('activity') && (
          <span
            data-cell="activity"
            data-activity={last?.by}
            title={last ? `Last activity: ${last.full}` : undefined}
            className={cn('truncate font-sans', fresh ? 'text-foreground' : 'text-muted-foreground')}
          >
            {last?.short}
          </span>
        )}

        {columns.has('labels') && (
          <span data-cell="labels" className="flex gap-1 overflow-hidden font-sans">
            {row.labels.slice(0, 2).map((label) => (
              <span key={label} className="truncate rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                {label}
              </span>
            ))}
          </span>
        )}

        {columns.has('day') && (
          <span data-cell="day" className="truncate tabular-nums text-muted-foreground">
            {row.at ? day(row.at) : null}
          </span>
        )}

        {/* My role: what the person is on this one — `Reviewer (asked) ·
            Author` — empty on a row they have no role on (most of them; a word
            on each would be a column of noise). The tooltip says it at every
            width and the Scope group narrows to it. */}
        {columns.has('role') && (
          <span data-role data-cell="role" className="truncate font-sans text-foreground">
            {roleSaid(row.myRoles)}
          </span>
        )}

        {columns.has('people') && (
          <span data-cell="people" className="truncate font-sans text-muted-foreground">
            {/* Nobody is a fact worth showing. An issue with no assignee is not a
                gap in this page's reading; it is a thing about the tracker, and a
                blank here would let it pass unnoticed. */}
            {row.people.length ? row.people.join(', ') : <span className="italic">nobody</span>}
          </span>
        )}

        {/* Jalez/kehikko#880. The space it is in (the first, "+1" for more; all of them, with their parts, in the
            cell's tooltip), and who to ask to review it, with why in the tooltip. Text, as the tracker and the
            project wrote it. */}
        {columns.has('space') && (
          <span data-cell="space" title={spaceSaid(row) || undefined} className="truncate font-sans text-muted-foreground">
            {row.spaces?.length ? `${row.spaces[0]!.title}${row.spaces.length > 1 ? ` +${row.spaces.length - 1}` : ''}` : null}
          </span>
        )}
        {columns.has('reviewer') && (
          <span data-cell="reviewer" title={row.suggested ? suggestionTip(row.suggested) : undefined} className="truncate font-sans text-foreground">
            {row.suggested ? suggestedSaid(row.suggested) : null}
          </span>
        )}
      </button>
      </TitleTip>
      </span>

      {/* What this row closes, what closed it, what it is part of (protocol 2.26.0) — the most
          important first, "+2" for the rest with all of them in the tooltip and for a screen
          reader. A cell of its own, outside the button so it is a cell and not button content.
          Plain text, never a link. */}
      <RelationCell row={row} layout={layout} />

      <Markers row={row} now={at} onPick={onPick} onOpenLink={onOpenLink ?? null} layout={layout} fresh={fresh} onSeen={onSeen} />

      {/* The copy button ends the row; under 24rem of the list there is none, and the
          selection menu in the bar copies the selected rows (one or more). */}
      {layout.copy && (
        <span role="cell" className={cn('flex justify-center self-stretch', layout.stacked && 'col-start-4 row-span-2 row-start-1')}>
          <CopyButton row={row} />
        </span>
      )}
    </li>
  )
}

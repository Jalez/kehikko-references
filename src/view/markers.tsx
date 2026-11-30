import { useState, type ReactNode } from 'react'
import {
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleMinus,
  CircleQuestionMark,
  CircleSlash,
  CircleX,
  GitFork,
  GitMerge,
  GitPullRequest,
  GitPullRequestClosed,
  GitPullRequestDraft,
  Layers,
  LoaderCircle,
  BellDot,
} from 'lucide-react'
import type { AddressOpenResult, PipelineState } from 'kehikot-module-protocol'

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { activitySaid, reviewOf } from '@/live/activity.ts'
import { assignedSaid, stackSaid } from '@/live/markers.ts'
import { stackPath, stackTree } from '@/live/stack.ts'
import { stateLook, stateSaid, type StateLook } from '@/live/state.ts'
import type { Reference } from '@/live/reference.ts'
import { handLink, handsLink } from '@/live/links.ts'
import { pipelineSaid, type Pipeline } from '@/live/pipeline.ts'
import { Faces } from './faces.tsx'
import { aloneLayout, gapsOf, stackText, type RowLayout } from '@/live/columns.ts'
import { openOutside } from '@/live/links.ts'

/**
 * A row's markers, drawn at every width beside the pressable box (issues #23
 * and #25). The sentences are `live/markers.ts`'s; this file only draws them.
 *
 * Each marker is its own focusable element with its own `aria-label`, and
 * its shadcn tooltip opens on keyboard focus as well as on hover, so a person
 * who cannot point reads the same sentence somebody hovering does. They sit
 * OUTSIDE the row's button because a focusable thing inside a button is not
 * reachable at all, and because the stack marker is a button of its own.
 *
 * Who is assigned and who reviews are drawn as their faces (protocol 2.10.0;
 * `faces.tsx`): tiny round avatars, overlapping, `+N` past three, initials
 * where there is no picture. The marker's tooltip and label name every one
 * of them and, for reviewers, where each stands.
 *
 * Never colour alone: every reviewer's standing has its own shape, a badge on
 * their face (`faces.tsx`), and its words in the label, a line per reviewer
 * (`live/activity.ts`). Colour is only the second telling.
 *
 * The cluster carries `title=""` so the row's own whole-row `title` does not
 * pop up over a marker's tooltip and say everything again at once.
 */

/**
 * A marker's box: 24 pixels, or 20 in a narrow list (`live/fit.ts`), where the
 * pipeline's box also slides 4 pixels under the state's so the two read as a
 * pair. The boxes overlap; the 14-pixel glyphs in them do not.
 */
const BOX = { normal: 'w-6', compact: 'w-5', paired: 'w-5 -ml-1' }

const MARK = 'inline-flex h-6 shrink-0 items-center justify-center rounded text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring'

/** A marker that only explains itself: focusable, labelled, with the label's sentence as its tooltip. `width` is its column's, when it has one. */
function Mark({ name, said, label, children, className = 'w-6', width }: { name: string; said: string; label: string; children: ReactNode; className?: string; width?: number }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span data-marker={name} role="img" tabIndex={0} aria-label={label} className={cn(MARK, className)} style={width === undefined ? undefined : { width: `${width}px` }}>
          {children}
        </span>
      </TooltipTrigger>
      <TooltipContent>{said}</TooltipContent>
    </Tooltip>
  )
}

/**
 * The stack: `⧉ 2/3` on a line of changes; on a forked stack `⑂ 4`, how many
 * changes the tree holds, because a position on a line would be false there.
 * Its tooltip says the whole stack bottom first (a tree when forked), and a
 * press opens the same list as buttons — pressing one selects that change, as
 * pressing its row would. A tooltip cannot hold buttons, which is why the
 * press opens a popover rather than the tooltip being made clickable.
 *
 * In the popover a forked stack is the tree `stackTree` draws: its glyphs are
 * text (`├─ └─ │`), hidden from a screen reader, which hears each entry's base
 * in its label instead. Never colour or indentation alone.
 */
function StackMark({ row, onPick, width }: { row: Reference; onPick: (ref: string) => void; width: number }) {
  const [open, setOpen] = useState(false)
  const place = row.stack!
  const said = stackSaid(place, row.ref)
  const lines = place.forked ? stackTree(place.members) : null
  const label = place.forked
    ? `In a forked stack of ${place.of}, on the branch ${stackPath(place.members, row.ref).join(' → ')}. Show the stack`
    : `Stacked: ${place.at} of ${place.of}. Show the stack`
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <button
              type="button"
              data-marker="stack"
              data-forked={place.forked ? 'true' : undefined}
              aria-label={label}
              className={cn(MARK, 'gap-0.5 font-mono text-[11px] tabular-nums')}
              style={{ width: `${width}px` }}
            >
              {place.forked ? <GitFork className="size-3.5" aria-hidden="true" /> : <Layers className="size-3.5" aria-hidden="true" />}
              {stackText(place)}
            </button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent className={place.forked ? 'whitespace-pre-wrap font-mono' : undefined}>{said}</TooltipContent>
      </Tooltip>
      <PopoverContent align="end" className="w-72 p-1">
        <p className="px-2 py-1 text-xs text-muted-foreground">{place.forked ? 'Forked stack, bottom first' : 'Stack, bottom first'}</p>
        <ol aria-label={`The ${place.forked ? 'forked ' : ''}stack ${row.ref} is in, bottom first`}>
          {place.members.map((m, i) => (
            <li key={m.ref}>
              <button
                type="button"
                data-stack-member={m.ref}
                data-depth={m.depth}
                aria-current={m.ref === row.ref ? 'true' : undefined}
                aria-label={
                  lines
                    ? `${m.ref}${m.title ? ` ${m.title}` : ''}${m.base ? `, on ${m.base}` : ', the bottom'}${m.ref === row.ref ? ', this one' : ''}`
                    : undefined
                }
                onClick={() => {
                  onPick(m.ref)
                  setOpen(false)
                }}
                className={cn(
                  'flex w-full items-baseline gap-2 rounded py-1 pr-2 pl-2 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none',
                  m.ref === row.ref && 'font-medium',
                )}
              >
                {lines ? (
                  <span data-tree aria-hidden="true" className="-mr-1.5 shrink-0 whitespace-pre font-mono text-xs text-muted-foreground">
                    {lines[i]!.prefix}
                  </span>
                ) : (
                  <span className="font-mono text-xs tabular-nums text-muted-foreground">{i + 1}.</span>
                )}
                <span className="font-mono text-xs">{m.ref}</span>
                <span className="min-w-0 flex-1 truncate">{m.title}</span>
                {m.ref === row.ref && <span className="text-xs text-muted-foreground">this one</span>}
              </button>
            </li>
          ))}
        </ol>
      </PopoverContent>
    </Popover>
  )
}

/**
 * A change's pipeline (issue #38): a small round mark beside the faces, its
 * shape saying the state and its colour saying it again — never colour alone.
 * Running is a partial ring that turns, passed a tick, failed a cross, pending
 * a hollow dashed ring, canceled a slash, skipped and manual a dash. The
 * tooltip and the label say the word and, where the reading gave one, how long
 * ago it moved.
 *
 * With a link in the reading the mark is a link: a press hands the address to
 * the canvas (a module that shows pages takes it), and a new tab is the
 * fallback. Without one it only explains itself. No pipeline, no mark.
 */
const PIPELINE_LOOK: Record<PipelineState, { icon: ReactNode; tone: string }> = {
  running: { icon: <LoaderCircle className="size-3.5 motion-safe:animate-spin" aria-hidden="true" />, tone: 'text-sky-700 dark:text-sky-400' },
  success: { icon: <CircleCheck className="size-3.5" aria-hidden="true" />, tone: 'text-emerald-700 dark:text-emerald-400' },
  failed: { icon: <CircleX className="size-3.5" aria-hidden="true" />, tone: 'text-red-700 dark:text-red-400' },
  pending: { icon: <CircleDashed className="size-3.5" aria-hidden="true" />, tone: 'text-amber-700 dark:text-amber-400' },
  canceled: { icon: <CircleSlash className="size-3.5" aria-hidden="true" />, tone: 'text-muted-foreground' },
  skipped: { icon: <CircleMinus className="size-3.5" aria-hidden="true" />, tone: 'text-muted-foreground' },
  manual: { icon: <CircleMinus className="size-3.5" aria-hidden="true" />, tone: 'text-muted-foreground' },
}

export function PipelineMark({
  pipeline,
  now,
  onOpenLink,
  compact = false,
}: {
  pipeline: Pipeline
  now: number
  onOpenLink?: ((url: string) => Promise<AddressOpenResult | null>) | null
  /** A narrow list: a 20-pixel box overlapping the state's (`live/fit.ts`). */
  compact?: boolean
}) {
  const box = compact ? BOX.paired : BOX.normal
  const said = pipelineSaid(pipeline, now)
  const look = PIPELINE_LOOK[pipeline.state]
  const url = pipeline.url
  if (!url) {
    return (
      <Mark name={`pipeline-${pipeline.state}`} said={said} label={said} className={cn(box, look.tone)}>
        {look.icon}
      </Mark>
    )
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          data-marker={`pipeline-${pipeline.state}`}
          aria-label={`${said}. Open the pipeline`}
          onClick={(event) => {
            /* Handed to the canvas (`address.open`) when the host answers it; otherwise followed. */
            if (!onOpenLink || !handsLink(url, true)) return
            event.preventDefault()
            void handLink(url, onOpenLink)
          }}
          className={cn(MARK, box, look.tone)}
        >
          {look.icon}
        </a>
      </TooltipTrigger>
      <TooltipContent>{said}</TooltipContent>
    </Tooltip>
  )
}

/**
 * The row's state as a small coloured glyph beside the pipeline mark, the same
 * size and box, so the two read as a pair: where the work stands, and where its
 * pipeline does. Every state has its own glyph and the colour only says it again
 * (never colour alone); the words — "Merge request · open", "Issue · closed by
 * !4019" — are its tooltip, on hover and on focus, and its `aria-label`. A state
 * the reading did not carry is a dashed question, never drawn as open.
 */
const STATE_LOOK: Record<StateLook, { icon: ReactNode; tone: string }> = {
  'change-open': { icon: <GitPullRequest className="size-3.5" aria-hidden="true" />, tone: 'text-emerald-700 dark:text-emerald-400' },
  'change-draft': { icon: <GitPullRequestDraft className="size-3.5" aria-hidden="true" />, tone: 'text-muted-foreground' },
  'change-merged': { icon: <GitMerge className="size-3.5" aria-hidden="true" />, tone: 'text-violet-700 dark:text-violet-400' },
  'change-closed': { icon: <GitPullRequestClosed className="size-3.5" aria-hidden="true" />, tone: 'text-red-700 dark:text-red-400' },
  'issue-open': { icon: <CircleDot className="size-3.5" aria-hidden="true" />, tone: 'text-emerald-700 dark:text-emerald-400' },
  'issue-done': { icon: <CircleCheck className="size-3.5" aria-hidden="true" />, tone: 'text-violet-700 dark:text-violet-400' },
  'issue-closed': { icon: <CircleCheck className="size-3.5" aria-hidden="true" />, tone: 'text-muted-foreground' },
  'issue-not-planned': { icon: <CircleSlash className="size-3.5" aria-hidden="true" />, tone: 'text-muted-foreground' },
  unseen: { icon: <CircleQuestionMark className="size-3.5" aria-hidden="true" />, tone: 'text-muted-foreground' },
}

export function StateMark({ row, compact = false }: { row: Reference; compact?: boolean }) {
  const look = stateLook(row)
  const said = stateSaid(row)
  return (
    <Mark name={`state-${look}`} said={said} label={said} className={cn(compact ? BOX.compact : BOX.normal, STATE_LOOK[look].tone)}>
      {STATE_LOOK[look].icon}
    </Mark>
  )
}

/**
 * New activity: the last thing done was somebody else's and this kehikko has
 * not seen it since (`live/activity.ts`). The bell, its sentence as tooltip and
 * label, and a press opens the reference in the person's own browser
 * (`openOutside`), where that activity is, and counts it seen. Never handed to
 * the canvas. A bell with a dot, never colour alone; the row's title is bold
 * beside it.
 */
export function ActivityMark({ last, url, onSeen, compact = false }: { last: string; url: string | null; onSeen?: () => void; compact?: boolean }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          data-marker="new-activity"
          aria-label={`New activity. ${last}. See it in your browser`}
          disabled={!url}
          onClick={(event) => {
            event.stopPropagation()
            onSeen?.()
            openOutside(url)
          }}
          className={cn(MARK, compact ? BOX.compact : BOX.normal, 'text-foreground')}
        >
          <BellDot className="size-3.5" aria-hidden="true" />
        </button>
      </TooltipTrigger>
      <TooltipContent>{`New activity: ${last}`}</TooltipContent>
    </Tooltip>
  )
}

/**
 * The cluster: one column per mark, at the width the list gives it
 * (`live/columns.ts`), and an empty slot of that width where a row has not got
 * that mark. So every row's cluster is one width and each mark is at one x down
 * the list. A mark no row of the list has takes no column at all.
 */
const CLUSTER = 'flex h-9 shrink-0 items-center justify-end justify-self-end'

/** A mark's column on a row that has no such mark. */
function Slot({ name, width }: { name: string; width: number }) {
  return <span aria-hidden="true" data-slot={name} className="h-6 shrink-0" style={{ width: `${width}px` }} />
}

export function Markers({
  row,
  now,
  onPick,
  onOpenLink,
  layout: given,
  fresh = false,
  onSeen,
}: {
  row: Reference
  now: number
  /** Somebody else acted on it since this kehikko last saw it: the bell. */
  fresh?: boolean
  /** The bell was pressed: the activity is seen. */
  onSeen?: (ref: string) => void
  onPick: (ref: string) => void
  /** Hand a link to the canvas (`address.open`), or null to follow it in a new tab. */
  onOpenLink?: ((url: string) => Promise<AddressOpenResult | null>) | null
  /** How every row of the list is drawn (`live/columns.ts`). */
  layout?: RowLayout
}) {
  const assigned = assignedSaid(row)
  const review = row.kind === 'change' ? reviewOf(row, now) : null
  const pipeline = row.kind === 'change' ? row.pipeline : undefined
  const last = fresh ? activitySaid(row, now)?.full ?? null : null
  const layout = given ?? aloneLayout(row)
  const { look, marks } = layout
  const compact = look.compactMarks
  return (
    <span
      role="cell"
      data-markers
      title=""
      className={cn(CLUSTER, layout.stacked && 'col-start-3 row-start-2 h-5 self-start')}
      style={{ gap: `${gapsOf(look).marks}px` }}
    >
      {marks.stack > 0 && (row.stack ? <StackMark row={row} onPick={onPick} width={marks.stack} /> : <Slot name="stack" width={marks.stack} />)}
      {marks.assigned > 0 &&
        (assigned ? (
          <Mark name="assigned" said={assigned} label={assigned} width={marks.assigned}>
            <Faces faces={row.assignedFaces} max={look.faces} tight={look.facesTight} />
          </Mark>
        ) : (
          <Slot name="assigned" width={marks.assigned} />
        ))}
      {marks.review > 0 &&
        (review ? (
          <Mark name={`review-${review.word}`} said={review.said} label={review.said} width={marks.review}>
            <Faces faces={row.reviewerFaces ?? []} max={look.faces} tight={look.facesTight} />
          </Mark>
        ) : (
          <Slot name="review" width={marks.review} />
        ))}
      <StateMark row={row} compact={compact} />
      {marks.pipeline > 0 &&
        (pipeline ? <PipelineMark pipeline={pipeline} now={now} onOpenLink={onOpenLink ?? null} compact={compact} /> : <Slot name="pipeline" width={marks.pipeline} />)}
      {marks.bell > 0 &&
        (last ? <ActivityMark last={last} url={row.url ?? null} onSeen={onSeen ? () => onSeen(row.ref) : undefined} compact={compact} /> : <Slot name="activity" width={marks.bell} />)}
    </span>
  )
}

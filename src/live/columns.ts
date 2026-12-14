import type { Reference } from './reference.ts'
import { facesWidth } from './faces.ts'
import { fitLook, rowFit, type FitLook, type RowFit } from './fit.ts'

/**
 * One row grammar for a whole list. Pure.
 *
 * Every row of a list is drawn on the same columns, at the same x, whatever the
 * reading holds for it:
 *
 *     checkbox · identifier · title · activity · labels · date · role · people · space · reviewer · relation · markers · copy
 *
 * The layout is worked out ONCE per list, from the list's own width and from
 * what its rows need between them, and handed to every row. Nothing a single
 * row has or lacks may move one of its columns. That is the rule this file
 * exists for: a row used to work its columns out of the width its own middle
 * was left with, and a row that had a relation ("Closed by gh#244") was left
 * less than a row without one. So one row kept the title and the next, above a
 * threshold of its own, put its identifier 45 pixels to the right and gave the
 * title's room to the activity.
 *
 * ## The title wins the width
 *
 * The title is the one column that takes what is left; every other is a fixed
 * width. The marks fold first, as `fit.ts` says, until the title has
 * {@link TITLE.comfort}. Where even the tightest leaves it under
 * {@link TITLE.least}, every row of the list becomes two lines — the
 * identifier and the title on the first, the relation and the marks on the
 * second — rather than some rows wrapping and some not.
 *
 * ## What is dropped as the list narrows
 *
 * A text column is drawn only while the title keeps {@link titleKeeps} beside
 * it. They are given up in the reverse of {@link KEPT}: labels, date, role,
 * activity, people, reviewer, space, and the relation last. Space and reviewer
 * (Jalez/kehikko#880) are drawn last in the button, beside the relation and the
 * stack mark. Each is still in the row's tooltip.
 * A column NO row of the list has anything for takes no room: there is nothing
 * there to line up.
 *
 * ## Under 24rem, a row is its identifier and its state
 *
 * A container one or two canvas columns wide is a tall, thin list somebody
 * scans for a number and whether it is done. Under {@link TITLE_FROM} every row
 * is ONE line of the checkbox, the identifier and the state (the pipeline's
 * mark beside it on a change): no title on screen, no text column, no faces,
 * no stack, no bell, never two lines. The title is still the row's accessible
 * name (`sr-only`) and its tooltip; everything else is in the row's own
 * tooltip, as at any width.
 *
 * The title is hidden by a container query on the list (`@container/list`,
 * {@link TITLE_HIDDEN_UNDER}), so it follows the list's own width on every
 * frame of a drag; this file draws the rest of the line from the same
 * boundary, for the parts a stylesheet cannot reach: the columns, the marks,
 * the line count and the tooltip, which is drawn outside the list.
 */

/**
 * The list width, in CSS pixels, from which a row draws its title. Narrower,
 * a row is its identifier and its state on one line. The same boundary as
 * {@link COPY_FROM}: a narrow list is one thing.
 */
export const TITLE_FROM = 384

/**
 * {@link TITLE_FROM} as the class that takes the title off the screen and
 * leaves it in the accessible name, a container query on the list (24rem =
 * 384px). Tailwind reads class names as written, so the boundary is spelled
 * here beside the number and `test/narrow.test.tsx` holds the two together.
 */
export const TITLE_HIDDEN_UNDER = '@max-[24rem]/list:sr-only'

/** The container the query above asks: the list itself, never the window. */
export const LIST_CONTAINER = '@container/list'

/** The text columns between the title and the marks, kept longest first. */
export const KEPT = ['relation', 'space', 'reviewer', 'people', 'activity', 'role', 'day', 'labels'] as const
export type TextColumn = (typeof KEPT)[number]

/** Each text column's width, in CSS pixels. */
export const TEXT_WIDTH: Record<TextColumn, number> = { relation: 128, space: 128, reviewer: 104, people: 112, activity: 176, role: 112, day: 80, labels: 144 }

/** The text columns inside the row's button, in the order they are drawn. The relation is a cell of its own after it. */
export const IN_BUTTON = ['activity', 'labels', 'day', 'role', 'people', 'space', 'reviewer'] as const

/** What the title is owed, in CSS pixels. */
export const TITLE = {
  /** A text column is drawn only while the title keeps this much, and this share of the list. */
  keeps: 208,
  share: 0.3,
  /** The marks fold (`fit.ts`) until the title has this much. */
  comfort: 144,
  /** Less than this on one line, and every row is two lines. */
  least: 96,
} as const

/** The copy button ends the row from this list width. Narrower, the selection menu copies. */
export const COPY_FROM = 384
export const COPY_WIDTH = 30

/** One character of the identifier, 12 pixels of mono: what the arithmetic here takes it as. It is drawn in `ch`. */
const REF_CHARACTER = 7.25
/** The longest identifier the column grows to; a longer one (`gh:owner/repo#41`) gives up its start, never its number. */
const REF_MOST = { compact: 9, wide: 16 }
/** One character beside the stack mark's icon, 11 pixels of mono, rounded up. */
const STACK_CHARACTER = 6.75

/** What a list's rows need between them: every width below is the widest any row has. */
export interface Needs {
  /** Characters in the longest identifier. */
  ref: number
  /** Characters beside the stack mark, 0 when no row is in a stack. */
  stack: number
  /** The most people one row has assigned, and the most reviewers. */
  assigned: number
  review: number
  pipeline: boolean
  /** Somebody else acted on some row, so a bell may come and go: its place is kept, so pressing one moves nothing. */
  bell: boolean
  /** The text columns some row has something for. */
  has: ReadonlySet<TextColumn>
}

/** What the stack mark says beside its icon: `2/3` on a line, the count in a fork. */
export function stackText(stack: NonNullable<Reference['stack']>): string {
  return stack.forked ? `${stack.of}` : `${stack.at}/${stack.of}`
}

export function needsOf(rows: readonly Reference[]): Needs {
  const has = new Set<TextColumn>()
  const needs = { ref: 0, stack: 0, assigned: 0, review: 0, pipeline: false, bell: false, has }
  for (const row of rows) {
    needs.ref = Math.max(needs.ref, row.ref.length)
    if (row.stack) needs.stack = Math.max(needs.stack, stackText(row.stack).length)
    needs.assigned = Math.max(needs.assigned, row.assignedFaces.length)
    needs.review = Math.max(needs.review, row.kind === 'change' ? (row.reviewerFaces?.length ?? 0) : 0)
    if (row.kind === 'change' && row.pipeline) needs.pipeline = true
    if (row.lastActivity?.mine === false) needs.bell = true
    /* Always: "nobody" is a fact worth showing. */
    has.add('people')
    if (row.closes?.length || row.closedBy?.length || row.closingIn?.length || row.partOf?.length || row.contributions?.length) has.add('relation')
    if (row.lastActivity || row.pipeline?.at) has.add('activity')
    if (row.myRoles?.length) has.add('role')
    if (row.at) has.add('day')
    if (row.labels.length) has.add('labels')
    /* Only once the spaces were read, and only where a change has somebody suggested: an empty column is room the title needs. */
    if (row.spaces?.length) has.add('space')
    if (row.suggested) has.add('reviewer')
  }
  return needs
}

/** The width of each mark's column, in CSS pixels. 0: no row of the list has one, and no row draws a place for it. */
export interface MarkColumns {
  stack: number
  assigned: number
  review: number
  state: number
  pipeline: number
  bell: number
}

/** How every row of one list is drawn. */
export interface RowLayout {
  fit: RowFit
  look: FitLook
  /** The title is on screen: the list is at least {@link TITLE_FROM} wide. Without it, a row is its identifier and state. */
  titled: boolean
  /** Two lines: the identifier and title, then the relation and the marks. Every row of the list, or none. */
  stacked: boolean
  /** The text columns drawn. On two lines, at most the relation, beside the marks. */
  columns: ReadonlySet<TextColumn>
  /** The identifier's column, in characters of its own font. */
  ref: number
  marks: MarkColumns
  copy: boolean
  /** The row's grid, and its button's. */
  outer: string
  inner: string
  /** A row's height inside its border, for the rows the browser has not laid out yet. */
  height: number
}

/** The gaps of the row's grid and of its button's, and the button's own padding. Drawn from these numbers, so they cannot part company. */
export function gapsOf(look: FitLook): { outer: number; inner: number; pad: number; check: number; marks: number } {
  return look.compactRow
    ? { outer: 2, inner: 4, pad: 2, check: 24, marks: look.compactMarks ? 0 : 2 }
    : { outer: 8, inner: 12, pad: 4, check: 28, marks: 2 }
}

export function markColumns(needs: Needs, look: FitLook): MarkColumns {
  const compact = look.compactMarks
  const faces = (count: number) => facesWidth(count, look.faces, look.facesTight)
  return {
    stack: needs.stack === 0 ? 0 : Math.max(compact ? 0 : 44, Math.ceil(16 + needs.stack * STACK_CHARACTER + (compact ? 4 : 8))),
    assigned: faces(needs.assigned),
    review: faces(needs.review),
    state: compact ? 20 : 24,
    /* Compact, the pipeline's 20-pixel box slides 4 under the state's. */
    pipeline: needs.pipeline ? (compact ? 16 : 24) : 0,
    bell: needs.bell ? (compact ? 20 : 24) : 0,
  }
}

/** The whole cluster's width: its columns and the gaps between the ones drawn. */
export function marksWidth(marks: MarkColumns, gap: number): number {
  const drawn = Object.values(marks).filter((w) => w > 0)
  return drawn.reduce((sum, w) => sum + w, 0) + gap * (drawn.length - 1)
}

const refOf = (needs: Needs, look: FitLook) => Math.max(1, Math.min(needs.ref, look.compactRow ? REF_MOST.compact : REF_MOST.wide))

const FITS: readonly RowFit[] = ['wide', 'snug', 'narrow', 'tight']

/** What the title keeps beside any text column, in a list this wide. */
export function titleKeeps(width: number): number {
  return Math.max(TITLE.keeps, width * TITLE.share)
}

/** What one line leaves the title, drawn this way. */
export function titleRoom(width: number, needs: Needs, look: FitLook, columns: Iterable<TextColumn>, copy: boolean): number {
  const gap = gapsOf(look)
  let left = width - gap.check - gap.outer - gap.outer - marksWidth(markColumns(needs, look), gap.marks)
  left -= gap.pad * 2 + refOf(needs, look) * REF_CHARACTER + gap.inner
  if (copy) left -= COPY_WIDTH + gap.outer
  for (const column of columns) left -= TEXT_WIDTH[column] + (column === 'relation' ? gap.outer : gap.inner)
  return left
}

/** On two lines: less room than this beside the marks says nothing of a relation, and it is only read aloud. */
export const RELATION_LEAST = 80

/** What the second line leaves the relation, beside the marks drawn this way. */
function relationRoom(width: number, needs: Needs, look: FitLook, copy: boolean): number {
  const gap = gapsOf(look)
  return width - gap.check - gap.outer * 2 - marksWidth(markColumns(needs, look), gap.marks) - (copy ? COPY_WIDTH + gap.outer : 0)
}

/** How a list of this width draws its rows. Unmeasured (a test, the first render) is as wide as can be. */
export function rowLayout(width: number | null | undefined, needs: Needs): RowLayout {
  const known = typeof width === 'number' && Number.isFinite(width) && width > 0
  const room = known ? width : Infinity
  const copy = room >= COPY_FROM
  if (room < TITLE_FROM) return untitledLayout(rowFit(width), needs)
  const tries = FITS.slice(FITS.indexOf(rowFit(width)))
  let fit = tries.find((one) => titleRoom(room, needs, fitLook(one), [], copy) >= TITLE.comfort) ?? 'tight'
  const stacked = titleRoom(room, needs, fitLook(fit), [], copy) < TITLE.least
  /* The second line holds the relation too: the loosest marks that leave it a few words. */
  if (stacked) fit = tries.find((one) => relationRoom(room, needs, fitLook(one), copy) >= RELATION_LEAST) ?? 'tight'
  const look = fitLook(fit)
  const gap = gapsOf(look)
  const columns = new Set<TextColumn>()
  if (stacked) {
    if (needs.has.has('relation') && relationRoom(room, needs, look, copy) >= RELATION_LEAST) columns.add('relation')
  } else {
    for (const column of KEPT) {
      if (!needs.has.has(column)) continue
      if (titleRoom(room, needs, look, [...columns, column], copy) < titleKeeps(room)) break
      columns.add(column)
    }
  }
  const marks = markColumns(needs, look)
  const cluster = `${marksWidth(marks, gap.marks)}px`
  const ref = refOf(needs, look)
  return {
    fit,
    look,
    titled: true,
    stacked,
    columns,
    ref,
    marks,
    copy,
    outer: stacked
      ? [`${gap.check}px`, 'minmax(0,1fr)', cluster, ...(copy ? [`${COPY_WIDTH}px`] : [])].join(' ')
      : [`${gap.check}px`, 'minmax(0,1fr)', ...(columns.has('relation') ? [`${TEXT_WIDTH.relation}px`] : []), cluster, ...(copy ? [`${COPY_WIDTH}px`] : [])].join(' '),
    inner: [`${ref}ch`, 'minmax(0,1fr)', ...IN_BUTTON.filter((one) => columns.has(one)).map((one) => `${TEXT_WIDTH[one]}px`)].join(' '),
    height: stacked ? 56 : 36,
  }
}

/**
 * A list under {@link TITLE_FROM}: one line of the checkbox, the identifier and
 * the state (with the pipeline's mark where a row of the list has one), at the
 * marks' size the width says. The title's column stays in the button's grid,
 * empty on screen, for the title the container query leaves to a screen reader.
 */
function untitledLayout(fit: RowFit, needs: Needs): RowLayout {
  const look = fitLook(fit)
  const gap = gapsOf(look)
  const marks = { ...markColumns(needs, look), stack: 0, assigned: 0, review: 0, bell: 0 }
  const ref = refOf(needs, look)
  return {
    fit,
    look,
    titled: false,
    stacked: false,
    columns: new Set(),
    ref,
    marks,
    copy: false,
    outer: [`${gap.check}px`, 'minmax(0,1fr)', `${marksWidth(marks, gap.marks)}px`].join(' '),
    inner: [`${ref}ch`, 'minmax(0,1fr)'].join(' '),
    height: 36,
  }
}

/** A row drawn outside a list: every column, none of them measured against another row. */
export function aloneLayout(row: Reference): RowLayout {
  return rowLayout(null, { ...needsOf([row]), has: new Set(KEPT) })
}

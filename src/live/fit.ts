/**
 * How tightly a row is drawn, from the width of the list it is in. Pure.
 *
 * A module's width is its container's, which a person changes by dragging a
 * corner on the canvas: the window never resizes, so this is measured on the
 * list itself (`reference-list.tsx`), never on the viewport.
 *
 * What never goes, at any width: the identifier and the state. From 24rem the
 * title is drawn too, truncated, with the row's tooltip saying all of it. Under
 * 24rem — a container one or two canvas columns wide — a row is the identifier
 * and the state on one line, the title in its tooltip and its accessible name
 * (`live/columns.ts`, `TITLE_FROM`).
 *
 * What gives way, in order, as the list narrows:
 *
 * - **Gaps and padding** first: under 20rem the row's insides lose the slack
 *   between the checkbox, the identifier and the title, and the markers sit
 *   edge to edge in 20-pixel boxes instead of 24.
 * - **Faces** next: three faces and `+N` from 20rem, two under that, one under
 *   15rem, each overlapping the next further so only part of each shows. The
 *   `+N` always says how many more, and the marker's label names everyone.
 * - **The state and pipeline glyphs** overlap their boxes under 20rem, read as
 *   one pair; each is still its own focusable mark, and each glyph whole.
 *
 * From 24rem this says `wide`. An unmeasured list (no `ResizeObserver`) is `wide`
 * too. `live/columns.ts` starts from the fit the width says and folds further
 * while the title is short of room, for the whole list at once.
 */

export type RowFit = 'tight' | 'narrow' | 'snug' | 'wide'

/** The widths, in CSS pixels of the list, at which each fit starts. */
export const FIT_FROM = { narrow: 240, snug: 320, wide: 384 } as const

export function rowFit(width: number | null | undefined): RowFit {
  if (width === null || width === undefined || !Number.isFinite(width) || width <= 0) return 'wide'
  if (width < FIT_FROM.narrow) return 'tight'
  if (width < FIT_FROM.snug) return 'narrow'
  if (width < FIT_FROM.wide) return 'snug'
  return 'wide'
}

/** What a row draws at a fit: the pieces the components read. */
export interface FitLook {
  /** Faces a marker draws before `+N`. */
  faces: number
  /** Whether the edges of the faces overlap further, so only part of each shows. */
  facesTight: boolean
  /** Marker boxes 20 pixels, edge to edge, the state and pipeline overlapping. */
  compactMarks: boolean
  /** The row's insides without the slack between checkbox, identifier and title. */
  compactRow: boolean
}

export function fitLook(fit: RowFit): FitLook {
  switch (fit) {
    case 'tight':
      return { faces: 1, facesTight: true, compactMarks: true, compactRow: true }
    case 'narrow':
      return { faces: 2, facesTight: true, compactMarks: true, compactRow: true }
    case 'snug':
      return { faces: 3, facesTight: false, compactMarks: false, compactRow: true }
    default:
      return { faces: 3, facesTight: false, compactMarks: false, compactRow: false }
  }
}

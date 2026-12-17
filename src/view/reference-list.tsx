import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { AddressOpenResult } from 'kehikot-module-protocol'

import { LIST_CONTAINER, needsOf, rowLayout } from '@/live/columns.ts'
import { cn } from '@/lib/utils'
import type { Reference } from '@/live/reference.ts'
import { NO_SPACE, roomIn, shortPath, type Group } from '@/live/list-copy.ts'
import { ReferenceRow } from './reference-row.tsx'

/**
 * Every row it was given, in the order it was given them.
 *
 * That sentence is the whole component and it is deliberately not more than
 * that. There is no windowing, no page size, no "load more", no cap on the
 * number drawn — because each of those is a way for a reference to be absent
 * from a list that looks complete, and that is the one failure this surface
 * promises not to have. A slow list is a complaint; a list missing a row is a
 * decision made on bad information.
 *
 * What keeps it fast at four hundred rows is in `reference-row.tsx`: the
 * browser's own `content-visibility`, which skips the work for rows nobody can
 * see while leaving every one of them in the document. Measurements are in this
 * module's README.
 */
export function ReferenceList({
  rows,
  groups,
  landedOn,
  selection,
  onPick,
  onToggle,
  onOpenLink,
  width,
  fresh,
  onSeen,
}: {
  /** The refs somebody else acted on since this kehikko last saw them (`live/activity.ts`). */
  fresh?: ReadonlySet<string>
  /** A row's bell was pressed: its activity is seen. */
  onSeen?: (ref: string) => void
  rows: readonly Reference[]
  /**
   * "Group by space": the same rows under a heading per space (`groupBySpace`), drawn at every width — the
   * Space column drops under 380 pixels, the headings never do. Null or absent: one list, no headings.
   */
  groups?: readonly Group<Reference>[] | null
  /** The list's width in CSS pixels, when the caller knows it (a test); otherwise measured here. */
  width?: number
  landedOn: string | null
  /**
   * The canvas's selection, as refs, straight from `kehikot.context`.
   *
   * A `Set` is built once here rather than an `includes` per row: a selection
   * of forty against four hundred rows is sixteen thousand string comparisons
   * on every render, and this component renders on every keystroke in the
   * filter. It is also the reason this arrives as an array and not as a `Set` —
   * the array is what the wire carries and what a test can write down.
   *
   * Membership is by `ref` and not by `key`, and that is the protocol's choice
   * rather than this file's: a selection travels as refs, and two rows that
   * spell themselves the same would tick together. That is the honest
   * rendering of a selection that genuinely cannot tell them apart, and it is
   * better than picking one of the two arbitrarily.
   */
  selection: readonly string[]
  onPick: (ref: string) => void
  onToggle: (ref: string) => void
  /** Hand a marker's link (a pipeline) to the canvas (`address.open`), or null to follow it in a new tab. The row's own open icon never uses it. */
  onOpenLink?: ((url: string) => Promise<AddressOpenResult | null>) | null
}) {
  const picked = new Set(selection)
  /* How the rows are drawn comes from this list's own width, never the
     window's: a container is resized by dragging its corner on the canvas
     (`live/columns.ts`). Measured before paint, so a narrow list never flashes
     wide, and in steps of 16 pixels, rounded down, so dragging a corner
     re-renders the rows a few times and not once a pixel. */
  const list = useRef<HTMLUListElement>(null)
  const [measured, setMeasured] = useState<number | null>(null)
  useLayoutEffect(() => {
    const element = list.current
    const Observer = (globalThis as { ResizeObserver?: typeof ResizeObserver }).ResizeObserver
    if (width !== undefined || !element || !Observer) return
    const take = (wide: number) => setMeasured(wide > 0 ? Math.floor(wide / 16) * 16 : null)
    take(element.getBoundingClientRect().width)
    const observer = new Observer((entries) => {
      const box = entries[entries.length - 1]?.contentRect
      if (box) take(box.width)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [width])
  /* One layout for every row: what the rows need between them, in this width. */
  const needs = useMemo(() => needsOf(rows), [rows])
  const layout = useMemo(() => rowLayout(width ?? measured, needs), [width, measured, needs])
  return (
    <div role="table" aria-label="Issues and pull requests" aria-rowcount={rows.length + 1}>
    {/* The column names, for a screen reader: a table says what each cell is. */}
    <div role="rowgroup" className="sr-only">
      <div role="row">
        <span role="columnheader">Selected</span>
        <span role="columnheader">Reference</span>
        <span role="columnheader">Relation</span>
        <span role="columnheader">Status</span>
        <span role="columnheader">Copy</span>
      </div>
    </div>
    {/* The list is the container its rows' query asks (`TITLE_HIDDEN_UNDER`): its own width, never the window's. */}
    <ul
      role="rowgroup"
      ref={list}
      data-fit={layout.fit}
      data-lines={layout.stacked ? 2 : 1}
      data-titled={layout.titled ? 'true' : 'false'}
      className={cn(LIST_CONTAINER, 'divide-border')}
    >
      {(groups ?? [{ title: null, rows: [...rows] }]).flatMap((group) => [
        ...(group.title === null
          ? []
          : [
              <li
                key={`space:${group.title}`}
                role="row"
                data-space-heading={group.title}
                className="sticky top-0 z-10 flex min-w-0 items-center bg-muted/80 px-2 py-0.5 text-xs font-medium text-muted-foreground backdrop-blur"
              >
                <span role="rowheader" aria-label={group.title} title={group.title === NO_SPACE ? undefined : group.title} className="min-w-0 truncate">
                  {group.path ? shortPath(group.path, roomIn((width ?? measured ?? 640) - 40)) : group.title}
                </span>
                <span aria-hidden="true" className="ml-auto pl-2 tabular-nums">{group.rows.length}</span>
              </li>,
            ]),
        ...group.rows.map((row) => (
        <ReferenceRow
          key={group.title === null ? row.key : `${group.title}:${row.key}`}
          row={row}
          landed={row.ref === landedOn}
          selected={picked.has(row.ref)}
          onPick={onPick}
          onToggle={onToggle}
          onOpenLink={onOpenLink ?? null}
          layout={layout}
          fresh={fresh?.has(row.ref) ?? false}
          onSeen={onSeen}
        />
        )),
      ])}
    </ul>
    </div>
  )
}

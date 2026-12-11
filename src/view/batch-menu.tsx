import { EyeOff, FolderInput, MoreHorizontal, Undo2 } from 'lucide-react'

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import type { BatchNote, SpaceOption } from '@/live/batch.ts'

/**
 * Move to a space and Don't track, on many references in one press (Jalez/kehikko#792; `live/batch.ts`).
 *
 * `BatchItems` is the section both menus draw: the selection menu (on what is selected) and `ShownMenu`, the bar's
 * menu while nothing is selected (on every row the list shows). The spaces are read when a menu opens, as "In epics"
 * is; until they are in, the section says so. Every label is text.
 */

/** What the section needs: the words for what it acts on, the spaces (null while they are read), and the two acts. */
export interface Batch {
  /** `12 selected`, `all 40 shown`. */
  noun: string
  /** The spaces to move to; null while they are read; `[]` when the project has none or they could not be read. */
  spaces: SpaceOption[] | null
  onMove: (space: SpaceOption) => void
  onUntrack: () => void
}

export function BatchItems({ batch }: { batch: Batch }) {
  return (
    <>
      <div data-batch-move className="px-2 py-1 text-[11px] leading-snug font-medium text-muted-foreground">
        <span className="flex items-center gap-1">
          <FolderInput className="size-3" aria-hidden="true" />
          Move {batch.noun} to
        </span>
        {batch.spaces === null && <span className="block font-normal">Reading the spaces…</span>}
        {batch.spaces?.length === 0 && <span className="block font-normal">This project has no spaces to move them to.</span>}
      </div>
      {batch.spaces?.map((space) => (
        <DropdownMenuItem key={space.id} data-move-to={space.id} title={space.label} onSelect={() => batch.onMove(space)} className="pl-6">
          <span className="truncate">{space.label}</span>
        </DropdownMenuItem>
      ))}
      <DropdownMenuItem data-item="untrack" onSelect={batch.onUntrack} title="Kehikot tells nothing more about these references in this project. Undo takes it back.">
        <EyeOff aria-hidden="true" />
        <span className="truncate">Don’t track {batch.noun}</span>
      </DropdownMenuItem>
    </>
  )
}

/** The bar's menu while nothing is selected: the batch acts on every row shown. Its icon alone; its name says it. */
export function ShownMenu({ batch, onOpen }: { batch: Batch; onOpen?: () => void }) {
  return (
    <DropdownMenu onOpenChange={(opened) => opened && onOpen?.()}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          data-shown-menu
          aria-label={`Act on ${batch.noun}: move to a space, or don’t track`}
          title={`Move ${batch.noun} to a space, or don’t track them`}
          className="ml-1 flex h-5 shrink-0 items-center rounded-sm border border-border bg-background px-1 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:text-foreground"
        >
          <MoreHorizontal className="size-3" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="top" collisionPadding={4} className="max-h-[70vh] max-w-[min(18rem,calc(100vw-0.5rem))] overflow-y-auto">
        <BatchItems batch={batch} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** What the last act did, above the list, with its Undo while the host named one. */
export function BatchNoteLine({ note, onUndo, onClose }: { note: BatchNote; onUndo: () => void; onClose: () => void }) {
  return (
    <p data-batch-note role="status" className="flex items-start gap-2 border-b border-border bg-muted px-3 py-1.5 text-xs text-muted-foreground">
      <span className="min-w-0 flex-1 break-words">{note.said}</span>
      {note.act && (
        <button type="button" data-batch-undo onClick={onUndo} className="flex shrink-0 items-center gap-1 rounded-sm border border-border bg-background px-1.5 py-0.5 text-[11px] leading-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
          <Undo2 className="size-3" aria-hidden="true" />
          Undo
        </button>
      )}
      <button type="button" aria-label="Close this note" onClick={onClose} className="shrink-0 rounded-sm px-1 text-[11px] leading-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
        ×
      </button>
    </p>
  )
}

export { DropdownMenuSeparator as BatchSeparator }

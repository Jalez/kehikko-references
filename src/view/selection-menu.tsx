import { Check, CheckCheck, ChevronDown, Copy, ExternalLink, Layers, List, ListChecks, X } from 'lucide-react'
import { useState } from 'react'

import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { linkSaid, NOT_IN_ANY_EPIC, type EpicsState } from '@/live/epics.ts'
import { openOutside } from '@/live/links.ts'
import type { CopyKind } from './copy-many.tsx'
import { BatchItems, type Batch } from './batch-menu.tsx'
import { copiedSaid, type Copied } from '@/live/copy.ts'

/**
 * The one menu for what is selected, in the module's bar, shown while one or
 * more rows are selected: "3 selected", and under it open them in the person's
 * own browser (confirmed first past `OPEN_MANY`), copy them linked with their
 * titles or as ids, and clear the selection (`selection.set` with an empty list,
 * which the protocol makes a real call).
 *
 * Under the actions, "In epics": every epic of the project the selected
 * references belong to (`epicsFor` in `live/epics.ts`), each a row that goes
 * there on the person's press (`view.goto { epic }`), the one open now marked.
 * Read when the menu opens (`onOpen`), never before.
 *
 * Drawn in the page, never as a header item: a clipboard write and a new window
 * both need the person's own press in this frame. With a host that draws the
 * module's footer (protocol 2.38.0) the same acts are footer items instead
 * (`live/footer.ts`), and a copy the clipboard refuses there is said. A Radix menu, so the trigger
 * opens it with Enter, Space or the down arrow, arrows move, Escape closes and
 * focus goes back to the trigger.
 */

/** "Select all shown", as the menu, the bar's button and the footer offer it. */
export interface SelectAll {
  /** How many rows the list shows. */
  shown: number
  /** Why it cannot be pressed (more than a selection may hold), or null. */
  refused: string | null
  onSelect: () => void
}

/** The words of "Select all shown". */
export function selectAllSaid(shown: number): string {
  return shown === 1 ? 'Select the one shown' : `Select all ${shown} shown`
}

/**
 * The bar's own "Select all", while nothing is selected (with something selected it is in the menu).
 * Below 24rem only its icon is drawn; its name says the whole thing at every width.
 */
export function SelectAllButton({ selectAll }: { selectAll: SelectAll }) {
  const said = selectAllSaid(selectAll.shown)
  return (
    <button
      type="button"
      data-select-all
      aria-label={said}
      title={selectAll.refused ?? said}
      disabled={selectAll.refused !== null}
      onClick={selectAll.onSelect}
      className="ml-2 flex h-5 shrink-0 items-center gap-1 rounded-sm border border-border bg-background px-1.5 text-[11px] leading-none text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
    >
      <CheckCheck className="size-3" aria-hidden="true" />
      <span className="hidden @sm:inline">Select all</span>
    </button>
  )
}

/**
 * "Copy all shown as a list": every row the filtered list draws, whatever is selected and however many,
 * as the list by space. Not held to the selection's 32: the copy is this page's own, of rows it holds.
 */
export interface CopyShown {
  shown: number
  /** The spaces are read (or there is no host to read them from): the copy can have its headings. */
  ready: boolean
  /** What the copy said a moment ago (`Copied 40`), or null. */
  copied: Copied | null
  onCopy: () => void
}

/** The words of "Copy all shown as a list". */
export function copyShownSaid(copy: Pick<CopyShown, 'shown' | 'ready'>): string {
  if (!copy.ready) return 'Copy the list (reading the spaces…)'
  return copy.shown === 1 ? 'Copy the one shown as a list' : `Copy all ${copy.shown} shown as a list`
}

/** The bar's own "Copy list", while nothing is selected: the whole shown list. Its icon alone under 24rem. */
export function CopyShownButton({ copy }: { copy: CopyShown }) {
  const said = copyShownSaid(copy)
  return (
    <button
      type="button"
      data-copy-shown
      aria-label={said}
      title={copy.copied ? copy.copied.plain : said}
      disabled={!copy.ready}
      onClick={copy.onCopy}
      className="ml-1 flex h-5 shrink-0 items-center gap-1 rounded-sm border border-border bg-background px-1.5 text-[11px] leading-none text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
    >
      {copy.copied ? <Check className="size-3" aria-hidden="true" /> : <List className="size-3" aria-hidden="true" />}
      <span className="hidden @sm:inline" aria-live="polite">{copy.copied ? copiedSaid(copy.copied) : 'Copy list'}</span>
    </button>
  )
}

/** More pages than this are asked about before they are opened. */
export const OPEN_MANY = 5

/** The sentence a person is asked before many windows open. */
export function openAsk(count: number): string {
  return `Open ${count} pages in your browser?`
}

export function SelectionMenu({
  count,
  urls,
  copied,
  onCopy,
  stacked = false,
  withStack = false,
  onStack,
  onClear,
  epics = null,
  onOpen,
  onGo,
  selectAll = null,
  copyShown = null,
  batch = null,
}: {
  count: number
  /** The addresses of the selected rows, in the order the list shows them. */
  urls: readonly (string | null | undefined)[]
  /** What was copied a moment ago, or null. */
  copied: Copied | null
  onCopy: (kind: CopyKind) => void
  /** Some selected row is in a stack: only then does "With stack" mean anything, so only then is it drawn. */
  stacked?: boolean
  /** Whether the copies above take the stacks along (off unless the person turned it on). */
  withStack?: boolean
  onStack?: (on: boolean) => void
  onClear: () => void
  /** The "In epics" section, or null where no host answers (nothing is drawn). */
  epics?: EpicsState | null
  /** The menu opened: the moment to read the epics. */
  onOpen?: () => void
  /** An epic was picked: go there. */
  onGo?: (slug: string) => void
  /** "Select all shown", while some row the list shows is not selected; null when all are. */
  selectAll?: SelectAll | null
  /** "Copy all shown as a list", while the list shows more than is selected; null otherwise. */
  copyShown?: CopyShown | null
  /** Move to a space and Don't track, on what is selected (`batch-menu.tsx`); null where no host answers them. */
  batch?: Batch | null
}) {
  const [asking, setAsking] = useState(false)
  const openable = urls.filter((url): url is string => Boolean(url))
  const open = () => {
    for (const url of openable) openOutside(url)
  }
  const done = copied !== null
  const button =
    'flex h-5 items-center rounded-sm px-1.5 text-[11px] leading-none outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring'

  if (asking) {
    return (
      <span data-selection-ask className="ml-2 flex shrink-0 flex-wrap items-center gap-1 text-[11px] leading-none">
        <span role="alert">{openAsk(openable.length)}</span>
        <button
          type="button"
          autoFocus
          onClick={() => {
            setAsking(false)
            open()
          }}
          className={`${button} border border-border bg-background`}
        >
          Open
        </button>
        <button type="button" onClick={() => setAsking(false)} className={`${button} text-muted-foreground`}>
          Cancel
        </button>
      </span>
    )
  }

  return (
    <span data-selection-menu className="ml-2 flex shrink-0 items-center">
      <DropdownMenu onOpenChange={(opened) => opened && onOpen?.()}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={`${count} selected: actions for the selected references`}
            className="flex h-5 items-center gap-1 rounded-sm border border-border bg-background px-1.5 text-[11px] leading-none text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:text-foreground"
          >
            {done ? <Check className="size-3" aria-hidden="true" /> : <ListChecks className="size-3" aria-hidden="true" />}
            <span aria-live="polite" title={copied?.plain}>{copied ? copiedSaid(copied) : `${count} selected`}</span>
            <ChevronDown className="size-3" aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" side="top" collisionPadding={4} className="max-h-[80vh] max-w-[min(18rem,calc(100vw-0.5rem))] overflow-y-auto">
          <DropdownMenuItem
            data-item="open"
            disabled={openable.length === 0}
            onSelect={() => (openable.length > OPEN_MANY ? setAsking(true) : open())}
          >
            <ExternalLink aria-hidden="true" />
            Open in your browser
          </DropdownMenuItem>
          <DropdownMenuItem data-item="copy" onSelect={() => onCopy('linked')}>
            <Copy aria-hidden="true" />
            Copy with links and titles
          </DropdownMenuItem>
          <DropdownMenuItem data-item="ids" onSelect={() => onCopy('ids')}>
            <Copy aria-hidden="true" />
            Copy ids
          </DropdownMenuItem>
          <DropdownMenuItem
            data-item="list"
            disabled={epics?.state === 'reading'}
            onSelect={() => onCopy('list')}
            title="Copy the selected references as a Markdown list, a heading per space, each linked with its title"
          >
            <List aria-hidden="true" />
            {epics?.state === 'reading' ? 'Copy as a list (reading the spaces…)' : 'Copy as a list, by space'}
          </DropdownMenuItem>
          {copyShown && (
            <DropdownMenuItem
              data-item="list-shown"
              disabled={!copyShown.ready}
              onSelect={copyShown.onCopy}
              title="Copy every reference the list shows, selected or not, as a Markdown list by space"
            >
              <List aria-hidden="true" />
              {copyShownSaid(copyShown)}
            </DropdownMenuItem>
          )}
          {stacked && onStack && (
            <DropdownMenuCheckboxItem
              data-item="stack"
              checked={withStack}
              onCheckedChange={(on) => onStack(on === true)}
              onSelect={(event) => event.preventDefault()}
              title="Add each stack the selected references are in to what Copy and Copy ids put on the clipboard"
            >
              With stack
            </DropdownMenuCheckboxItem>
          )}
          {batch && (
            <>
              <DropdownMenuSeparator />
              <BatchItems batch={batch} />
            </>
          )}
          <DropdownMenuSeparator />
          {selectAll && (
            <DropdownMenuItem
              data-item="select-all"
              disabled={selectAll.refused !== null}
              title={selectAll.refused ?? undefined}
              onSelect={selectAll.onSelect}
            >
              <CheckCheck aria-hidden="true" />
              {selectAllSaid(selectAll.shown)}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem data-item="clear" onSelect={onClear}>
            <X aria-hidden="true" />
            Clear selection
          </DropdownMenuItem>
          {epics && (
            <>
              <DropdownMenuSeparator />
              <div data-epics={epics.state} className="px-2 py-1 text-[11px] leading-snug">
                <div className="mb-0.5 flex items-center gap-1 font-medium text-muted-foreground">
                  <Layers className="size-3" aria-hidden="true" />
                  In epics
                </div>
                {epics.state === 'reading' && <div className="text-muted-foreground">Reading the epics…</div>}
                {epics.state === 'failed' && <div className="text-muted-foreground">{epics.why}</div>}
                {epics.state === 'read' && epics.links.length === 0 && (
                  <div className="text-muted-foreground">{NOT_IN_ANY_EPIC}</div>
                )}
              </div>
              {epics.state === 'read' &&
                epics.links.map((link) => (
                  <DropdownMenuItem key={link.slug} data-epic={link.slug} onSelect={() => onGo?.(link.slug)}>
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate">{link.title}</span>
                      {linkSaid(link) && <span className="truncate text-[10px] text-muted-foreground">{linkSaid(link)}</span>}
                    </span>
                    {link.open && (
                      <span data-open-now className="ml-auto shrink-0 pl-2 text-[10px] text-muted-foreground">
                        open now
                      </span>
                    )}
                  </DropdownMenuItem>
                ))}
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </span>
  )
}

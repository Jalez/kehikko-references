import { Check, ChevronDown, Copy } from 'lucide-react'
import { Fragment } from 'react'

import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { CHOICE_TICKS, type ChoiceKey, type CopyChoice } from '@/live/copy-choice.ts'
import { copiedSaid, type Copied } from '@/live/copy.ts'

/**
 * The copy, where the page draws its own bar (a host that does not draw the footer): the same checklist
 * the footer declares (`CHOICE_TICKS`), under its headings, and one Copy at the bottom. A tick keeps the
 * menu open; Copy writes in the person's press (`onCopy`) and closes it. A Radix menu: Enter, Space or the
 * down arrow open it, arrows move, Space ticks, Escape closes and focus goes back to the trigger. Under
 * 24rem the trigger is its icon alone; its name says the whole thing at every width.
 */
export function CopyMenu({
  choice,
  offersSelected,
  onTick,
  onCopy,
  copied,
  nothing,
}: {
  choice: CopyChoice
  /** Whether "Only the selected" means anything: something is selected, and not everything shown. */
  offersSelected: boolean
  onTick: (key: ChoiceKey, on: boolean) => void
  onCopy: () => void
  /** What the last copy took, said for a moment, or null. */
  copied: Copied | null
  /** Why there is nothing to copy, or null. */
  nothing: string | null
}) {
  const ticks = CHOICE_TICKS.filter((tick) => tick.key !== 'selected' || offersSelected)
  return (
    <span data-copy-menu className="ml-1 flex shrink-0 items-center">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            data-copy-trigger
            aria-label="Copy: choose what to copy"
            title={copied ? copied.plain : 'Copy'}
            className="flex h-5 items-center gap-1 rounded-sm border border-border bg-background px-1.5 text-[11px] leading-none text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:text-foreground"
          >
            {copied ? <Check className="size-3" aria-hidden="true" /> : <Copy className="size-3" aria-hidden="true" />}
            <span className="hidden @sm:inline" aria-live="polite">{copied ? copiedSaid(copied) : 'Copy'}</span>
            <ChevronDown className="size-3" aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" side="top" collisionPadding={4} className="max-h-[80vh] max-w-[min(18rem,calc(100vw-0.5rem))] overflow-y-auto">
          {ticks.map((tick, at) => (
            <Fragment key={tick.key}>
              {(at === 0 || ticks[at - 1]!.group !== tick.group) && (
                <>
                  {at > 0 && <DropdownMenuSeparator />}
                  <DropdownMenuLabel className="text-[11px] text-muted-foreground">{tick.group}</DropdownMenuLabel>
                </>
              )}
              <DropdownMenuCheckboxItem
                data-tick={tick.key}
                checked={choice[tick.key]}
                title={tick.tooltip}
                onCheckedChange={(on) => onTick(tick.key, on === true)}
                onSelect={(event) => event.preventDefault()}
              >
                {tick.label}
              </DropdownMenuCheckboxItem>
            </Fragment>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem data-item="copy" disabled={nothing !== null} title={nothing ?? undefined} onSelect={onCopy}>
            <Copy aria-hidden="true" />
            Copy
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </span>
  )
}

import { LIMITS, runOpenRefusal, type FooterItemInput, type RunCopy } from 'kehikot-module-protocol'

import { copiedSaid, type Copied } from './copy.ts'
import { headingSaid, type HeadingFacts } from '@/view/heading.tsx'
import { linkSaid, NOT_IN_ANY_EPIC, type EpicsState } from './epics.ts'

/**
 * The module's footer as the host draws it (`kehikot.footer`, protocol 2.38.0).
 *
 * The same facts the module's own bar (`view/heading.tsx`) draws, from the same
 * words (`headingSaid`), as items a host lays out in one row: the count first
 * (the one text a narrow row keeps), then the scope, the age and what is unread,
 * each `optional` so they go before the count does. While rows are selected,
 * the selection menu's acts follow at the row's end: open, copy, copy ids, the
 * epics the selection is in, and clear.
 *
 * Declared only when the greeting said the host draws it (`drawsFooter`) AND
 * carries out a copy and an open itself (`hostCarries`, protocol 2.40.0): a press
 * the host relays reaches this page with no user activation, so the clipboard and
 * new windows refuse this page. The copy runs hand the host their text (`copy`)
 * and Open hands it the address (`open`), and the host does the act in the
 * person's click. With any other host the page draws its own bar and selection
 * menu, where the person's click is in this page, and declares nothing
 * (`declaresFooter`). When there is no list on screen the page declares `[]`.
 */

/** Whether this page declares its footer: the host draws it and carries out both acts the selection needs. */
export function declaresFooter(drawsFooter: boolean | null | undefined, carries: readonly string[] | null | undefined): boolean {
  return drawsFooter === true && !!carries && carries.includes('copy') && carries.includes('open')
}

/** What is selected, as the footer needs it, or nothing selected. */
export interface FooterSelection {
  count: number
  /** How many of the selected rows have an address to open. */
  openable: number
  /** What was copied a moment ago (how many, and the stacks that came along), or null. */
  copied: Copied | null
  /** The "In epics" reading, or null where no host answers it. */
  epics: EpicsState | null
  /** Some selected row is in a stack: only then is "With stack" in the footer. */
  stacked?: boolean
  /** Whether the copies take the stacks along (off unless turned on). */
  withStack?: boolean
  /** What Copy and Copy ids put on the clipboard (protocol 2.40.0: the host writes it), with the stacks only if `withStack`. */
  linked?: RunCopy
  ids?: RunCopy
  /** What "Copy list" puts on the clipboard: a Markdown list, a heading per space (`list-copy.ts`). */
  list?: RunCopy
  /** The spaces are still being read: "Copy list" waits for them rather than copying without headings. */
  listReading?: boolean
  /** The selected rows' addresses that can be opened, in order. */
  urls?: readonly string[]
}

/** A copy the host may carry: within the protocol's caps, the html dropped before the plain text is given up. */
export function carriedCopy(copy: RunCopy | undefined): RunCopy | null {
  if (!copy || copy.plain.length === 0 || copy.plain.length > LIMITS.RUN_COPY_PLAIN) return null
  if (copy.html !== undefined && (copy.html.length === 0 || copy.html.length > LIMITS.RUN_COPY_HTML)) return { plain: copy.plain }
  return copy
}

/** Why the footer cannot copy this much, said where the run is drawn. */
export const COPY_TOO_MUCH = 'That is more than the footer can copy at once. Press ⌘C in the list to copy the selected references.'
/** Why the footer cannot copy the whole shown list. */
export const COPY_TOO_MUCH_SHOWN = 'That is more than the footer can copy at once. Narrow the list, or copy it in parts.'
/** Why Open is flat with several selected: one press is one window. */
export const OPEN_ONE = 'The footer opens one reference at a time: select just one, or open each from its row.'

/** The footer's ids, which a press names. */
export const FOOTER = {
  count: 'count',
  scope: 'scope',
  news: 'news',
  age: 'age',
  unread: 'unread',
  selected: 'selected',
  open: 'open',
  copy: 'copy',
  copyIds: 'copy-ids',
  copyList: 'copy-list',
  copyShown: 'copy-shown',
  heading: 'list-heading',
  moveTo: 'move-to',
  untrack: 'untrack',
  selectAll: 'select-all',
  stack: 'with-stack',
  epics: 'epics',
  clear: 'clear',
  position: 'position',
  menuCopied: 'menu-copied',
  trouble: 'trouble',
  troubleRetry: 'trouble-retry',
  troubleClose: 'trouble-close',
} as const

/**
 * What else the footer reads out: where the one-up view is (`3 / 12`, first, so a
 * folded two-row container keeps it), and what the item menu just copied
 * ("Copied 12"), or why it did not.
 */
export interface FooterNow {
  position?: string | null
  /** The item menu's last copy, said for a few seconds: what it took, or a refusal sentence. */
  menu?: { said: string; tooltip?: string } | null
  /**
   * Sources that could not be read and whose notice is not closed: what to say, the plain words and
   * the host's own text for the tooltip, and whether a read is under way. Try again and Dismiss act
   * on this text (`actsOn`).
   */
  trouble?: { text: string; tooltip: string; busy: boolean } | null
  /** "Select all shown", while some shown row is not selected: how many are shown, and why it cannot be pressed. */
  selectAll?: { shown: number; refused: string | null } | null
  /**
   * "Copy list" of everything shown, while the list shows more than is selected: how many, what it copied a moment ago,
   * and the text the host writes (null while the spaces are read).
   */
  copyShown?: { shown: number; copied: Copied | null; list: RunCopy | null } | null
  /**
   * Move to a space and Don't track (protocol 2.172.0), on what is selected or else every row shown: the words for it
   * and the spaces (null while they are read). The page asks the host on the press; the host's own press on the
   * footer is what makes it the person's.
   */
  batch?: { noun: string; spaces: readonly { id: string; label: string }[] | null } | null
  /**
   * The person's line above a copied list (Jalez/kehikko#880), as a field to type it into: present only while a list
   * copy is offered and the host draws fields (`footerDraws(…, 'input')`). Empty: the list has no heading.
   */
  heading?: { value: string } | null
}

/** What the heading field says while empty. */
export const HEADING_PLACEHOLDER = 'List heading (optional)'

/** Cut to `max` characters, with an ellipsis when cut. */
function cut(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`
}

/** The footer's items for what the page is showing. */
export function footerItems(facts: HeadingFacts, selection: FooterSelection | null = null, now: FooterNow = {}): FooterItemInput[] {
  const said = headingSaid(facts)
  const tip = (text: string) => cut(text, LIMITS.FOOTER_TOOLTIP)
  const items: FooterItemInput[] = []
  if (now.position) items.push({ kind: 'text', id: FOOTER.position, text: now.position, tooltip: 'Which reference is on screen, of those shown. Scroll or use the arrow keys for the next.' })
  items.push({ kind: 'text', id: FOOTER.count, text: said.count, tooltip: tip(said.title), ...(now.position ? { optional: true } : {}) })
  if (now.menu) items.push({ kind: 'text', id: FOOTER.menuCopied, text: now.menu.said, align: 'end', ...(now.menu.tooltip ? { tooltip: tip(now.menu.tooltip) } : {}) })
  if (said.within) items.push({ kind: 'text', id: FOOTER.scope, text: said.within, optional: true, tooltip: tip(`What the count is of: ${said.within}.`) })
  if (said.news) items.push({ kind: 'text', id: FOOTER.news, text: said.news, tooltip: tip('Somebody else acted on these since you last looked at them on this kehikko. Select one to mark it seen.') })
  if (said.age) items.push({ kind: 'text', id: FOOTER.age, text: said.age, optional: true })
  if (said.gaps) items.push({ kind: 'text', id: FOOTER.unread, text: said.gaps, optional: true, tooltip: tip(said.why.join('\n')) })
  if (now.trouble) {
    items.push({ kind: 'text', id: FOOTER.trouble, text: now.trouble.busy ? 'Reading…' : now.trouble.text, level: 'warn', tooltip: tip(now.trouble.tooltip) })
    items.push({
      kind: 'run',
      id: FOOTER.troubleRetry,
      label: 'Try again',
      icon: 'refresh',
      actsOn: FOOTER.trouble,
      optional: true,
      disabled: now.trouble.busy ? 'Reading the trackers now.' : null,
      tooltip: 'Read the trackers again.',
    })
    items.push({ kind: 'run', id: FOOTER.troubleClose, label: 'Dismiss', icon: 'x', actsOn: FOOTER.trouble, optional: true, tooltip: 'Dismiss this until a source fails differently.' })
  }
  if (now.selectAll) {
    items.push({
      kind: 'run',
      id: FOOTER.selectAll,
      label: 'Select all',
      icon: 'check',
      align: 'end',
      optional: true,
      tooltip: tip(now.selectAll.shown === 1 ? 'Select the one reference shown.' : `Select all ${now.selectAll.shown} references shown.`),
      disabled: now.selectAll.refused,
    })
  }
  /* Before the copies it heads, folded first when the row is narrow. Enter keeps what was typed; empty is no heading. */
  if (now.heading && (now.copyShown || (selection && selection.count > 0))) {
    items.push({
      kind: 'input',
      id: FOOTER.heading,
      label: 'List heading',
      value: now.heading.value,
      placeholder: HEADING_PLACEHOLDER,
      align: 'end',
      optional: true,
      tooltip: 'A line of your own above what Copy list copies. Press Enter to keep it; leave it empty for none.',
    })
  }
  if (now.copyShown) {
    const list = now.copyShown.list === null ? null : carriedCopy(now.copyShown.list)
    items.push({
      kind: 'run',
      id: FOOTER.copyShown,
      label: now.copyShown.copied ? copiedSaid(now.copyShown.copied) : 'Copy list',
      align: 'end',
      optional: true,
      tooltip: tip(
        now.copyShown.copied
          ? now.copyShown.copied.plain
          : `Copy all ${now.copyShown.shown} references shown as a Markdown list, a heading per space, selected or not.`,
      ),
      ...(now.copyShown.list === null ? { disabled: 'Reading the spaces the references are in.' } : list ? { copy: list } : { disabled: COPY_TOO_MUCH_SHOWN }),
    })
  }
  if (!selection || selection.count < 1) {
    pushBatch(items, now.batch, tip)
    return items
  }

  const epics = selection.epics
  const none = epics?.state === 'read' && epics.links.length === 0
  const copied = selection.copied
  items.push({
    kind: 'text',
    id: FOOTER.selected,
    text: copied ? copiedSaid(copied) : `${selection.count} selected`,
    align: 'end',
    /* Just after a copy the tooltip is what went on the clipboard, stacks and all. */
    ...(copied
      ? { tooltip: tip(copied.plain) }
      : none
        ? { tooltip: NOT_IN_ANY_EPIC }
        : epics?.state === 'failed'
          ? { tooltip: tip(epics.why) }
          : {}),
  })
  /* Protocol 2.40.0: Open hands the host one https address, which it opens in the person's click. */
  const openable = (selection.urls ?? []).filter((url) => runOpenRefusal(url) === null)
  const one = openable.length === 1 ? openable[0] : undefined
  items.push({
    kind: 'run',
    id: FOOTER.open,
    label: 'Open in browser',
    icon: 'external',
    align: 'end',
    optional: true,
    disabled: selection.openable === 0 ? 'None of the selected references has an address to open.' : one === undefined ? OPEN_ONE : null,
    tooltip: 'Open the selected reference in your own browser.',
    ...(one !== undefined ? { open: one } : {}),
  })
  /* And the copies hand the host their text, which it writes in the person's click. */
  const linked = carriedCopy(selection.linked)
  const ids = carriedCopy(selection.ids)
  const withStack = selection.stacked === true && selection.withStack === true
  items.push({
    kind: 'run',
    id: FOOTER.copy,
    label: 'Copy',
    align: 'end',
    optional: true,
    tooltip: withStack ? 'Copy the selected references with links and titles, and the stacks they are in.' : 'Copy the selected references with links and titles.',
    ...(linked ? { copy: linked } : { disabled: COPY_TOO_MUCH }),
  })
  items.push({
    kind: 'run',
    id: FOOTER.copyIds,
    label: 'Copy ids',
    align: 'end',
    optional: true,
    tooltip: withStack ? 'Copy the ids of the selected references, and the stacks they are in.' : 'Copy the ids of the selected references, nothing else.',
    ...(ids ? { copy: ids } : { disabled: COPY_TOO_MUCH }),
  })
  /* Beside the two copies it changes, and only where it means something: a stack is selected. */
  if (selection.stacked) {
    items.push({
      kind: 'toggle',
      id: FOOTER.stack,
      label: 'With stack',
      checked: selection.withStack === true,
      align: 'end',
      optional: true,
      tooltip: 'Add each stack the selected references are in to what Copy and Copy ids put on the clipboard.',
    })
  }
  /* After "With stack", which changes only the two copies above; the list copy takes no stacks. */
  const list = carriedCopy(selection.list)
  items.push({
    kind: 'run',
    id: FOOTER.copyList,
    label: 'Copy list',
    align: 'end',
    optional: true,
    tooltip: 'Copy the selected references as a Markdown list, a heading per space, each linked with its title.',
    ...(selection.listReading ? { disabled: 'Reading the spaces the references are in.' } : list ? { copy: list } : { disabled: COPY_TOO_MUCH }),
  })
  if (epics?.state === 'read') {
    const options = epics.links
      .filter((link) => link.slug.length <= LIMITS.HEADER_ID)
      .slice(0, LIMITS.HEADER_OPTIONS)
      .map((link) => ({ id: link.slug, label: cut(link.open ? `${link.title} (open now)` : link.title, LIMITS.HEADER_LABEL) }))
    if (options.length) {
      items.push({
        kind: 'go',
        id: FOOTER.epics,
        label: 'In epics',
        options,
        align: 'end',
        optional: true,
        tooltip: tip(
          ['The epics the selected references are in.', ...epics.links.map((link) => [link.title, linkSaid(link)].filter(Boolean).join(': '))].join('\n'),
        ),
      })
    }
  }
  pushBatch(items, now.batch, tip)
  items.push({ kind: 'run', id: FOOTER.clear, label: 'Clear selection', icon: 'x', align: 'end' })
  return items
}

/** "Move to" (a jump-like choice of spaces) and "Don't track", on what the batch names. */
function pushBatch(items: FooterItemInput[], batch: FooterNow['batch'], tip: (text: string) => string): void {
  if (!batch) return
  const options = (batch.spaces ?? [])
    .filter((space) => space.id.length <= LIMITS.HEADER_ID)
    .slice(0, LIMITS.HEADER_OPTIONS)
    .map((space) => ({ id: space.id, label: cut(space.label, LIMITS.HEADER_LABEL) }))
  if (options.length) {
    items.push({ kind: 'go', id: FOOTER.moveTo, label: 'Move to', options, align: 'end', optional: true, tooltip: tip(`Move ${batch.noun} to a space, in one act with one Undo.`) })
  }
  items.push({
    kind: 'run',
    id: FOOTER.untrack,
    label: 'Don’t track',
    align: 'end',
    optional: true,
    tooltip: tip(`Kehikot tells nothing more about ${batch.noun} in this project. One act, with one Undo.`),
  })
}

/** What a footer press can do, handed in by the page. */
export interface FooterActs {
  /** The host copied the selection (protocol 2.40.0): say so ("Copied 3", "Copied 2 + stack"); nothing is written here. */
  copied: (kind: 'linked' | 'ids' | 'list') => void
  /** Select every row the list shows. */
  selectAll?: () => void
  /** The host copied the whole shown list: say so. */
  shownCopied?: () => void
  /** Move what the batch names to a space, by its option id. */
  moveTo?: (space: string) => void
  /** Don't track what the batch names. */
  untrack?: () => void
  /** "With stack" was turned on or off. */
  setStack: (on: boolean) => void
  clear: () => void
  /** Read the trackers again. */
  retry?: () => void
  /** The list heading was typed and Enter pressed: keep it ('' for none). */
  setHeading?: (heading: string) => void
  /** Close the read-failure notices on show. */
  closeTroubles?: () => void
  goToEpic: (slug: string) => Promise<boolean>
}

/** Why a copy from the footer did not land: the host could not write the clipboard. */
export const COPY_REFUSED = 'The clipboard did not take that copy. Press ⌘C in the list to copy the selected references.'
/** Why an open from the footer did not happen: the host did not open it. */
export const OPEN_REFUSED = 'Kehikot did not open that page. Open it from its row in the list.'

/**
 * A press on one of the footer's items: nothing for "taken", a sentence for
 * "not taken, and why". The page declares the footer again from its new state.
 */
export async function footerPressed(item: string, value: unknown, acts: FooterActs, carried?: 'copy' | 'open'): Promise<string | void> {
  /* The host did the act in the person's click (protocol 2.40.0); this page only says what came of it. */
  if (item === FOOTER.open) return carried === 'open' ? undefined : OPEN_REFUSED
  if (item === FOOTER.copy || item === FOOTER.copyIds || item === FOOTER.copyList) {
    if (carried !== 'copy') return COPY_REFUSED
    return void acts.copied(item === FOOTER.copyIds ? 'ids' : item === FOOTER.copyList ? 'list' : 'linked')
  }
  if (item === FOOTER.selectAll) return void acts.selectAll?.()
  if (item === FOOTER.moveTo) {
    if (typeof value !== 'string') return 'Pick a space to move them to.'
    return void acts.moveTo?.(value)
  }
  if (item === FOOTER.untrack) return void acts.untrack?.()
  if (item === FOOTER.copyShown) {
    if (carried !== 'copy') return COPY_REFUSED
    return void acts.shownCopied?.()
  }
  if (item === FOOTER.stack) {
    if (typeof value !== 'boolean') return 'Say whether to copy with the stack: true or false.'
    return void acts.setStack(value)
  }
  if (item === FOOTER.heading) {
    if (typeof value !== 'string') return 'Type the heading for a copied list, or leave it empty for none.'
    return void acts.setHeading?.(value)
  }
  if (item === FOOTER.troubleRetry) return void acts.retry?.()
  if (item === FOOTER.troubleClose) return void acts.closeTroubles?.()
  if (item === FOOTER.clear) return void acts.clear()
  if (item === FOOTER.epics) {
    if (typeof value !== 'string') return 'Pick an epic to go to.'
    return (await acts.goToEpic(value)) ? undefined : `The host would not go to ${value}.`
  }
  return `Nothing in this footer is called ${item}.`
}

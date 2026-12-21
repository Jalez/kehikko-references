import { LIMITS, runOpenRefusal, type FooterItemInput, type RunCopy } from 'kehikot-module-protocol'

import { copiedSaid, type Copied } from './copy.ts'
import { CHOICE_TICKS, type ChoiceKey, type CopyChoice } from './copy-choice.ts'
import { headingSaid, type HeadingFacts } from '@/view/heading.tsx'
import { linkSaid, NOT_IN_ANY_EPIC, type EpicsState } from './epics.ts'

/**
 * The module's footer as the host draws it (`kehikot.footer`, protocol 2.38.0).
 *
 * The same facts the module's own bar (`view/heading.tsx`) draws, from the same
 * words (`headingSaid`), as items a host lays out in one row: the count first
 * (the one text a narrow row keeps), then the scope, the age and what is unread,
 * each `optional` so they go before the count does. At the row's end, the copy:
 * a checklist of what it takes and one Copy (`copy-choice.ts`). While rows are
 * selected, the selection's acts are there too: open, the epics the selection is
 * in, and clear.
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
export const COPY_TOO_MUCH = 'That is more than the footer can copy at once. Narrow the list, or copy it in parts.'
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
  moveTo: 'move-to',
  untrack: 'untrack',
  review: 'review-lists',
  selectAll: 'select-all',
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
  review?: boolean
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
   * The copy (`copy-choice.ts`): the checklist of what it takes, and one Copy. `choice` is the person's,
   * `offersSelected` whether "Only the selected" means anything now, `text` what the host writes (null with
   * `working` while it is worked out, or with `nothing` when there is nothing to copy), `copied` what it said.
   */
  copy?: FooterCopy | null
  /**
   * Move to a space and Don't track (protocol 2.172.0), on what is selected or else every row shown: the words for it
   * and the spaces (null while they are read). The page asks the host on the press; the host's own press on the
   * footer is what makes it the person's.
   */
  batch?: { noun: string; spaces: readonly { id: string; label: string }[] | null } | null
}

/** The copy's part of the footer. */
export interface FooterCopy {
  choice: CopyChoice
  offersSelected: boolean
  text: RunCopy | null
  working?: string | null
  nothing?: string | null
  copied: Copied | null
}

/** A tick's footer id: `copy-ready`, `copy-bySpace`. */
export const tickId = (key: ChoiceKey) => `copy-${key}`
const TICK_OF = new Map(CHOICE_TICKS.map((tick) => [tickId(tick.key), tick.key]))

/**
 * The checklist and its one Copy: a toggle per tick under its heading, then Copy, which hands the host the text.
 * Each marked `menu` (protocol 2.207.0): a host draws them in the footer's "⋯" at every width, the checklist over
 * the button. Each `optional` too, so a host before 2.207.0 still puts them together in "⋯" when narrow.
 */
function pushCopy(items: FooterItemInput[], copy: FooterCopy | null | undefined, tip: (text: string) => string): void {
  if (!copy) return
  for (const tick of CHOICE_TICKS) {
    if (tick.key === 'selected' && !copy.offersSelected) continue
    items.push({ kind: 'toggle', id: tickId(tick.key), label: tick.label, group: tick.group, checked: copy.choice[tick.key], align: 'end', optional: true, menu: true, actsOn: FOOTER.count, tooltip: tip(tick.tooltip) })
  }
  const text = copy.text === null ? null : carriedCopy(copy.text)
  const said = copy.copied ? copiedSaid(copy.copied) : null
  items.push({
    kind: 'run',
    id: FOOTER.copy,
    label: 'Copy',
    group: 'Copy',
    align: 'end',
    optional: true,
    menu: true,
    actsOn: FOOTER.count,
    ...(said ? { result: cut(said, LIMITS.HEADER_RESULT) } : {}),
    tooltip: tip(copy.copied ? [copy.copied.left?.full, copy.copied.plain].filter(Boolean).join('\n\n') : 'Copy what the ticks above say.'),
    ...(copy.nothing
      ? { disabled: copy.nothing }
      : copy.working || copy.text === null
        ? { disabled: copy.working ?? 'Working out what to copy.' }
        : text
          ? { copy: text }
          : { disabled: COPY_TOO_MUCH }),
  })
}

/**
 * The protocol holds a footer to `LIMITS.FOOTER_ITEMS`. Past it, what only says something goes first, then the
 * rarer acts, each in this order, so the copy's checklist and the selection's own acts stay.
 */
const GIVE_WAY: readonly string[] = ['age', 'unread', 'scope', 'news', 'menu-copied', 'trouble-close', 'select-all', 'untrack', 'move-to', 'epics', 'trouble-retry']
function fitted(items: FooterItemInput[]): FooterItemInput[] {
  let out = items
  for (const id of GIVE_WAY) {
    if (out.length <= LIMITS.FOOTER_ITEMS) break
    out = out.filter((item) => item.id !== id)
  }
  return out.slice(0, LIMITS.FOOTER_ITEMS)
}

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
  if (now.review) items.push({
    kind: 'run', id: FOOTER.review, label: 'Review lists', align: 'end', optional: true,
    tooltip: 'Check readiness or find changes for a reviewer and select the matches.',
  })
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
  if (!selection || selection.count < 1) {
    pushCopy(items, now.copy, tip)
    pushBatch(items, now.batch, tip)
    return fitted(items)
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
  /* The checklist and its one Copy, which hands the host its text to write in the person's click. */
  pushCopy(items, now.copy, tip)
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
  return fitted(items)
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
  review?: () => void
  /** The host wrote the copy (protocol 2.40.0): say so ("Copied 3", "Copied 2 + stack"); nothing is written here. */
  copied: () => void
  /** A tick of the copy's checklist was turned on or off. */
  setChoice: (key: ChoiceKey, on: boolean) => void
  /** Select every row the list shows. */
  selectAll?: () => void
  /** Move what the batch names to a space, by its option id. */
  moveTo?: (space: string) => void
  /** Don't track what the batch names. */
  untrack?: () => void
  clear: () => void
  /** Read the trackers again. */
  retry?: () => void
  /** Close the read-failure notices on show. */
  closeTroubles?: () => void
  goToEpic: (slug: string) => Promise<boolean>
}

/** Why a copy from the footer did not land: the host could not write the clipboard. */
export const COPY_REFUSED = 'The clipboard did not take that copy. Press Copy again, or ⌘C in the list for the selected references.'
/** Why an open from the footer did not happen: the host did not open it. */
export const OPEN_REFUSED = 'Kehikot did not open that page. Open it from its row in the list.'

/**
 * A press on one of the footer's items: nothing for "taken", a sentence for
 * "not taken, and why". The page declares the footer again from its new state.
 */
export async function footerPressed(item: string, value: unknown, acts: FooterActs, carried?: 'copy' | 'open'): Promise<string | void> {
  /* The host did the act in the person's click (protocol 2.40.0); this page only says what came of it. */
  if (item === FOOTER.open) return carried === 'open' ? undefined : OPEN_REFUSED
  if (item === FOOTER.copy) {
    if (carried !== 'copy') return COPY_REFUSED
    return void acts.copied()
  }
  const tick = TICK_OF.get(item)
  if (tick) {
    if (typeof value !== 'boolean') return 'Say whether to tick it: true or false.'
    return void acts.setChoice(tick, value)
  }
  if (item === FOOTER.review) return void acts.review?.()
  if (item === FOOTER.selectAll) return void acts.selectAll?.()
  if (item === FOOTER.moveTo) {
    if (typeof value !== 'string') return 'Pick a space to move them to.'
    return void acts.moveTo?.(value)
  }
  if (item === FOOTER.untrack) return void acts.untrack?.()
  if (item === FOOTER.troubleRetry) return void acts.retry?.()
  if (item === FOOTER.troubleClose) return void acts.closeTroubles?.()
  if (item === FOOTER.clear) return void acts.clear()
  if (item === FOOTER.epics) {
    if (typeof value !== 'string') return 'Pick an epic to go to.'
    return (await acts.goToEpic(value)) ? undefined : `The host would not go to ${value}.`
  }
  return `Nothing in this footer is called ${item}.`
}

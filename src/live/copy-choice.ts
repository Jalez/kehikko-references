import { escapeHtml, idsOfAll, payloadOfAll, type Copied, type Payload } from './copy.ts'
import type { Enricher } from './enrich.ts'
import type { EpicsReading } from './epics.ts'
import { forgeRef, groupBySpace, lineOf, whoOf, type Group, type Listed } from './list-copy.ts'
import { LIVE_MOST, liveAsk, type Live, type LiveReader } from './live-check.ts'
import type { Reference } from './reference.ts'
import { readyForReview, suggestReviewer } from './review.ts'
import { stacksOf } from './stack.ts'

/**
 * THE copy of several references (the person's "one checklist and one Copy button"). Whatever a copy is
 * pressed from — the footer the host draws, the page's own Copy menu, ⌘C in the list, the item menu — and
 * `list_for_review` at the module's door, the text is made here, from the rows and a `CopyChoice`: what to
 * take, how to group it, and what each line carries. There is no other way of making a copy's text.
 *
 * The six ticks, and what they are:
 *
 * - **Only the selected** (`selected`): the selected rows; off, every row the list shows. With nothing
 *   selected, or everything shown selected, it is not offered and the copy is of what is shown.
 * - **Only ready for review** (`ready`): of those, the open changes that are ready as they stand now
 *   (`readyForReview`, checked live with git, `standing`). What could not be told is left out and said.
 * - **By space** (`bySpace`): a `### a › b` heading per space and a bullet per line (`groupBySpace`);
 *   off, one line after another.
 * - **Titles and links** (`links`): each reference linked, then its title; off, the ids alone.
 * - **Stack tree** (`stack`): each stack a copied row is in, drawn whole as a tree where its rows are.
 * - **Suggested reviewer** (`reviewer`): who could review each change (`review.ts`), or who reviewed it
 *   before its newest commits; with any of those, the list is split into "To review" and "To review again".
 *
 * Text, never markup: titles and space names are escaped in the html, and the links are the only thing
 * made into anything.
 */

export interface CopyChoice {
  selected: boolean
  ready: boolean
  bySpace: boolean
  links: boolean
  stack: boolean
  reviewer: boolean
}

/** A copy before the person changes anything: the selected rows (or what is shown), linked with their titles, one a line. */
export const DEFAULT_CHOICE: CopyChoice = { selected: true, ready: false, bySpace: false, links: true, stack: false, reviewer: false }

export type ChoiceKey = keyof CopyChoice

/** Each tick: its words, the heading it is under in the checklist, and what it does, in that order. */
export const CHOICE_TICKS: readonly { key: ChoiceKey; label: string; group: string; tooltip: string }[] = [
  { key: 'selected', label: 'Only the selected', group: 'Include', tooltip: 'Copy the selected references. Off: every reference the list shows.' },
  { key: 'ready', label: 'Only ready for review', group: 'Include', tooltip: 'Only the open changes ready for review as they stand now. What could not be checked is left out and said.' },
  { key: 'bySpace', label: 'By space', group: 'Group', tooltip: 'A heading per space, a bullet per reference. Off: one line after another.' },
  { key: 'links', label: 'Titles and links', group: 'Each line', tooltip: 'Each reference linked, then its title. Off: the ids alone.' },
  { key: 'stack', label: 'Stack tree', group: 'Each line', tooltip: 'Each stack a copied reference is in, drawn whole as a tree.' },
  { key: 'reviewer', label: 'Suggested reviewer', group: 'Each line', tooltip: 'Who could review each change, or who reviewed it before its newest commits.' },
]

/** The six letters a choice is kept as (`keep.ts`): one per tick, upper case when on. */
const LETTERS: Record<ChoiceKey, string> = { selected: 's', ready: 'r', bySpace: 'g', links: 'l', stack: 'k', reviewer: 'v' }

export function choiceWritten(choice: CopyChoice): string {
  return (Object.keys(LETTERS) as ChoiceKey[]).map((key) => (choice[key] ? LETTERS[key].toUpperCase() : LETTERS[key])).join('')
}

/** A kept choice, or null for anything that is not one: every letter there once, each in either case. */
export function choiceRead(raw: unknown): CopyChoice | null {
  if (typeof raw !== 'string' || raw.length !== 6) return null
  const out = { ...DEFAULT_CHOICE }
  for (const key of Object.keys(LETTERS) as ChoiceKey[]) {
    const letter = LETTERS[key]
    if (raw.includes(letter.toUpperCase())) out[key] = true
    else if (raw.includes(letter)) out[key] = false
    else return null
  }
  return out
}

/** Whether "Only the selected" means anything: something is selected, and not everything shown. */
export const choosesSelected = (selected: number, shown: number): boolean => selected > 0 && selected < shown

/** The rows a choice starts from: the selected ones when it says so and there are any, otherwise every row shown. */
export function rowsFor<Row>(choice: CopyChoice, shown: readonly Row[], selected: readonly Row[]): Row[] {
  return choice.selected && selected.length > 0 ? [...selected] : [...shown]
}

/** A row as a copy line needs it. */
export type CopyRow = Reference & Listed

/** What the formatting needs beside the rows: the spaces (for "By space") and every row's address (for the stacks). */
export interface CopyContext {
  spaces?: EpicsReading | null
  urls?: ReadonlyMap<string, string>
}

/** A row's who, when the choice carries reviewers. */
const whoIf = (row: Listed, choice: CopyChoice): string => (choice.reviewer ? whoOf(row, true) : '')

/** One group's lines. Flat lines are lines; under a heading they are bullets, unless a stack is drawn as a tree. */
function linesOf(rows: readonly Listed[], choice: CopyChoice, urls: ReadonlyMap<string, string> | undefined, bullets: boolean): Payload {
  if (!choice.links) {
    const withWho = rows.map((row) => ({ ...row, ref: `${bullets ? forgeRef(row) : row.ref}${whoIf(row, choice)}` }))
    if (bullets && !choice.stack) {
      return { plain: withWho.map((row) => `- ${row.ref}`).join('\n'), html: `<ul>${withWho.map((row) => `<li>${escapeHtml(row.ref)}</li>`).join('')}</ul>` }
    }
    /* Ids with a reviewer each stand on a line of their own; without, they are one line, as a prompt takes them. */
    const ids = idsOfAll(withWho, { stack: choice.stack })
    if (!choice.reviewer) return ids
    const plain = ids.plain.replace(withWho.map((row) => row.ref).join(' '), withWho.map((row) => row.ref).join('\n'))
    return { plain, html: `<pre>${escapeHtml(plain)}</pre>` }
  }
  if (choice.stack || !bullets) {
    const titled = rows.map((row) => ({ ...row, title: `${row.title.replace(/\s+/g, ' ').trim()}${whoIf(row, choice)}` }))
    return payloadOfAll(titled, { stack: choice.stack, urls })
  }
  const lines = rows.map((row) => lineOf(row, whoIf(row, choice)))
  return { plain: lines.map((line) => `- ${line.plain}`).join('\n'), html: `<ul>${lines.map((line) => `<li>${line.html}</li>`).join('')}</ul>` }
}

/** The groups as Markdown and html: a `###` heading over each, when it has one. */
function groupsPayload(groups: readonly Group[], choice: CopyChoice, urls: ReadonlyMap<string, string> | undefined): Payload {
  const plain: string[] = []
  let html = ''
  for (const group of groups) {
    const body = linesOf(group.rows, choice, urls, choice.bySpace)
    if (group.title !== null) {
      plain.push(`### ${group.title}`, '')
      html += `<h3>${escapeHtml(group.title)}</h3>`
    }
    plain.push(body.plain, '')
    html += body.html
  }
  return { plain: plain.join('\n').trim(), html }
}

/** "To review" over the ones never reviewed, "To review again" over the rest, when any were reviewed before. */
export const FIRST_REVIEW = 'To review'
export const AGAIN = 'To review again'

/**
 * The text of a copy: `rows` (already the ones to copy, in the list's order) as `choice` says. Pure and
 * immediate; `buildCopy` is the whole copy, which first narrows to the ready ones and finds the reviewers.
 */
export function formatCopy(rows: readonly Listed[], choice: CopyChoice, context: CopyContext = {}): Payload {
  const grouped = (part: readonly Listed[]) => groupsPayload(choice.bySpace ? groupBySpace(part, context.spaces ?? null) : part.length ? [{ title: null, rows: [...part] }] : [], choice, context.urls)
  const again = choice.reviewer ? rows.filter((row) => row.again) : []
  if (!again.length) return grouped(rows)
  const parts = [
    { title: FIRST_REVIEW, rows: rows.filter((row) => !row.again) },
    { title: AGAIN, rows: again },
  ].filter((part) => part.rows.length)
  const said = parts.map((part) => ({ title: part.title, ...grouped(part.rows) }))
  return {
    plain: said.map((part) => `## ${part.title}\n\n${part.plain}`).join('\n\n'),
    html: said.map((part) => `<h2>${part.title}</h2>${part.html}`).join(''),
  }
}

/** A change that is not in the copy, and why in a few words. */
export interface Left {
  ref: string
  why: string
}

/** What a copy came to: its text, the rows in it, and the changes "Only ready for review" left out. */
export interface Built {
  payload: Payload
  rows: CopyRow[]
  /** Blocked in the reading or by the live check. */
  blocked: Left[]
  /** Could not be told: not checked, or pushed to since the reading. */
  unsure: Left[]
}

/** What the copy may ask beyond the rows: who could review (`enrich.ts`), and git, for ready as it stands now. */
export interface CopyAsks extends CopyContext {
  enricher?: Enricher | null
  reader?: LiveReader | null
}

/** The ready ones of `rows` as they stand now: those ready (marked when reviewed before), and the rest with why. */
async function standing(rows: readonly Reference[], reader: LiveReader | null): Promise<{ blocked: Left[]; unsure: Left[]; ready: CopyRow[] }> {
  const blocked: Left[] = []
  const unsure: Left[] = []
  const candidates = rows.filter(row => {
    if (row.kind !== 'change' || row.state !== 'open') return false
    const said = readyForReview(row)
    if (!said.ready) (said.unknown ? unsure : blocked).push({ ref: forgeRef(row), why: said.why })
    return said.ready
  })
  const asks = candidates.slice(0, LIVE_MOST).flatMap((row) => liveAsk(row) ?? [])
  const live: ReadonlyMap<string, Live> = reader && asks.length ? await reader(asks).catch(() => new Map()) : new Map()
  const ready: CopyRow[] = []
  candidates.forEach((row, i) => {
    const missing = i >= LIVE_MOST ? `only ${LIVE_MOST} are checked at once` : row.forge ? 'not checked' : 'its target branch is not known'
    const said = readyForReview(row, live.get(row.ref) ?? { at: 'unknown', why: missing })
    if (said.ready) ready.push({ ...row, ...(said.again ? { again: said.again } : {}) })
    else (said.unknown ? unsure : blocked).push({ ref: forgeRef(row), why: said.why })
  })
  return { ready, blocked, unsure }
}

/**
 * The whole copy of `rows` (the ones the choice starts from, `rowsFor`): narrowed to the ready ones when it
 * says so, each change given its reviewer when it says so (one reviewed before names who did; the others are
 * asked of `enricher`, or worked out by the summary's rules with none), then `formatCopy`.
 */
export async function buildCopy(rows: readonly Reference[], choice: CopyChoice, asks: CopyAsks = {}): Promise<Built> {
  const checked = choice.ready ? await standing(rows, asks.reader ?? null) : null
  const kept: CopyRow[] = checked ? checked.ready : [...rows]
  let listed = kept
  if (choice.reviewer) {
    const first = kept.filter((row) => row.kind === 'change' && !row.again)
    const suggestions = asks.enricher ? await asks.enricher.suggest(first) : new Map(first.map((row) => [row.ref, suggestReviewer(row)]))
    listed = kept.map((row) => (suggestions.has(row.ref) ? { ...row, suggested: suggestions.get(row.ref) ?? null } : row))
  } else listed = kept.map((row) => ({ ...row, suggested: undefined, again: undefined }))
  return { payload: formatCopy(listed, choice, asks), rows: listed, blocked: checked?.blocked ?? [], unsure: checked?.unsure ?? [] }
}

/** Changes left out, as one line: `!12 (conflicts with main), !15 (not checked)`. */
export const leftSaid = (left: readonly Left[]): string => left.map((one) => `${one.ref} (${one.why})`).join(', ')

/** Changes left out, in a few words for the footer: `2 left out`. */
export const leftShort = (got: { blocked: readonly Left[]; unsure: readonly Left[] }): string =>
  [got.blocked.length && `${got.blocked.length} blocked`, got.unsure.length && `${got.unsure.length} not known`].filter(Boolean).join(", ")

/** What a copy took, as the bar and the footer say it: how many, the stacks that came along, and what was left out. */
export function copiedOf(built: Built, choice: CopyChoice): Copied {
  const left = [...built.blocked, ...built.unsure]
  return {
    count: built.rows.length,
    stacks: choice.stack ? stacksOf(built.rows).length : 0,
    plain: built.payload.plain,
    ...(left.length ? { left: { short: leftShort(built), full: `Left out: ${leftSaid(left)}` } } : {}),
  }
}

/** Why there is nothing to copy for this choice, or null when there is. */
export function nothingSaid(rows: number, choice: CopyChoice): string | null {
  if (rows > 0) return null
  return choice.ready ? 'Nothing here is ready for review: open, not a draft, not approved, nothing waiting on its author.' : 'There is nothing to copy.'
}

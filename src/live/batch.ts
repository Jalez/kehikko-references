import { LIMITS, inboxBatchResult, type InboxBatchResult, type InboxKey } from 'kehikot-module-protocol'

import type { EpicsReading } from './epics.ts'

/**
 * Move to a space, and Don't track, on many references at once (Jalez/kehikko#792; protocol 2.172.0
 * `inbox.adoptMany` and `inbox.untrackMany`). The host does each as ONE act with ONE Undo, and only on the
 * person's own press in this page: this module asks, the host decides.
 *
 * What an act names is what the person means: the selected rows the list shows when anything is selected,
 * otherwise every row the filtered list shows — the list this page holds, not the canvas selection, so a
 * filter of 200 changes can be moved in one press. A batch names at most `LIMITS.BATCH_REFS`.
 *
 * Spaces are the project's epics and their parts, from the same reading as "In epics" and the copy by space.
 */

/** One space an act can move references to: an epic, or one of its parts. */
export interface SpaceOption {
  /** A stable id for a menu: `epic` or `epic/part`. */
  id: string
  epic: string
  parts: string[]
  /** What a person reads: `Auth`, `Auth › Login`. */
  label: string
}

/** Every space of the reading, each epic followed by its parts, in the project's order. */
export function spaceOptions(reading: EpicsReading | null): SpaceOption[] {
  if (!reading) return []
  return reading.epics.flatMap((epic) => [
    { id: epic.slug, epic: epic.slug, parts: [], label: epic.title },
    ...epic.parts
      .filter((part) => part.id)
      .map((part) => ({ id: `${epic.slug}/${part.id}`, epic: epic.slug, parts: [part.id], label: `${epic.title} › ${part.heading || part.id}` })),
  ])
}

/** The refs an act names: the selected rows shown, or with none selected every row shown; each once, at most the batch bound. */
export function batchRefs(shown: readonly { ref: string }[], selected: readonly { ref: string }[]): string[] {
  const from = selected.length ? selected : shown
  return [...new Set(from.map((row) => row.ref))].slice(0, LIMITS.BATCH_REFS)
}

/** What a press acts on, in words: `12 selected`, `all 40 shown`, `the one shown`. */
export function batchNoun(shown: number, selected: number): string {
  if (selected) return `${selected} selected`
  return shown === 1 ? 'the one shown' : `all ${shown} shown`
}

/** An answer read leniently: what the host said, or a refusal in its own words. */
export function batchOf(answer: { ok: true; data: unknown } | { ok: false; why: string }): InboxBatchResult {
  if (!answer.ok) return { outcome: 'declined', changed: 0, act: null, said: '', left: [], why: answer.why }
  const got = inboxBatchResult.safeParse(answer.data)
  return got.success ? got.data : { outcome: 'declined', changed: 0, act: null, said: '', left: [], why: 'The host answered in a shape this page does not read.' }
}

/** What the page says after an act: what it did and what it left, or why nothing was done. Undo is drawn beside it. */
export interface BatchNote {
  said: string
  act: InboxKey | null
}

const count = (n: number) => (n === 1 ? '1 reference' : `${n} references`)

export function batchNote(result: InboxBatchResult): BatchNote {
  if (result.outcome === 'declined') return { said: `Nothing was done: ${result.why || 'the host would not do it.'}`, act: null }
  const did = result.changed ? `${result.said || `Done for ${count(result.changed)}`}.` : 'Nothing changed.'
  const left = result.left.length
    ? ` ${count(result.left.length)} left as ${result.left.length === 1 ? 'it was' : 'they were'}: ${result.left
        .slice(0, 3)
        .map((one) => `${one.ref} (${one.why.replace(/\.$/, '')})`)
        .join('; ')}${result.left.length > 3 ? '; …' : ''}.`
    : ''
  return { said: `${did}${left}`, act: result.act }
}

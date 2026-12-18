import { LIMITS } from 'kehikot-module-protocol'

/**
 * An agent's selection (Jalez/kehikko#1107): `select_references` on this module's MCP door names a set
 * of references, and every page of this module open on that project makes it the kehikko's
 * selection, replacing what was selected — the same `selection.set` a person's tick asks for, so
 * the person copies, moves, changes or clears it as usual. There is one selection and nothing new is
 * held: the pick travels from the door to the page over the module's own event stream
 * (`server/picks.ts`), and the page asks for it as it asks for a tick.
 */

/** The door the page follows, and the topic a project's picks are published on. */
export const PICKS_PATH = '/api/picks'
export const picksTopic = (project: string) => `picks:${project}`

/** What the door publishes: the refs to make the selection, in the order named. Empty clears it. */
export interface AgentPick {
  id: string
  refs: string[]
}

/** A pick off the stream, or null for anything that is not one. */
export function pickOf(value: unknown): AgentPick | null {
  if (!value || typeof value !== 'object') return null
  const { id, refs } = value as { id?: unknown; refs?: unknown }
  if (typeof id !== 'string' || !Array.isArray(refs) || refs.length > LIMITS.REFS) return null
  if (!refs.every((ref): ref is string => typeof ref === 'string' && ref.length > 0 && ref.length <= 128)) return null
  return { id, refs: [...new Set(refs)] }
}

/** One ref the door could not select, and why, in words. */
export interface Unselected {
  ref: string
  why: string
}

/**
 * Which named refs can be selected: the ones the project's reading holds. The rest each get a
 * reason; `pending` means the host is still reading it. A list longer than the selection holds is
 * refused whole rather than cut, as "Select all shown" is.
 */
export function sortPick(
  named: readonly string[],
  held: ReadonlySet<string>,
  missing: ReadonlyMap<string, string>,
): { refs: string[]; unselected: Unselected[] } | { refused: string } {
  const unique = [...new Set(named.map((ref) => ref.trim()).filter(Boolean))]
  if (unique.length > LIMITS.REFS) {
    return { refused: `At most ${LIMITS.REFS} references can be selected at once, and this names ${unique.length}. Nothing was selected; name fewer.` }
  }
  const refs: string[] = []
  const unselected: Unselected[] = []
  for (const ref of unique) {
    if (held.has(ref)) refs.push(ref)
    else unselected.push({ ref, why: whyMissing(missing.get(ref)) })
  }
  return { refs, unselected }
}

function whyMissing(reason: string | undefined): string {
  if (reason === 'pending') return 'Kehikot is still reading it; ask again in a minute'
  if (reason === 'not-found') return 'its tracker has no such issue or change'
  if (reason === 'no-tracker') return 'no tracker of this project holds it'
  if (reason) return 'Kehikot could not read it from its tracker'
  return 'it is not in this project’s issues and changes, as this list writes them'
}

import { LIMITS, readTrackerRef } from 'kehikot-module-protocol'

import type { Reference } from './reference.ts'

/**
 * What a row calls its reference: its title, and where the reading has none, a
 * title made of the reference itself. Pure. A row is never drawn with nothing
 * in its title's place, and nothing else — the last activity, the author —
 * ever stands in it.
 */

/**
 * What one row IS, in the words the tracker that filed it uses.
 *
 * `change` is the right word for the filter, which has to cover both trackers
 * with one button — the argument is in `reference.ts` and it still holds. It is
 * the wrong word here, because a row is one specific thing filed in one specific
 * tracker, and nobody has ever gone looking for "a change". They went looking
 * for a pull request. Which of the two it is comes from the bag it was read out
 * of, never from parsing the ref.
 */
export function whatItIs(row: Pick<Reference, 'kind' | 'origin'>): string {
  if (row.kind === 'issue') return 'issue'
  return row.origin === 'github' ? 'pull request' : 'merge request'
}

/** The title, or the words that stand in for one: which kind of nothing it is, named by the reference. */
export function titleSaid(row: Pick<Reference, 'ref' | 'title' | 'kind' | 'origin' | 'unreadable'>): string {
  if (row.title.trim()) return row.title
  if (row.unreadable) return `${row.ref}, nothing read about it`
  const what = whatItIs(row)
  return `${what.charAt(0).toUpperCase()}${what.slice(1)} ${row.ref}, title not read`
}

/**
 * The refs of a reading that came without a title and are spelled as a tracker
 * reference, so the host can be asked to read them: each once, at most as many
 * as one question may name. Read off the raw rows, before `collect`.
 */
export function untitled(rows: readonly unknown[], asked: ReadonlySet<string> = new Set()): string[] {
  const out = new Set<string>()
  for (const raw of rows) {
    if (typeof raw !== 'object' || raw === null) continue
    const { ref, title } = raw as { ref?: unknown; title?: unknown }
    if (typeof ref !== 'string' || (typeof title === 'string' && title.trim() !== '')) continue
    if (!asked.has(ref) && readTrackerRef(ref)) out.add(ref)
  }
  return [...out].slice(0, LIMITS.TRACKER_ASK)
}

import { LIMITS } from 'kehikot-module-protocol'

/**
 * "Select all shown" (Jalez/kehikko#792): one press selects every reference
 * the list draws, after every filter, so a filtered list can be copied, opened
 * or cleared at once.
 *
 * It adds to the selection rather than replacing it: what is already selected
 * stays, in the order it was picked, and what the list shows goes after it in
 * the list's order. A pick made in another container is not thrown away by a
 * press in this one. The selection is the host's and holds at most
 * `LIMITS.REFS`; a press that would go past that is not offered, with the
 * sentence saying why, rather than selecting some of what is shown.
 */

/** What "Select all shown" would ask for, or why it cannot; `null` when every shown row is already selected. */
export function allShown(
  selection: readonly string[],
  shown: readonly { ref: string }[],
): { refs: string[]; refused: string | null } | null {
  const had = new Set(selection)
  const more = [...new Set(shown.map((row) => row.ref))].filter((ref) => !had.has(ref))
  if (!more.length) return null
  const refs = [...selection, ...more]
  return {
    refs,
    refused:
      refs.length > LIMITS.REFS
        ? `At most ${LIMITS.REFS} references can be selected at once, and this would be ${refs.length}. Narrow the list first.`
        : null,
  }
}

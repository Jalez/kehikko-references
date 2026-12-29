import { destination, escapeHtml, markdownRef, type Copyable, type Payload } from './copy.ts'
import { spacesOfEpics, type EpicsReading, type SpaceReach } from './epics.ts'
import { handle, type Suggestion } from './review.ts'

/**
 * A copy by space (Jalez/kehikko#792; made in `copy-choice.ts`): the references as a
 * list to paste into a team chat, a heading per space and a line per reference
 * under it, the reference linked and then its title.
 *
 * - `text/plain` is Markdown: `### Space`, then `- [!4013](url) title`. A
 *   bullet per line, because consecutive lines in Markdown run together into one
 *   paragraph and a list keeps them apart in GitHub, GitLab and every chat that
 *   renders Markdown.
 * - `text/html` is the same list as `<h3>` and `<ul>`, for a rich paste.
 * - Where the clipboard takes only text, `copyPayload` writes the Markdown.
 *
 * The reference is written the way its forge writes it: `!4013` and `#187` on
 * GitLab as the row shows them, and `#41` on GitHub, where this list draws
 * `gh#41` only to tell the two trackers apart. The link says which repository.
 *
 * A space is one of the project's tree, at any depth, read with `askEpics`
 * (the same reading as the selection menu's "In epics"), and a reference is in
 * the deepest spaces that name it (`placesOf`): the space names it, or names an
 * issue a change closes or is part of. The heading is the space's whole path,
 * `a › b › c`. A reference in two child branches is under both; one in none is under
 * "Not in any space", last. Spaces come in the tree's order, references in the
 * list's.
 * With no reading (no host, or it would not list the epics) the list has no
 * headings.
 *
 * Titles and space names are text: nothing in them is turned into markup here,
 * and in the html they are escaped. The links are the only thing this formats.
 */

/** What a line needs: the copy's own fields, the tracker, and the ties a space is reached through. */
export interface Listed extends Copyable {
  itemKey?: string
  origin?: 'github' | 'gitlab'
  partOf?: readonly string[]
  closes?: readonly string[]
  /** Who could review it and which rule picked them (`review.ts`); absent or null says nobody. Jalez/kehikko#880. */
  suggested?: Suggestion | null
  /** In a list for review: who reviewed it before its newest commits (`review.ts`). */
  again?: string
}

/** One heading and its lines. `title` is null for a list with no headings. */
export interface Group<Row extends Listed = Listed> {
  title: string | null
  /** The space's path, top-level space first; absent for "Not in any space" and a list with no headings. */
  path?: string[]
  rows: Row[]
}

/** The heading over the references no space names. */
export const NO_SPACE = 'Not in any space'

/** The reference as its forge writes it: `#41` for GitHub's `gh#41` (and `gh:owner/repo#41`), the row's own spelling otherwise. */
export function forgeRef(row: Pick<Listed, 'ref' | 'origin'>): string {
  if (row.origin !== 'github') return row.ref
  const number = /#(\d+)$/.exec(row.ref)
  return number ? `#${number[1]}` : row.ref
}

/** The refs a row is reached through: its own, and the issues it is part of or closes. */
const reachOf = (row: Pick<Listed, 'ref' | 'partOf' | 'closes'>) => [row.ref, ...(row.partOf ?? []), ...(row.closes ?? [])]

/** The spaces of a reading, at every depth in tree order: the host's tree, or the epics and their parts. */
export const spacesIn = (reading: EpicsReading): SpaceReach[] => reading.spaces ?? spacesOfEpics(reading.epics)

/** A space's path in words, `a › b › c`. */
export const SPACE_SEP = ' › '
export const pathSaid = (space: Pick<SpaceReach, 'names'>): string => space.names.join(SPACE_SEP)

/**
 * A path in words that fits `room` characters: whole when it fits, else its middle given up for `…` (the top-level
 * space and the deepest one kept, `a › … › c`), else `… › c`. What is still too long is cut by the cell with an
 * ellipsis; the whole path is always the tooltip. Pure.
 */
export function shortPath(names: readonly string[], room: number): string {
  const whole = names.join(SPACE_SEP)
  if (whole.length <= room || names.length < 2) return whole
  const last = names[names.length - 1]!
  const ends = names.length > 2 ? `${names[0]}${SPACE_SEP}…${SPACE_SEP}${last}` : whole
  if (ends.length <= room) return ends
  return `…${SPACE_SEP}${last}`
}

/** About how many characters of a path fit in `px` pixels of the list's small type. */
export const roomIn = (px: number): number => Math.max(4, Math.floor(px / 7))

/**
 * THE RULE for which spaces a row is in, at any depth: every space that names it, or names an issue it closes or is
 * part of, less each one a space under it also names (a space includes everything under it, so the deepest says
 * it). In tree order. The Space column, the sort by space, "Group by space" and the copy by space all read this.
 */
export function placesOf(row: Pick<Listed, 'ref' | 'partOf' | 'closes'>, reading: EpicsReading | null): SpaceReach[] {
  if (!reading) return []
  const reach = reachOf(row)
  const named = spacesIn(reading).filter((space) => reach.some((one) => space.refs.includes(one)))
  const under = (deep: SpaceReach, top: SpaceReach) =>
    deep.ids.length > top.ids.length && top.ids.every((id, at) => deep.ids[at] === id)
  return named.filter((space) => !named.some((other) => under(other, space)))
}

/** The spaces a row is in, as paths in words (`placesOf`). The Space column draws these. None with no reading. */
export function spacesOf(row: Pick<Listed, 'ref' | 'partOf' | 'closes'>, reading: EpicsReading | null): string[] {
  return [...new Set(placesOf(row, reading).map(pathSaid))]
}

/** Group after filtering and sorting. Combine spellings before assigning buckets so an
 * unplaced alias never adds a second copy to "Not in any space". */
export function groupBySpace<Row extends Listed>(rows: readonly Row[], reading: EpicsReading | null): Group<Row>[] {
  if (!reading) return rows.length ? [{ title: null, rows: [...rows] }] : []
  const current = reading.currentPath ?? (reading.open ? [reading.open] : [])
  const order = spacesIn(reading)
  const items = new Map<string, { row: Row; places: Set<SpaceReach> }>()
  const tree = { ...reading, spaces: order }
  for (const row of rows) {
    const key = row.itemKey ?? row.ref
    const item = items.get(key) ?? { row, places: new Set<SpaceReach>() }
    for (const place of placesOf(row, tree)) item.places.add(place)
    items.set(key, item)
  }

  const buckets = new Map<string, Row[]>()
  const rest: Row[] = []
  for (const { row, places } of items.values()) {
    if (!places.size) rest.push(row)
    const keys = new Set<string>()
    for (const { ids } of places) {
      // Keep direct items here. Other branches visible via Everything use their top level.
      const depth = current.every((id, i) => ids[i] === id) ? current.length + 1 : 1
      keys.add(ids.slice(0, depth).join('/'))
    }
    const locations = order.filter((space) => places.has(space))
    const listed = locations.length && 'itemKey' in row
      ? { ...row, spaces: [...new Set(locations.map(pathSaid))], spacePath: locations[0]!.names }
      : row
    for (const key of keys) {
      const bucket = buckets.get(key) ?? []
      bucket.push(listed)
      buckets.set(key, bucket)
    }
  }
  const groups: Group<Row>[] = []
  for (const space of order) {
    const inIt = buckets.get(space.ids.join('/'))
    if (inIt) groups.push({ title: pathSaid(space), path: space.names, rows: inIt })
  }
  if (rest.length) groups.push({ title: NO_SPACE, rows: rest })
  return groups
}

/** Who a line names: the suggested reviewer, or who reviewed it before (`brief`: the name alone, never the rule that picked them). */
export function whoOf(row: Listed, brief: boolean): string {
  if (brief && row.again) return ` (reviewed before by ${handle({ login: row.again })})`
  if (!row.suggested) return ''
  return ` (suggested: ${handle(row.suggested)}${brief ? '' : ` — ${row.suggested.said}`})`
}

/** One line in both formats: the forge's ref, linked when the row has an address, the title, and `who`. */
export function lineOf(row: Listed, who: string): Payload {
  const ref = forgeRef(row)
  const title = row.title.replace(/\s+/g, ' ').trim()
  const plain = row.url ? `[${markdownRef(ref)}](${destination(row.url)})` : ref
  const html = row.url ? `<a href="${escapeHtml(row.url)}">${escapeHtml(ref)}</a>` : escapeHtml(ref)
  const text = `${title}${who}`.trim()
  return { plain: text ? `${plain} ${text}` : plain, html: text ? `${html} ${escapeHtml(text)}` : html }
}

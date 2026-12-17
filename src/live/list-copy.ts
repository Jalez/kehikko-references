import { destination, escapeHtml, markdownRef, type Copyable, type Payload } from './copy.ts'
import type { EpicsReading } from './epics.ts'
import { handle, type Suggestion } from './review.ts'

/**
 * "Copy as a list, by space" (Jalez/kehikko#792): the selected references as a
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
 * A space is an epic of the project, read with `askEpics` (the same reading as
 * the selection menu's "In epics"), and a reference is in it by the same rule:
 * the epic names it, or names an issue a change closes or is part of. A
 * reference in two spaces is under both; one in none is under "Not in any
 * space", last. Spaces come in the project's order, references in the list's.
 * With no reading (no host, or it would not list the epics) the list has no
 * headings.
 *
 * Titles and space names are text: nothing in them is turned into markup here,
 * and in the html they are escaped. The links are the only thing this formats.
 */

/** What a line needs: the copy's own fields, the tracker, and the ties a space is reached through. */
export interface Listed extends Copyable {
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

/**
 * The spaces a row is in, by the same rule as the headings: the epic's title, and `› part` for each
 * part that names it. The Space column draws these. None with no reading.
 */
export function spacesOf(row: Pick<Listed, 'ref' | 'partOf' | 'closes'>, reading: EpicsReading | null): string[] {
  if (!reading) return []
  const reach = reachOf(row)
  const out: string[] = []
  for (const epic of reading.epics) {
    if (!reach.some((one) => epic.refs.includes(one))) continue
    const title = epic.title.replace(/\s+/g, ' ').trim() || epic.slug
    const parts = epic.parts.filter((part) => part.heading && reach.some((one) => part.refs.includes(one)))
    if (parts.length) for (const part of parts) out.push(`${title} › ${part.heading.replace(/\s+/g, ' ').trim()}`)
    else out.push(title)
  }
  return [...new Set(out)]
}

/** The rows under a heading per space, in the project's order, then the ones in none. */
export function groupBySpace<Row extends Listed>(rows: readonly Row[], reading: EpicsReading | null): Group<Row>[] {
  if (!reading) return rows.length ? [{ title: null, rows: [...rows] }] : []
  const placed = new Set<string>()
  const groups: Group<Row>[] = []
  for (const epic of reading.epics) {
    const named = new Set(epic.refs)
    const inIt = rows.filter((row) => reachOf(row).some((one) => named.has(one)))
    if (!inIt.length) continue
    for (const row of inIt) placed.add(row.ref)
    groups.push({ title: epic.title.replace(/\s+/g, ' ').trim() || epic.slug, rows: inIt })
  }
  const rest = rows.filter((row) => !placed.has(row.ref))
  if (rest.length) groups.push({ title: NO_SPACE, rows: rest })
  return groups
}

/** Who a line names: the suggested reviewer with the rule that picked them, or in a list for review (`brief`) the name alone. */
function whoOf(row: Listed, brief: boolean): string {
  if (brief && row.again) return ` (reviewed before by ${handle({ login: row.again })})`
  if (!row.suggested) return ''
  return ` (suggested: ${handle(row.suggested)}${brief ? '' : ` — ${row.suggested.said}`})`
}

/** One line in both formats: the forge's ref, linked when the row has an address, and the title. */
function lineOf(row: Listed, brief: boolean): Payload {
  const ref = forgeRef(row)
  const title = row.title.replace(/\s+/g, ' ').trim()
  const plain = row.url ? `[${markdownRef(ref)}](${destination(row.url)})` : ref
  const html = row.url ? `<a href="${escapeHtml(row.url)}">${escapeHtml(ref)}</a>` : escapeHtml(ref)
  const text = `${title}${whoOf(row, brief)}`.trim()
  return { plain: text ? `${plain} ${text}` : plain, html: text ? `${html} ${escapeHtml(text)}` : html }
}

/** The groups as Markdown and as html. `brief`: no line says why its reviewer was picked. */
export function listPayload(groups: readonly Group[], brief = false): Payload {
  const plain: string[] = []
  let html = ''
  for (const group of groups) {
    const lines = group.rows.map((row) => lineOf(row, brief))
    if (group.title !== null) {
      plain.push(`### ${group.title}`, '')
      html += `<h3>${escapeHtml(group.title)}</h3>`
    }
    plain.push(...lines.map((line) => `- ${line.plain}`), '')
    html += `<ul>${lines.map((line) => `<li>${line.html}</li>`).join('')}</ul>`
  }
  return { plain: plain.join('\n').trim(), html }
}

/** What a list for review is split into, when it has any that were reviewed before. */
export const FIRST_REVIEW = 'To review'
export const AGAIN = 'To review again'

/** A list for review: grouped by space, the ones a person reviewed before under a heading of their own, last. */
export function reviewPayload(rows: readonly Listed[], reading: EpicsReading | null): Payload {
  const first = rows.filter((row) => !row.again)
  const again = rows.filter((row) => row.again)
  if (!again.length) return listPayload(groupBySpace(first, reading), true)
  const parts = [
    { title: FIRST_REVIEW, rows: first },
    { title: AGAIN, rows: again },
  ].filter((part) => part.rows.length)
  const said = parts.map((part) => ({ title: part.title, ...listPayload(groupBySpace(part.rows, reading), true) }))
  return {
    plain: said.map((part) => `## ${part.title}\n\n${part.plain}`).join('\n\n'),
    html: said.map((part) => `<h2>${part.title}</h2>${part.html}`).join(''),
  }
}

/** The whole copy: `rows` grouped by `reading`'s spaces, in both formats. */
export function listBySpace(rows: readonly Listed[], reading: EpicsReading | null): Payload {
  return listPayload(groupBySpace(rows, reading))
}

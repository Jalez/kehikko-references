import { destination, escapeHtml, markdownRef, type Copyable, type Payload } from './copy.ts'
import type { EpicReach, EpicsReading } from './epics.ts'
import { suggestedSaid, type Suggestion } from './reviewer.ts'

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
 *
 * ## The suggested reviewer, and a heading (Jalez/kehikko#880)
 *
 * A line ends `(suggested: @mona)` when the row has a suggested reviewer
 * (`reviewer.ts`), so the list is the one a person posts to ask for reviews.
 * Above the spaces the copy may carry one heading line of the person's own
 * words (`heading`): a plain line, said as typed, kept on one line. Without
 * one the list starts at its first space.
 */

/** What a line needs: the copy's own fields, the tracker, and the ties a space is reached through. */
export interface Listed extends Copyable {
  origin?: 'github' | 'gitlab'
  partOf?: readonly string[]
  closes?: readonly string[]
  /** Who to ask to review it, said at the end of its line. */
  suggested?: Pick<Suggestion, 'who' | 'login'> | null
}

/** Whether an epic names the row, by the rule above: the row itself, or an issue it closes or is part of. */
function names(epic: EpicReach, row: Pick<Listed, 'ref' | 'partOf' | 'closes'>): string[] {
  const named = new Set(epic.refs)
  return [row.ref, ...(row.partOf ?? []), ...(row.closes ?? [])].filter((one) => named.has(one))
}

/** The title a space is listed under: its title on one line, or its slug. */
export const spaceTitle = (epic: Pick<EpicReach, 'title' | 'slug'>) => epic.title.replace(/\s+/g, ' ').trim() || epic.slug

/**
 * The spaces one row is in, in the project's order, each with the headings of its parts that name it: what the
 * Space column says. `[]` for a row in none.
 */
export function spacesOf(row: Pick<Listed, 'ref' | 'partOf' | 'closes'>, reading: EpicsReading): { title: string; parts: string[] }[] {
  return reading.epics.flatMap((epic) => {
    const hit = names(epic, row)
    if (!hit.length) return []
    const parts = epic.parts.filter((part) => part.heading && hit.some((one) => part.refs.includes(one))).map((part) => part.heading.replace(/\s+/g, ' ').trim())
    return [{ title: spaceTitle(epic), parts: [...new Set(parts)] }]
  })
}

/** The person's heading as one plain line, or '' for none. */
export function headingLine(heading: string | null | undefined): string {
  return (heading ?? '').replace(/\s+/g, ' ').trim()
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

/** The rows under a heading per space, in the project's order, then the ones in none. */
export function groupBySpace<Row extends Listed>(rows: readonly Row[], reading: EpicsReading | null): Group<Row>[] {
  if (!reading) return rows.length ? [{ title: null, rows: [...rows] }] : []
  const placed = new Set<string>()
  const groups: Group<Row>[] = []
  for (const epic of reading.epics) {
    const inIt = rows.filter((row) => names(epic, row).length > 0)
    if (!inIt.length) continue
    for (const row of inIt) placed.add(row.ref)
    groups.push({ title: spaceTitle(epic), rows: inIt })
  }
  const rest = rows.filter((row) => !placed.has(row.ref))
  if (rest.length) groups.push({ title: NO_SPACE, rows: rest })
  return groups
}

/** One line in both formats: the forge's ref, linked when the row has an address, and the title. */
function lineOf(row: Listed): Payload {
  const ref = forgeRef(row)
  const title = row.title.replace(/\s+/g, ' ').trim()
  const plain = row.url ? `[${markdownRef(ref)}](${destination(row.url)})` : ref
  const html = row.url ? `<a href="${escapeHtml(row.url)}">${escapeHtml(ref)}</a>` : escapeHtml(ref)
  const who = row.suggested ? ` (suggested: ${suggestedSaid(row.suggested)})` : ''
  return {
    plain: `${title ? `${plain} ${title}` : plain}${who}`,
    html: `${title ? `${html} ${escapeHtml(title)}` : html}${escapeHtml(who)}`,
  }
}

/** The groups as Markdown and as html, under the person's heading when there is one. */
export function listPayload(groups: readonly Group[], heading?: string | null): Payload {
  const plain: string[] = []
  let html = ''
  const top = headingLine(heading)
  if (top) {
    plain.push(top, '')
    html += `<p>${escapeHtml(top)}</p>`
  }
  for (const group of groups) {
    const lines = group.rows.map(lineOf)
    if (group.title !== null) {
      plain.push(`### ${group.title}`, '')
      html += `<h3>${escapeHtml(group.title)}</h3>`
    }
    plain.push(...lines.map((line) => `- ${line.plain}`), '')
    html += `<ul>${lines.map((line) => `<li>${line.html}</li>`).join('')}</ul>`
  }
  return { plain: plain.join('\n').trim(), html }
}

/** The whole copy: `rows` grouped by `reading`'s spaces, in both formats, under `heading` when given. */
export function listBySpace(rows: readonly Listed[], reading: EpicsReading | null, heading?: string | null): Payload {
  return listPayload(groupBySpace(rows, reading), heading)
}

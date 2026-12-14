import type { Reference } from './reference.ts'
import { needsMore, suggestReviewer, type Extra, type Suggestion } from './review.ts'

/**
 * The suggested reviewer past what the summary says (Jalez/kehikko#880): the third and fourth rules
 * of `suggestReviewer`, and the second's comments, need what only a detail reading carries — the
 * files a change touches, its comments — and the project's own CODEOWNERS and `git log`.
 *
 * ## What it costs, and why it is shaped like this
 *
 * Rules 1 and 2 by the summary (an assigned reviewer; the last activity a comment or review) cost
 * nothing: the reading the list is drawn from has them. Only a change neither names anybody for is
 * enriched, and only when somebody asks — a row selected, a "Copy ready for review", the
 * `list_for_review` tool — never on a refresh, never for every row on screen.
 *
 * - **Tracker**: ONE `tracker.get({ refs, detail: 'detail' })` per ask, of at most
 *   {@link DETAIL_MOST} refs. The host reads a detail it does not hold with one call per ref and
 *   keeps it, reading it again only when the row has moved (protocol `docs/tracker.md`).
 * - **Locally**: one CODEOWNERS read and one `git log` per change, in the project's folder. No
 *   tracker, no credential.
 * - **Kept**: what was worked out is kept per ref and head (`lastPushAt`, else `at`), so asking
 *   again over the same heads asks nothing at all. A ref the host has not read yet (`pending`) is
 *   not kept, and the next ask tries it again.
 */

/** The most refs one ask reads in detail: the request budget of one press or one tool call. */
export const DETAIL_MOST = 16

/** What a detail question answered, as much of it as this reads. */
export interface DetailAnswer {
  rows: readonly { ref?: unknown; detail?: unknown }[]
  missing?: readonly { ref?: unknown; reason?: unknown }[]
}

export interface Readers {
  /** `tracker.get({ refs, detail: 'detail' })`, from the page's bridge or the server's `askHost`. */
  detail(refs: readonly string[]): Promise<DetailAnswer | null>
  /** The owners and committers of some files, read in the project's folder (`server/owners.ts`). */
  owners(files: readonly string[], author: string | null): Promise<Pick<Extra, 'owners' | 'committers'> | null>
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** The files and comments out of one row's `detail`, read leniently. */
function factsOf(detail: unknown): { files: string[]; comments: { login?: string; bot?: boolean }[] } {
  if (!isObject(detail)) return { files: [], comments: [] }
  const files = (Array.isArray(detail.files) ? detail.files : []).flatMap((f) => (isObject(f) && typeof f.path === 'string' && f.path ? [f.path] : []))
  const comments = (Array.isArray(detail.comments) ? detail.comments : []).flatMap((c) =>
    isObject(c) ? [{ ...(typeof c.login === 'string' ? { login: c.login } : {}), ...(c.bot === true ? { bot: true } : {}) }] : [],
  )
  return { files, comments }
}

const headOf = (row: Pick<Reference, 'ref' | 'lastPushAt' | 'at'>) => `${row.ref}@${row.lastPushAt ?? row.at}`

/** One per page and one per server: what was worked out, kept by ref and head. */
export class Enricher {
  private readonly kept = new Map<string, Suggestion | null>()
  /** What this enricher has spent since it was made: detail refs asked, and local reads. */
  readonly spent = { detail: 0, owners: 0 }

  constructor(private readonly read: Readers) {}

  /** What is already known for a row: from the summary, or kept from an earlier ask. `undefined`: not worked out yet. */
  known(row: Reference): Suggestion | null | undefined {
    if (row.kind !== 'change') return null
    const free = suggestReviewer(row)
    if (free) return free
    return this.kept.get(headOf(row))
  }

  /**
   * Suggestions for some rows: the summary's where it names somebody, what was kept, and for the
   * rest at most {@link DETAIL_MOST} asked about now. Changes only; an issue has no entry.
   */
  async suggest(rows: readonly Reference[]): Promise<Map<string, Suggestion | null>> {
    const out = new Map<string, Suggestion | null>()
    const ask: Reference[] = []
    for (const row of rows) {
      if (row.kind !== 'change') continue
      const known = this.known(row)
      if (known !== undefined) out.set(row.ref, known)
      else if (needsMore(row) && ask.length < DETAIL_MOST) ask.push(row)
      else out.set(row.ref, null)
    }
    if (!ask.length) return out
    this.spent.detail += ask.length
    const answer = await this.read.detail(ask.map((row) => row.ref)).catch(() => null)
    const details = new Map<string, unknown>()
    for (const one of answer?.rows ?? []) if (typeof one.ref === 'string') details.set(one.ref, one.detail)
    await Promise.all(
      ask.map(async (row) => {
        if (!details.has(row.ref)) {
          /* Not read yet, or refused: said as nobody now, and asked again next time. */
          out.set(row.ref, null)
          return
        }
        const { files, comments } = factsOf(details.get(row.ref))
        let suggestion = suggestReviewer(row, { comments })
        if (!suggestion && files.length) {
          this.spent.owners += 1
          const local = await this.read.owners(files, row.author ?? null).catch(() => null)
          suggestion = suggestReviewer(row, { comments, ...(local ?? {}) })
        }
        this.kept.set(headOf(row), suggestion)
        out.set(row.ref, suggestion)
      }),
    )
    return out
  }
}

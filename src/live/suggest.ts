import { fromDetail, fromHints, fromSummary, needsMore, type DetailFacts, type Hints, type Suggestion } from './reviewer.ts'
import type { Reference } from './reference.ts'

/**
 * Working out suggested reviewers lazily, with what it costs kept bounded and
 * counted (Jalez/kehikko#880). The page and the module's MCP door use the same
 * one, with their own ways to ask: the page through the frame and its own
 * server, the door through `askHost` and the checkout.
 *
 * - A row the summary answers (`fromSummary`) costs nothing and is never asked
 *   about. Only open changes it leaves unanswered are (`needsMore`).
 * - Those are asked for their `detail` in batches of {@link SUGGEST_LIMITS.batch}
 *   refs, one `tracker.get` per batch, at most {@link SUGGEST_LIMITS.perPass}
 *   refs per pass, one pass at a time. A ref the host has not read yet comes
 *   back pending; it is asked again on a later pass (the page passes again when
 *   a new reading lands), at most {@link SUGGEST_LIMITS.retries} times.
 * - What the detail leaves unanswered goes to `hints` (CODEOWNERS and the
 *   commit history in the project's checkout): one ask per batch, no tracker
 *   call.
 * - Every answer is kept by ref and by when the row last moved, so a pass over
 *   the same rows asks nothing, and a change that moves is worked out again.
 *
 * `stats` counts what was asked: `detailAsks` (tracker calls), `refsAsked`,
 * `hintAsks`. Never throws.
 */

export const SUGGEST_LIMITS = {
  /** Refs per `tracker.get` with `detail`: each costs the host a call per ref at the tracker. */
  batch: 20,
  /** Refs one pass asks about at most; the rest wait for a later pass. */
  perPass: 40,
  /** How many passes a ref the host keeps answering pending is asked again on. */
  retries: 3,
  /** Files of one change handed to `hints` at most. */
  files: 100,
} as const

/** One change, for the server's hints: its repository, files and author. */
export interface HintItem {
  ref: string
  repo?: string
  host?: string
  files: string[]
  authorLogin?: string
  author?: string
}

export interface SuggestSources {
  /** `tracker.get` with `detail` for these refs: the rows as answered and the refs the host said are pending. Null: not asked. */
  detail: (refs: string[]) => Promise<{ rows: unknown[]; pending: string[] } | null>
  /** CODEOWNERS and committers for these changes, by ref. Null or absent: none. */
  hints?: (items: HintItem[]) => Promise<Record<string, Hints> | null>
}

export interface SuggestStats {
  detailAsks: number
  refsAsked: number
  hintAsks: number
}

type Row = Pick<Reference, 'ref' | 'kind' | 'state' | 'draft' | 'authorLogin' | 'author' | 'reviewers' | 'lastActivity' | 'activeAt' | 'at' | 'repo' | 'host'>

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (v: unknown) => (typeof v === 'string' && v ? v : undefined)

/** What the rungs read out of a row's `detail`, leniently: a field that does not parse is not there. */
export function detailFacts(row: unknown): DetailFacts | null {
  if (!isObject(row) || !isObject(row.detail)) return null
  const detail = row.detail
  const files = Array.isArray(detail.files) ? detail.files.flatMap((one) => (isObject(one) && text(one.path) ? [one.path as string] : [])) : []
  const comments = Array.isArray(detail.comments)
    ? detail.comments.flatMap((one) =>
        isObject(one) ? [{ ...(text(one.login) ? { login: one.login as string } : {}), ...(text(one.name) ? { name: one.name as string } : {}), ...(one.bot === true ? { bot: true } : {}) }] : [],
      )
    : []
  const approvedBy = Array.isArray(detail.approvedBy) ? detail.approvedBy.filter((one): one is string => typeof one === 'string' && one !== '') : []
  return { files, comments, approvedBy }
}

export class Suggester {
  readonly stats: SuggestStats = { detailAsks: 0, refsAsked: 0, hintAsks: 0 }
  private readonly known = new Map<string, Suggestion | null>()
  private readonly tries = new Map<string, number>()
  private running: Promise<void> | null = null
  private again: readonly Row[] | null = null

  constructor(
    private readonly sources: SuggestSources,
    private readonly changed?: () => void,
  ) {}

  private key(row: Row): string {
    return `${row.ref}@${row.activeAt ?? row.at}`
  }

  /** The suggestion for a row as it stands: `undefined` while it is still being worked out, `null` for nobody. */
  get(row: Row): Suggestion | null | undefined {
    if (row.kind !== 'change') return undefined
    const summary = fromSummary(row)
    if (summary) return summary
    if (!needsMore(row)) return null
    return this.known.get(this.key(row))
  }

  /** The rows this would ask about next. */
  private wanted(rows: readonly Row[]): Row[] {
    return rows
      .filter((row) => needsMore(row) && !this.known.has(this.key(row)) && (this.tries.get(this.key(row)) ?? 0) < SUGGEST_LIMITS.retries)
      .slice(0, SUGGEST_LIMITS.perPass)
  }

  /**
   * Ask about the rows that need it, a pass at a time. A call while a pass runs is kept and run after it, with
   * the latest rows. Resolves when every pass started so far has ended.
   */
  fill(rows: readonly Row[]): Promise<void> {
    if (this.running) {
      this.again = rows
      return this.running
    }
    this.running = (async () => {
      let next: readonly Row[] | null = rows
      while (next) {
        this.again = null
        await this.pass(next)
        next = this.again
      }
    })().finally(() => {
      this.running = null
    })
    return this.running
  }

  /** Whether some row asked about is still pending at the host, and a later pass would ask again. */
  waiting(rows: readonly Row[]): boolean {
    return this.wanted(rows).some((row) => this.tries.has(this.key(row)))
  }

  private async pass(rows: readonly Row[]): Promise<void> {
    const want = this.wanted(rows)
    for (let at = 0; at < want.length; at += SUGGEST_LIMITS.batch) {
      const batch = want.slice(at, at + SUGGEST_LIMITS.batch)
      for (const row of batch) this.tries.set(this.key(row), (this.tries.get(this.key(row)) ?? 0) + 1)
      this.stats.detailAsks += 1
      this.stats.refsAsked += batch.length
      let answer: Awaited<ReturnType<SuggestSources['detail']>> = null
      try {
        answer = await this.sources.detail(batch.map((row) => row.ref))
      } catch {
        answer = null
      }
      if (!answer) {
        /* Nothing to ask: nobody suggested, rather than asking again on every pass. */
        for (const row of batch) this.known.set(this.key(row), null)
        this.changed?.()
        continue
      }
      const byRef = new Map<string, DetailFacts | null>()
      for (const one of answer.rows) if (isObject(one) && typeof one.ref === 'string') byRef.set(one.ref, detailFacts(one))
      const pending = new Set(answer.pending)
      const rest: { row: Row; detail: DetailFacts | null }[] = []
      for (const row of batch) {
        if (pending.has(row.ref) && !byRef.get(row.ref)) continue
        const detail = byRef.get(row.ref) ?? null
        const found = fromDetail(row, detail)
        if (found) this.known.set(this.key(row), found)
        else rest.push({ row, detail })
      }
      const items = rest.flatMap(({ row, detail }): HintItem[] =>
        detail?.files?.length
          ? [
              {
                ref: row.ref,
                files: detail.files.slice(0, SUGGEST_LIMITS.files),
                ...(row.repo ? { repo: row.repo } : {}),
                ...(row.host ? { host: row.host } : {}),
                ...(row.authorLogin ? { authorLogin: row.authorLogin } : {}),
                ...(row.author ? { author: row.author } : {}),
              },
            ]
          : [],
      )
      let hints: Record<string, Hints> | null = null
      if (items.length && this.sources.hints) {
        this.stats.hintAsks += 1
        try {
          hints = await this.sources.hints(items)
        } catch {
          hints = null
        }
      }
      for (const { row } of rest) this.known.set(this.key(row), fromHints(row, hints?.[row.ref]) ?? null)
      this.changed?.()
    }
  }
}

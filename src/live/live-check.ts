import type { Forge, Reference } from './reference.ts'

/**
 * Where an open change stands right now (#89): whether it still merges into its target, and what its
 * newest commit is. The shared reading says neither, and is as old as its last read. The answer is
 * worked out by `server/live.ts` with git; this is what is asked and answered, for the page, the
 * door and the tests.
 */

/** One change to check. */
export interface LiveAsk extends Forge {
  ref: string
  origin: Reference['origin']
}

/** `merges`: no conflict with the target's head now. `unknown`: could not be told, and why in a few words. */
export type Live =
  | {
      at: 'merges' | 'conflicts'
      /** When the source's newest commit was made. */
      headSha?: string
      baseSha?: string
      headAt: string
      /** When its newest commit that is not a merge was made: a merge of the target changes nothing to review. Absent: it has none. */
      changedAt?: string
    }
  | { at: 'unknown'; why: string }

/** The answers, by ref. A ref without one is unknown. */
export type LiveReader = (asks: readonly LiveAsk[]) => Promise<ReadonlyMap<string, Live>>

/** The most changes one press or one tool call checks. */
export const LIVE_MOST = 64

/** What to ask for a row; null for one the reading did not say the place of. */
export function liveAsk(row: Pick<Reference, 'ref' | 'origin' | 'forge'>): LiveAsk | null {
  return row.forge ? { ref: row.ref, origin: row.origin, ...row.forge } : null
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (v: unknown): v is string => typeof v === 'string' && v !== '' && v.length <= 1024

/** The asks in a request's body: what does not read as one is left out, and so is everything past the most. */
export function asksIn(raw: unknown): LiveAsk[] {
  if (!Array.isArray(raw)) return []
  return raw
    .flatMap((one): LiveAsk[] =>
      isObject(one) && text(one.ref) && text(one.host) && text(one.repo) && text(one.base) && Number.isSafeInteger(one.number) && (one.number as number) > 0 && (one.origin === 'github' || one.origin === 'gitlab')
        ? [{ ref: one.ref, origin: one.origin, host: one.host, repo: one.repo, number: one.number as number, base: one.base }]
        : [],
    )
    .slice(0, LIVE_MOST)
}

/** The answers in a response's body. */
export function livesIn(raw: unknown): Map<string, Live> {
  const out = new Map<string, Live>()
  if (!isObject(raw)) return out
  for (const [ref, one] of Object.entries(raw)) {
    if (!isObject(one)) continue
    if (one.at === 'unknown') out.set(ref, { at: 'unknown', why: text(one.why) ? one.why : 'not checked' })
    else if ((one.at === 'merges' || one.at === 'conflicts') && text(one.headAt)) {
      out.set(ref, { at: one.at, headAt: one.headAt, ...(text(one.headSha) && text(one.baseSha) ? { headSha: one.headSha, baseSha: one.baseSha } : {}), ...(text(one.changedAt) ? { changedAt: one.changedAt } : {}) })
    }
  }
  return out
}

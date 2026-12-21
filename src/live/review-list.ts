import { buildCopy, DEFAULT_CHOICE, type CopyAsks, type Left } from './copy-choice.ts'
import type { Reference } from './reference.ts'
import { actedAt, isPerson } from './review.ts'

export interface ReviewList {
  rows: Reference[]
  reasons: Map<string, string>
  blocked: Left[]
  unsure: Left[]
  choices?: { id: string; label: string }[]
  message?: string
}

export function labelled(rows: readonly Reference[], label?: string) {
  const match = label?.trim().toLowerCase()
  return rows.filter(row => !match || row.labels.some(one => one.toLowerCase() === match))
}

/** Resolve within the reading before narrowing by label. The same login at two hosts is two people. */
export function forPerson(rows: readonly Reference[], query: string, label?: string): ReviewList {
  const result: ReviewList = { rows: [], reasons: new Map(), blocked: [], unsure: [] }
  const open = rows.filter(row => row.kind === 'change' && row.state === 'open')
  const idOf = (row: Reference, login: string) => ((row.trackerHost ?? row.origin) + '/@' + login.replace(/^@/, '')).toLowerCase()
  const people = new Map<string, { id: string; label: string }>()
  const wanted = query.trim().toLowerCase()
  for (const row of open) {
    for (const person of row.reviewers ?? []) {
      if (!isPerson(person.login, row)) continue
      const id = idOf(row, person.login)
      const handle = '@' + person.login.replace(/^@/, '').toLowerCase()
      const matches = wanted.includes('/@') ? wanted === id
        : wanted.startsWith('@') ? wanted === handle
        : wanted && [handle, person.name].some(value => value?.toLowerCase().includes(wanted))
      if (matches && (!people.has(id) || person.name)) {
        people.set(id, { id, label: [person.name, id].filter(Boolean).join(' · ') })
      }
    }
  }
  const choices = [...people.values()]
  if (choices.length !== 1) return { ...result, choices, message: choices.length ? 'Which reviewer?' : 'No matching reviewer in the open changes read.' }
  const chosen = choices[0]!
  result.message = chosen.label
  for (const row of labelled(open, label)) {
    const reviewer = row.reviewers?.find(r => idOf(row, r.login) === chosen.id)
    const unknown = (why: string) => result.unsure.push({ ref: row.ref, why })
    if (!row.reviewers) unknown('reviewers not read')
    if (!reviewer || !isPerson(reviewer.login, row)) continue
    const at = actedAt(reviewer, row)
    if (!reviewer.historyComplete || (at === null && reviewer.state !== 'requested')) {
      unknown('review history incomplete')
      continue
    }
    const why: string[] = []
    if (at === null) why.push('not reviewed yet')
    else {
      const push = Date.parse(row.lastPushAt ?? '')
      if (push > at) why.push('new commits')
      if (Date.parse(reviewer.lastReplyAt ?? '') > at) why.push('reply from someone else')
      if (!why.length && !Number.isFinite(push)) unknown('last push unknown')
    }
    if (why.length) {
      result.rows.push(row)
      result.reasons.set(row.ref, why.join(' and '))
    }
  }
  return result
}

export async function reviewList(rows: readonly Reference[], reviewer: string | undefined, label: string, asks: CopyAsks): Promise<ReviewList> {
  if (reviewer !== undefined) return forPerson(rows, reviewer, label)
  const built = await buildCopy(labelled(rows, label), { ...DEFAULT_CHOICE, ready: true }, asks)
  return { ...built, reasons: new Map() }
}

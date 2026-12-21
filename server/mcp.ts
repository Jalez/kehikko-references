import { askHost, resolveDoorProject, type Reply } from 'kehikot-module-protocol/serve'

import { ID, VERSION } from '../manifest.ts'
import { collect } from '../src/live/collect.ts'
import { DETAIL_MOST, Enricher, type DetailAnswer } from '../src/live/enrich.ts'
import { askEpics, namedBy, type EpicsReading } from '../src/live/epics.ts'
import { forPerson, labelled } from '../src/live/review-list.ts'
import { FILTER_SAID, REVIEW_FILTERS, forReview, leftSaid, myChanges, type Pick, type ReviewFilter } from '../src/live/for-review.ts'
import { LIVE_MOST, type Live, type LiveAsk } from '../src/live/live-check.ts'
import { LIMITS } from 'kehikot-module-protocol'
import { sortPick, type AgentPick } from '../src/live/agent-pick.ts'
import { checkLive } from './live.ts'
import { publishPick } from './picks.ts'
import { readOwners } from './owners.ts'

/**
 * This module's MCP door (Jalez/kehikko#880): one tool, `list_for_review`, the same list the page's
 * "Copy ready for review" copies — grouped by space, a linked line each with a suggested reviewer, the
 * ones reviewed before apart — so an agent does not build it with a dozen tracker calls.
 *
 * It reads what the page reads, from the host (`askHost`, protocol docs/server-ask.md): the shared
 * tracker reading (`tracker.get`, no tracker call: the host's stored reading), the spaces
 * (`epics.list`, `steps.list`, `epic.get`), and for the changes the summary names no reviewer for,
 * one `tracker.get({ refs, detail })` of at most `DETAIL_MOST` refs (`enrich.ts`). CODEOWNERS and
 * `git log` are read in the project's folder, and git is asked whether the ready ones merge right now
 * (`live.ts`). It holds no credential and writes nothing.
 */

export const TOOL = 'list_for_review'
/** Jalez/kehikko#1107: make the selection the references an agent names. */
export const SELECT = 'select_references'

export const ABOUT = 'Issues & PRs: a list for review — changes grouped by space, a linked line each with a suggested reviewer — and select_references, which makes the selection the references named.'

export function tools() {
  return [
    {
      name: TOOL,
      description: [
        'The changes of a project as a list to ask for reviews with, in Markdown: a `### Space` heading per space (from the journey steps that name them), then `- [!4916](url) title (suggested: @login)` per change. Ones a person reviewed before their newest commits come last, under `## To review again`, naming that reviewer.',
        'Name the changes with `ids` (as the list writes them: `!4916`, `gh#41`, or `#41`), or narrow with `filter`: `ready-for-review` (the default), `drafts`, `not-drafts`, `open`; `mine` keeps the ones the person opened.',
        'Ready for review: open, and nothing blocks it, whatever its labels say: not a draft, approved, waiting on its author, with changes requested, an unresolved thread, or a required rebase. Requires passed CI on the current head and no conflict with its target as git says now. One that could not be checked, or was pushed to since Kehikot read it, is named below the list and is not part of it: never ask for its review on this answer.',
        'Suggested reviewer: an assigned reviewer, else somebody who already reviewed or commented, else a code owner of its files (CODEOWNERS), else the most frequent other committer on its files (git log). Never the author or a bot.',
        `Cost: no tracker call for the list; one detail read of at most ${DETAIL_MOST} changes the summary names no reviewer for, kept by the host and by this door until the change moves. Ready for review also asks git for the current heads of at most ${LIVE_MOST} changes.`,
      ].join(' '),
      inputSchema: {
        type: 'object',
        properties: {
          project: { type: 'string', description: 'The absolute directory of the project — the folder the kehikko is standing in.' },
          epic: { type: 'string', description: 'Only this epic’s changes (its slug). Left out: the whole project’s reading.' },
          ids: { type: 'array', items: { type: 'string' }, maxItems: 64, description: 'The changes to list, by id. With ids, filter is ignored.' },
          filter: { type: 'string', enum: [...REVIEW_FILTERS], description: 'Which open changes, when no ids are named. Default ready-for-review.' },
          reviewer: { type: 'string', description: 'Instead of filter or ids, find open changes needing this reviewer by partial name or login. Ask which if ambiguous and retry with host/@login.' },
          label: { type: 'string', description: 'Exact workflow label, e.g. waiting for final approval. With filter or reviewer.' },
          mine: { type: 'boolean', description: 'Only the changes the person opened. Not with ids.' },
        },
        required: ['project'],
        additionalProperties: false,
      },
      annotations: { title: 'List for review', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: SELECT,
      description: [
        `Make the selection in the Issues & PRs list open on this project exactly these references, replacing what was selected: at most ${LIMITS.REFS}, written as the list writes them (\`!4916\`, \`gh#41\`, \`#41\`), for example the ones list_for_review gave. An empty list clears the selection.`,
        'Instead of refs, pass review with the same options as list_for_review to select its matches directly. Empty or ambiguous results leave selection alone.',
        'It is the same selection a person makes: they see the rows ticked, and copy, move, change or clear them as usual.',
        'A reference not in the project’s issues and changes is not selected, and the answer says which and why. More than the limit, or a project with no Issues & PRs page open, selects nothing and says so.',
        'Cost: the host’s stored reading, and a read by ref of the ones it does not hold. No tracker call otherwise.',
      ].join(' '),
      inputSchema: {
        type: 'object',
        properties: {
          project: { type: 'string', description: 'The absolute directory of the project — the folder the kehikko is standing in.' },
          review: { type: 'object', properties: {
            reviewer: { type: 'string' }, label: { type: 'string' }, mine: { type: 'boolean' }, epic: { type: 'string' },
            filter: { type: 'string', enum: ['ready-for-review'] },
          }, additionalProperties: false },
          refs: { type: 'array', items: { type: 'string' }, maxItems: LIMITS.REFS, description: 'The references to select, in order. Empty clears the selection.' },
        },
        required: ['project'],
        additionalProperties: false,
      },
      annotations: { title: 'Select references', readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
  ]
}

/** What the door reaches the world through: the host and the project's folder. Tests hand their own. */
export interface DoorDeps {
  ask(method: string, params: Record<string, unknown>, project: string): Promise<{ ok: true; data: unknown } | { ok: false; why: string }>
  project(args: Record<string, unknown>): Promise<{ ok: true; path: string } | { ok: false; why: string }>
  owners: typeof readOwners
  live(project: string, asks: readonly LiveAsk[]): Promise<ReadonlyMap<string, Live>>
  /** Send a pick to the pages open on the project; how many heard it. */
  publish(project: string, pick: AgentPick): number
}

export const DEPS: DoorDeps = {
  ask: async (method, params, project) => {
    const said = await askHost(method as Parameters<typeof askHost>[0], params, { module: ID, project })
    return said.ok ? { ok: true, data: said.data } : { ok: false, why: said.why }
  },
  project: async (args) => {
    const at = await resolveDoorProject(args)
    return at.ok ? { ok: true, path: at.path } : { ok: false, why: at.why }
  },
  owners: readOwners,
  live: checkLive,
  publish: publishPick,
}

/** One enricher per project for the life of this process: what it worked out is kept by ref and head. */
const enrichers = new Map<string, Enricher>()

function enricherFor(project: string, deps: DoorDeps): Enricher {
  let one = enrichers.get(project)
  if (!one) {
    one = new Enricher({
      detail: async (refs) => {
        const said = await deps.ask('tracker.get', { refs: [...refs], detail: 'detail' }, project)
        return said.ok ? (said.data as DetailAnswer) : null
      },
      owners: (files, author) => deps.owners(project, files, author),
    })
    enrichers.set(project, one)
  }
  return one
}

/** For a test: forget what every enricher kept. */
export function forgetKept(): void {
  enrichers.clear()
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((one): one is string => typeof one === 'string' && one.trim() !== '') : [])

/** The tool's answer, as text: the list, then one line on what it is and what it cost. */
export async function listForReview(args: Record<string, unknown>, deps: DoorDeps = DEPS): Promise<string> {
  const at = await deps.project(args)
  if (!at.ok) throw new Error(at.why)
  return reviewAnswer(args, deps, at.path, false)
}

async function reviewAnswer(args: Record<string, unknown>, deps: DoorDeps, project: string, select: boolean): Promise<string> {
  for (const key of ['reviewer', 'label'] as const) {
    const value = args[key]
    if (value !== undefined && (typeof value !== 'string' || !value.trim())) throw new Error('Provide a nonempty ' + key)
  }
  if (args.mine !== undefined && typeof args.mine !== 'boolean') throw new Error('mine must be true or false.')
  if (args.epic !== undefined && (typeof args.epic !== 'string' || !args.epic.trim())) throw new Error('Provide an epic slug.')
  const label = args.label as string | undefined
  const reviewer = args.reviewer as string | undefined
  const ids = strings(args.ids).slice(0, 64)
  const filter = (REVIEW_FILTERS as readonly string[]).includes(String(args.filter)) ? (args.filter as ReviewFilter) : 'ready-for-review'
  if (args.filter !== undefined && filter !== args.filter) throw new Error(`filter is one of ${REVIEW_FILTERS.join(', ')}.`)
  const pick: Pick = ids.length ? { ids } : { filter }
  const epic = typeof args.epic === 'string' && args.epic.trim() ? args.epic.trim() : null

  type Reading = { rows?: unknown; missing?: { ref?: unknown; reason?: unknown }[] }
  const read = await deps.ask('tracker.get', epic ? { epic } : { project: true }, project)
  if (!read.ok) throw new Error(read.why)
  const reading = read.data as Reading
  let rows = collect(reading.rows)
  const missing = [...(reading.missing ?? [])]
  /* A named id the reading does not hold is asked for by ref: the host reads what it has not. */
  const absent = ids.filter((id) => !rows.some((row) => row.ref === id))
  if (absent.length) {
    const more = await deps.ask('tracker.get', { refs: absent }, project)
    if (more.ok) {
      const extra = more.data as Reading
      rows = collect([...(Array.isArray(reading.rows) ? reading.rows : []), ...(Array.isArray(extra.rows) ? extra.rows : [])])
      missing.push(...(extra.missing ?? []))
    }
  }

  if ((ids.length && (label || reviewer)) || (reviewer && args.filter)) throw new Error('Use reviewer without ids or filter, and label without ids.')
  const mine = args.mine === true && !ids.length
  const scoped = mine ? myChanges(rows) : rows
  if (!scoped) throw new Error('Kehikot does not know who the person is on this tracker, so it cannot tell their changes. Ask without mine.')
  const finish = (text: string, matches: readonly { ref: string }[]) => {
    if (!select) return text
    if (!matches.length) return text + '\nSelection unchanged.'
    return text + '\n' + publishSelection(project, { refs: matches.map(row => row.ref), unselected: [] }, deps)
  }
  if (reviewer) {
    const found = forPerson(scoped, reviewer, label)
    const lines = [found.message!, ...(found.choices ?? []).map(one => one.label)]
    for (const row of found.rows) lines.push(`- ${row.ref} ${row.title} — ${found.reasons.get(row.ref)}`)
    if (found.unsure.length) lines.push('Could not be told: ' + leftSaid(found.unsure))
    if (!found.rows.length && !found.choices) lines.push('Nothing to list.')
    return finish(lines.join('\n'), found.rows)
  }
  const from = labelled(scoped, label)
  const spaces = await askEpics(
    async (method, params) => {
      const said = await deps.ask(method, params as Record<string, unknown>, project)
      if (!said.ok) throw new Error(said.why)
      return said.data
    },
    epic,
    namedBy,
  )
  const enricher = enricherFor(project, deps)
  const before = { ...enricher.spent }
  const got = await forReview(from, pick, spaces.ok ? (spaces.reading as EpicsReading) : null, enricher, (asks) => deps.live(project, asks))

  const pending = missing.filter((one) => one.reason === 'pending').map((one) => String(one.ref))
  const said: string[] = []
  said.push(got.payload.plain || 'Nothing to list.')
  said.push('')
  said.push(`${got.rows.length} ${got.rows.length === 1 ? 'change' : 'changes'}${ids.length ? ', as named' : `, ${FILTER_SAID[filter]}`}${mine ? ', opened by the person' : ''}${epic ? `, in ${epic}` : ''}.`)
  if (got.blocked.length) said.push(`Left out, blocked as they stand now: ${leftSaid(got.blocked)}.`)
  if (got.unsure.length) said.push(`Not in the list, could not be told: ${leftSaid(got.unsure)}.`)
  if (got.unknown.length) said.push(`Not in the reading: ${got.unknown.join(', ')}.${pending.length ? ' Kehikot is reading them; ask again in a minute.' : ''}`)
  if (!spaces.ok) said.push(`No spaces: ${spaces.why}`)
  const detail = enricher.spent.detail - before.detail
  const local = enricher.spent.owners - before.owners
  said.push(`Cost: the host's stored reading; ${detail ? `a detail read of ${detail} ${detail === 1 ? 'change' : 'changes'}` : 'no detail read'}; ${local} local CODEOWNERS and git log ${local === 1 ? 'read' : 'reads'}.`)
  return finish(said.join('\n'), got.rows)
}

let picks = 0

/**
 * `select_references` (Jalez/kehikko#1107): check the named refs against the project's reading,
 * then send the ones it holds to every page of this module open on the project, which makes them
 * the selection. The selection is the kehikko's, asked for by the page exactly as a person's tick
 * is; nothing is kept here.
 */
export async function selectReferences(args: Record<string, unknown>, deps: DoorDeps = DEPS): Promise<string> {
  const at = await deps.project(args)
  if (!at.ok) throw new Error(at.why)
  const project = at.path
  if (args.review !== undefined) {
    const options = args.review
    if (args.refs !== undefined || !options || typeof options !== 'object' || Array.isArray(options) ||
        Object.keys(options).some(key => !['reviewer', 'label', 'mine', 'epic', 'filter'].includes(key)) ||
        ('filter' in options && options.filter !== 'ready-for-review')) throw new Error('Use review with a reviewer or ready-for-review, without refs.')
    return reviewAnswer({ ...options }, deps, project, true)
  }
  if (!Array.isArray(args.refs)) throw new Error('Name the references to select as refs, a list; an empty list clears the selection.')
  const named = args.refs.filter((one): one is string => typeof one === 'string')

  const held = new Set<string>()
  const missing = new Map<string, string>()
  const unique = [...new Set(named.map((ref) => ref.trim()).filter(Boolean))]
  if (unique.length && unique.length <= LIMITS.REFS) {
    type Reading = { rows?: unknown; missing?: { ref?: unknown; reason?: unknown }[] }
    const take = (reading: Reading) => {
      for (const row of collect(reading.rows)) held.add(row.ref)
      for (const one of reading.missing ?? []) if (typeof one.ref === 'string' && typeof one.reason === 'string') missing.set(one.ref, one.reason)
    }
    const read = await deps.ask('tracker.get', { project: true }, project)
    if (!read.ok) throw new Error(read.why)
    take(read.data as Reading)
    const absent = unique.filter((ref) => !held.has(ref))
    if (absent.length) {
      const more = await deps.ask('tracker.get', { refs: absent }, project)
      if (more.ok) take(more.data as Reading)
    }
  }
  const sorted = sortPick(named, held, missing)
  if ('refused' in sorted) throw new Error(sorted.refused)
  const couldNot = sorted.unselected.map((one) => `${one.ref}: ${one.why}`).join('; ')
  if (unique.length && !sorted.refs.length) throw new Error(`Nothing was selected, and the selection was left as it was. ${couldNot}.`)

  return publishSelection(project, sorted, deps)
}

function publishSelection(project: string, sorted: { refs: string[]; unselected: { ref: string; why: string }[] }, deps: DoorDeps) {
  if (sorted.refs.length > LIMITS.REFS) throw new Error(`At most ${LIMITS.REFS} references can be selected. Narrow the list first.`)
  const couldNot = sorted.unselected.map(one => `${one.ref}: ${one.why}`).join('; ')
  picks += 1
  const reached = deps.publish(project, { id: `pick-${Date.now()}-${picks}`, refs: sorted.refs })
  if (!reached) throw new Error('No Issues & PRs list is open on this project, so nothing was selected. The person opens one on a kehikko; then ask again.')
  const said: string[] = []
  const where = reached === 1 ? 'the Issues & PRs list open on this project' : `each of the ${reached} Issues & PRs lists open on this project`
  said.push(sorted.refs.length ? `Asked ${where} to select ${sorted.refs.join(', ')}, replacing what was selected.` : `Asked ${where} to clear the selection.`)
  if (sorted.unselected.length) said.push(`Not selected: ${couldNot}.`)
  said.push('read_canvas shows the selection as the kehikko holds it.')
  return said.join('\n')
}

interface Rpc {
  id?: number | string
  method?: string
  params?: { name?: string; arguments?: Record<string, unknown> }
}

/** The JSON-RPC of the MCP door, answered over POST `/mcp`. */
export async function mcp(rpc: Rpc, deps: DoorDeps = DEPS): Promise<Reply> {
  const reply = (result: unknown): Reply => ({ status: 200, body: { jsonrpc: '2.0', id: rpc.id ?? null, result } })
  if (rpc.method === 'initialize') {
    return reply({ protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: ID, version: VERSION }, instructions: ABOUT })
  }
  /* A notification carries no id and is answered with nothing. */
  if (typeof rpc.method === 'string' && rpc.method.startsWith('notifications/')) return { status: 202, body: null }
  if (rpc.method === 'ping') return reply({})
  if (rpc.method === 'tools/list') return reply({ tools: tools() })
  if (rpc.method === 'tools/call') {
    const name = String(rpc.params?.name ?? '')
    if (name !== TOOL && name !== SELECT) return reply({ content: [{ type: 'text', text: `There is no tool called ${name.slice(0, 40)} here; there are ${TOOL} and ${SELECT}.` }], isError: true })
    try {
      const args = rpc.params?.arguments ?? {}
      return reply({ content: [{ type: 'text', text: name === SELECT ? await selectReferences(args, deps) : await listForReview(args, deps) }] })
    } catch (error) {
      /* A refusal is an answer the agent reads, not a transport failure it retries. */
      return reply({ content: [{ type: 'text', text: error instanceof Error ? error.message : String(error) }], isError: true })
    }
  }
  return { status: 404, body: { jsonrpc: '2.0', id: rpc.id ?? null, error: { code: -32601, message: String(rpc.method) } } }
}

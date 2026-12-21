import { green, heads } from './fixtures.ts'
import { beforeEach, describe, expect, test } from 'bun:test'

import { manifestSchema } from 'kehikot-module-protocol'

import { MANIFEST } from '../manifest.ts'
import { TOOL, forgetKept, listForReview, selectReferences, mcp, type DoorDeps } from '../server/mcp.ts'
import { readOwners, inside } from '../server/owners.ts'
import type { Live } from '@/live/live-check.ts'
import { row } from './fixtures.ts'

/** Jalez/kehikko#880: `list_for_review`, the agent's way to the same list the page copies. */

const PUSHED = '2026-08-20T10:00:00Z'
const NOW = { ...green, baseBranch: 'main', lastPushAt: PUSHED, reviewers: [], discussions: { resolved: 0, unresolved: 0 } }
const ROWS = [
  row('!4916', { title: 'fix(tools): add an offered tool', url: 'https://g.test/4916', authorLogin: 'ann', myRoles: ['author'], ...NOW, reviewers: [{ login: 'bo', state: 'requested' }] }),
  row('!5723', { title: 'feat(shared): a tool package', url: 'https://g.test/5723', authorLogin: 'ann', myRoles: [], ...NOW }),
  row('!5800', { title: 'in conflict', authorLogin: 'ann', ...NOW }),
  row('!4798', { title: 'feat(agents): bundle tools', url: 'https://g.test/4798', draft: true }),
]

function deps(): DoorDeps & { asked: { method: string; params: Record<string, unknown> }[] } {
  const asked: { method: string; params: Record<string, unknown> }[] = []
  return {
    asked,
    project: async (args) => (args.project === '/p/x' ? { ok: true, path: '/p/x' } : { ok: false, why: `${String(args.project)} is not a project open in Kehikot.` }),
    ask: async (method, params) => {
      asked.push({ method, params })
      if (method === 'tracker.get' && params.detail === 'detail') {
        return { ok: true, data: { rows: (params.refs as string[]).map((ref) => ({ ref, detail: { files: [{ path: 'src/a.ts' }] } })), missing: [] } }
      }
      if (method === 'tracker.get') return { ok: true, data: { rows: ROWS, missing: [] } }
      if (method === 'epics.list') return { ok: true, data: { epics: [{ slug: 'catalog', title: 'Tool & Skill Catalog', parts: [{ id: 'p', heading: '', refs: ['!4916', '!5723'] }] }] } }
      return { ok: true, data: {} }
    },
    owners: async () => ({ owners: [], committers: [{ login: 'gil', count: 3 }] }),
    live: async (_project, asks) => new Map(asks.map((one): [string, Live] => [one.ref, { at: one.ref === '!5800' ? 'conflicts' : 'merges', ...heads, headAt: PUSHED, changedAt: PUSHED }])),
    publish: () => 0,
  }
}

beforeEach(forgetKept)

describe('list_for_review', () => {
  test('ready for review by default: grouped by space, linked, with a reviewer, what was left out, and what it cost', async () => {
    const d = deps()
    const text = await listForReview({ project: '/p/x' }, d)
    expect(text).toContain('### Tool & Skill Catalog\n\n- [!4916](https://g.test/4916) fix(tools): add an offered tool (suggested: @bo)')
    expect(text).toContain('- [!5723](https://g.test/5723) feat(shared): a tool package (suggested: @gil)')
    expect(text).toContain('!4798 (draft)')
    expect(text).toContain('2 changes, ready for review')
    expect(text).not.toContain('[!5800]')
    expect(text).toContain('Left out, blocked as they stand now: !4798 (draft), !5800 (waiting on its author: conflicts with main).')
    expect(text).toContain('Cost: the host\'s stored reading; a detail read of 1 change; 1 local CODEOWNERS and git log read.')
    /* One reading, the spaces, and ONE detail question for the one change the summary named nobody for. */
    expect(d.asked.filter((a) => a.method === 'tracker.get')).toHaveLength(2)
  })

  test('asked again: kept, so no detail read', async () => {
    const d = deps()
    await listForReview({ project: '/p/x' }, d)
    const again = await listForReview({ project: '/p/x' }, d)
    expect(again).toContain('no detail read')
  })

  test('mine: only what the person opened, and refused in words where nobody knows who they are', async () => {
    const text = await listForReview({ project: '/p/x', mine: true }, deps())
    expect(text).toContain('[!4916]')
    expect(text).not.toContain('5723')
    expect(text).toContain('1 change, ready for review')
    const d = deps()
    const ask = d.ask
    d.ask = async (method, params, project) => {
      const said = await ask(method, params, project)
      return method === 'tracker.get' && said.ok ? { ok: true, data: { rows: [row('!1', NOW)], missing: [] } } : said
    }
    await expect(listForReview({ project: '/p/x', mine: true }, d)).rejects.toThrow('does not know who the person is')
  })

  test('by ids, the draft filter, and an id it does not hold', async () => {
    const d = deps()
    expect(await listForReview({ project: '/p/x', ids: ['!4798', '!1'] }, d)).toContain('Not in the reading: !1.')
    expect(await listForReview({ project: '/p/x', filter: 'drafts' }, d)).toContain('[!4798]')
  })

  test('a project the host does not hold, or a filter it does not know, is refused in words', async () => {
    await expect(listForReview({ project: '/elsewhere' }, deps())).rejects.toThrow('not a project open in Kehikot')
    await expect(listForReview({ project: '/p/x', filter: 'everything' }, deps())).rejects.toThrow('filter is one of')
  })
})

describe('the door', () => {
  test('lists the one read-only tool, and answers a call as text', async () => {
    const list = await mcp({ id: 1, method: 'tools/list' }, deps())
    const tools = (list.body as { result: { tools: { name: string; annotations: { readOnlyHint: boolean } }[] } }).result.tools
    expect(tools.map((t) => t.name)).toEqual([TOOL, 'select_references'])
    expect(tools[0]!.annotations.readOnlyHint).toBe(true)
    const call = await mcp({ id: 2, method: 'tools/call', params: { name: TOOL, arguments: { project: '/elsewhere' } } }, deps())
    expect(call.body).toMatchObject({ result: { isError: true } })
  })

  test('the manifest names the door, and the protocol takes it', () => {
    expect(MANIFEST.mcp?.url).toBe('/mcp')
    expect(manifestSchema.safeParse(MANIFEST).success).toBe(true)
  })
})

describe('reading the project’s folder', () => {
  test('a path that would leave the project is not read', () => {
    expect(inside('../etc/passwd')).toBeNull()
    expect(inside('/etc/passwd')).toBeNull()
    expect(inside('src/a.ts')).toBe('src/a.ts')
  })

  test('CODEOWNERS and git log, with what the tracker said the files are', async () => {
    const dir = `${process.env.TMPDIR ?? '/tmp'}/refs-owners-${process.pid}`
    await Bun.write(`${dir}/.github/CODEOWNERS`, '*.ts @team/ts\n')
    let ran: readonly string[] = []
    const got = await readOwners(dir, ['src/a.ts', '../x'], 'ann', async (_c, args) => ((ran = args), '1+bo@users.noreply.github.com\tBo\n'))
    expect(got).toEqual({ owners: [{ login: '@team/ts', path: 'src/a.ts' }], committers: [{ login: 'bo', count: 1 }] })
    expect(ran.at(-1)).toBe('src/a.ts')
    expect(ran).not.toContain('../x')
  })
})

describe('review lists and direct selection', () => {
  const reading = (items: Record<string, unknown>[]) => {
    const d = deps()
    const picks: string[][] = []
    const ask = d.ask
    d.ask = (method, params, project) => method === 'tracker.get' ?
      Promise.resolve({ ok: true, data: { rows: items, missing: [] } }) : ask(method, params, project)
    d.publish = (_, pick) => picks.push(pick.refs)
    return { d, picks }
  }
  const project = '/p/x'
  const person = { login: 's1', name: 'Simone Jones', state: 'requested', historyComplete: true }
  const other = { ...person, login: 's2', name: 'Simone Lee' }
  const final = 'Waiting for final approval'
  const change = (n: number, more: Record<string, unknown>) => row('!' + n, { ...NOW, reviewers: [person], ...more })

  test('a name collision prompts even across workflow labels, then selects the named account only', async () => {
    const { d, picks } = reading([change(1, { labels: [final] }), change(2, { reviewers: [other] }), change(3, {})])
    const review = { reviewer: 'sImO', label: final }
    const answer = await selectReferences({ project, review }, d)
    expect(answer).toContain('Which reviewer?')
    expect(answer).toContain('Simone Jones · gitlab.com/@s1')
    expect(answer).toContain('Simone Lee · gitlab.com/@s2')
    expect(picks).toEqual([])
    expect(await selectReferences({ project, review: { ...review, reviewer: 'gitlab.com/@s1' } }, d)).toContain('not reviewed yet')
    expect(picks).toEqual([['!1']])
    await selectReferences({ project, review: { label: final.toLowerCase() } }, d)
    expect(picks).toEqual([['!1'], ['!1']])
    await selectReferences({ project, review: { reviewer: 'no such user' } }, d)
    expect(picks).toHaveLength(2)
  })

  test('last note or approval wins, new commits and replies count independently, missing history stays unknown', async () => {
    const before = '2026-08-19T10:00:00Z'
    const after = '2026-08-21T10:00:00Z'
    const acted = { ...person, state: 'approved', reviewedAt: before }
    const { d, picks } = reading([
      change(1, { reviewers: [acted] }),
      change(2, { reviewers: [{ ...acted, activeAt: PUSHED, lastReplyAt: after }] }),
      change(3, { reviewers: [{ ...acted, activeAt: after, lastReplyAt: PUSHED }] }),
      change(4, { reviewers: [{ ...person, historyComplete: false }] }),
      change(5, { reviewers: [{ ...acted, reviewedAt: after, activeAt: before }] }),
    ])
    const answer = await selectReferences({ project, review: { reviewer: '@s1' } }, d)
    expect(picks).toEqual([['!1', '!2']])
    expect(answer).toContain('new commits')
    expect(answer).toContain('reply from someone else')
    expect(answer).toContain('!4 (review history incomplete)')
  })

  test('the same login on two hosts needs a choice and the selection limit applies to review results', async () => {
    const { d, picks } = reading([change(1, {}), change(2, { host: 'another.test' })])
    const review = { reviewer: '@s1' }
    expect(await selectReferences({ project, review }, d)).toContain('Which reviewer?')
    expect(picks).toEqual([])
    await selectReferences({ project, review: { reviewer: 'another.test/@s1' } }, d)
    expect(picks).toEqual([['!2']])
    const many = reading(Array.from({ length: 33 }, (_, i) => change(i + 1, {})))
    await expect(selectReferences({ project, review }, many.d)).rejects.toThrow('At most 32')
    expect(many.picks).toEqual([])
  })

  test('held rows are explained and a green run on a different revision never selects', async () => {
    const { d, picks } = reading([
      change(1, { pipeline: 'canceled' }), change(2, { pipeline: 'running' }), change(3, { needsRebase: true }),
      change(4, { conflicts: true }), change(5, { pipelineSha: 'c'.repeat(40) }), change(6, { baseSha: 'c'.repeat(40) }),
      change(7, { headSha: undefined, pipelineSha: undefined }), change(8, { baseSha: undefined }),
      change(9, { needsRebase: undefined }), change(10, { pipeline: undefined }),
    ])
    const answer = await selectReferences({ project, review: {} }, d)
    for (const reason of ['canceled', 'running', 'requires a rebase', 'reports conflicts', 'source or target changed', 'rebase status unknown', 'no pipeline result']) {
      expect(answer).toContain(reason)
    }
    expect(answer.match(/pipeline not verified/g)).toHaveLength(3)
    expect(picks).toEqual([])
  })
})

import { beforeEach, describe, expect, test } from 'bun:test'

import { manifestSchema } from 'kehikot-module-protocol'

import { MANIFEST } from '../manifest.ts'
import { TOOL, forgetKept, listForReview, mcp, type DoorDeps } from '../server/mcp.ts'
import { readOwners, inside } from '../server/owners.ts'
import { row } from './fixtures.ts'

/** Jalez/kehikko#880: `list_for_review`, the agent's way to the same list the page copies. */

const ROWS = [
  row('!4916', { title: 'fix(tools): add an offered tool', url: 'https://g.test/4916', authorLogin: 'ann', reviewers: [{ login: 'bo', state: 'requested' }] }),
  row('!5723', { title: 'feat(shared): a tool package', url: 'https://g.test/5723', authorLogin: 'ann' }),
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
  }
}

beforeEach(forgetKept)

describe('list_for_review', () => {
  test('ready for review by default: grouped by space, linked, with reviewer and rule, and what it cost', async () => {
    const d = deps()
    const text = await listForReview({ project: '/p/x' }, d)
    expect(text).toContain('### Tool & Skill Catalog\n\n- [!4916](https://g.test/4916) fix(tools): add an offered tool (suggested: @bo — assigned reviewer)')
    expect(text).toContain('- [!5723](https://g.test/5723) feat(shared): a tool package (suggested: @gil — most commits on its files (3))')
    expect(text).not.toContain('!4798')
    expect(text).toContain('2 changes, ready for review')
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
    expect(tools.map((t) => t.name)).toEqual([TOOL])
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

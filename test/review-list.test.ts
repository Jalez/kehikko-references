import { describe, expect, test } from 'bun:test'

import { collect } from '@/live/collect.ts'
import { rowLayout, needsOf } from '@/live/columns.ts'
import type { EpicsReading } from '@/live/epics.ts'
import { FOOTER, footerItems, footerPressed } from '@/live/footer.ts'
import { reading as keptReading, writing } from '@/live/keep.ts'
import { listBySpace, spacesOf } from '@/live/list-copy.ts'
import { DEFAULT_ORDER } from '@/live/order.ts'
import type { Reference } from '@/live/reference.ts'
import { SUGGEST_LIMITS, Suggester } from '@/live/suggest.ts'
import { answer, DEPS } from '../doors.ts'
import { committersOf, hintsFor, loginOfEmail, remoteIs, type Git } from '../server/hints.ts'
import { chosenRows, idNames, listForReview } from '../server/review.ts'
import { row } from './fixtures.ts'

/**
 * Jalez/kehikko#880: the Space and Suggested reviewer columns, the suggestions worked out lazily with their
 * tracker calls bounded and counted, "Copy list" with suggestions and a heading, and `list_for_review`.
 */

const change = (ref: string, more: Record<string, unknown> = {}) => row(ref, { kind: 'change', author: 'Ada', authorLogin: 'ada', ...more })

const READING: EpicsReading = {
  open: null,
  epics: [
    { slug: 'catalog', title: 'Tool & Skill Catalog', refs: ['!4916', '#10'], parts: [{ id: 'add', heading: 'Add in one click', refs: ['!4916'] }] },
    { slug: 'bundles', title: 'Bundles', refs: ['!4798'], parts: [] },
  ],
}

describe('the Space column', () => {
  test('a row’s spaces with the parts that name it; a change reaches a space through the issue it closes', () => {
    const [a, b, c] = collect([change('!4916'), change('!5723', { links: [{ ref: '#10', relation: 'closes' }] }), change('!1')])
    expect(spacesOf(a!, READING)).toEqual([{ title: 'Tool & Skill Catalog', parts: ['Add in one click'] }])
    expect(spacesOf(b!, READING)).toEqual([{ title: 'Tool & Skill Catalog', parts: [] }])
    expect(spacesOf(c!, READING)).toEqual([])
  })

  test('both columns are drawn wide when a row has them, and fold away down to 200 px', () => {
    const rows: Reference[] = collect([change('!4916', { title: 'Short' })]).map((one) => ({
      ...one,
      spaces: [{ title: 'Bundles', parts: [] }],
      suggested: { who: 'mona', login: true, from: 'asked' as const, why: 'Asked.' },
    }))
    const needs = needsOf(rows)
    expect(needs.has.has('space')).toBe(true)
    expect(needs.has.has('reviewer')).toBe(true)
    expect(rowLayout(1400, needs).columns.has('space')).toBe(true)
    expect(rowLayout(1400, needs).columns.has('reviewer')).toBe(true)
    for (const width of [380, 280, 200]) {
      const layout = rowLayout(width, needs)
      expect(layout.columns.has('space')).toBe(false)
      expect(layout.columns.has('reviewer')).toBe(false)
    }
    /* Without the facts, no room is kept for them. */
    expect(needsOf(collect([change('!1')])).has.has('space')).toBe(false)
  })
})

describe('suggestions, lazily, with the tracker calls bounded and counted', () => {
  const detailRow = (ref: string, detail: Record<string, unknown>) => ({ ref, detail })

  test('the summary costs nothing; only the rest are asked about, in batches; a second pass asks nothing', async () => {
    const asked: string[][] = []
    const many = collect([
      change('!1', { reviewers: [{ login: 'nina', state: 'requested' }] }),
      ...Array.from({ length: 45 }, (_, i) => change(`!${100 + i}`)),
    ])
    const suggester = new Suggester({
      detail: async (refs) => {
        asked.push(refs)
        return { rows: refs.map((ref) => detailRow(ref, { comments: [{ login: 'otto' }] })), pending: [] }
      },
    })
    expect(suggester.get(many[0]!)).toMatchObject({ who: 'nina' })
    await suggester.fill(many)
    /* 45 need the detail; a pass takes 40 of them, 20 a call. */
    expect(asked.map((refs) => refs.length)).toEqual([20, 20])
    expect(asked.flat()).not.toContain('!1')
    expect(suggester.stats).toEqual({ detailAsks: 2, refsAsked: SUGGEST_LIMITS.perPass, hintAsks: 0 })
    await suggester.fill(many)
    expect(suggester.stats.detailAsks).toBe(3)
    expect(suggester.stats.refsAsked).toBe(45)
    await suggester.fill(many)
    expect(suggester.stats.detailAsks).toBe(3)
    expect(suggester.get(many[5]!)).toMatchObject({ who: 'otto', from: 'commented' })
  })

  test('the hints are asked only for what the detail left, once per batch, with its files', async () => {
    const items: unknown[] = []
    const rows = collect([change('!1'), change('!2')])
    const suggester = new Suggester({
      detail: async (refs) => ({ rows: refs.map((ref) => detailRow(ref, ref === '!1' ? { comments: [{ login: 'pia' }] } : { files: [{ path: 'src/a.ts' }] })), pending: [] }),
      hints: async (asked) => {
        items.push(...asked)
        return { '!2': { files: 1, owners: [{ owner: '@org/web', files: 1 }] } }
      },
    })
    await suggester.fill(rows)
    expect(items).toEqual([{ ref: '!2', files: ['src/a.ts'], repo: 'group/project', host: 'gitlab.com', authorLogin: 'ada', author: 'Ada' }])
    expect(suggester.stats.hintAsks).toBe(1)
    expect(suggester.get(rows[1]!)).toMatchObject({ who: 'org/web', from: 'codeowner' })
  })

  test('a ref the host is still reading is asked again on a later pass, a few times at most', async () => {
    let calls = 0
    const rows = collect([change('!1')])
    const suggester = new Suggester({ detail: async () => (calls++, { rows: [], pending: ['!1'] }) })
    await suggester.fill(rows)
    expect(suggester.get(rows[0]!)).toBeUndefined()
    expect(suggester.waiting(rows)).toBe(true)
    for (let i = 0; i < 5; i += 1) await suggester.fill(rows)
    expect(calls).toBe(SUGGEST_LIMITS.retries)
  })

  test('a change that moved is worked out again; one with nothing on the ladder is nobody', async () => {
    let calls = 0
    const suggester = new Suggester({ detail: async (refs) => (calls++, { rows: refs.map((ref) => detailRow(ref, {})), pending: [] }) })
    const before = collect([change('!1')])
    await suggester.fill(before)
    expect(suggester.get(before[0]!)).toBeNull()
    await suggester.fill(collect([change('!1', { updatedAt: '2026-12-01T00:00:00Z' })]))
    expect(calls).toBe(2)
  })
})

describe('Copy list, with suggestions and a heading', () => {
  test('grouped by space, one line per item with its suggested reviewer, under the person’s heading', () => {
    const rows = collect([change('!4916', { title: 'fix(tools): add an offered tool in one click' }), change('!4798', { title: 'feat(agents): no pinned tools' }), change('!9', { title: 'Loose' })]).map(
      (one, i) => (i === 0 ? { ...one, suggested: { who: 'mona', login: true } } : i === 1 ? { ...one, suggested: { who: 'Bo Ek', login: false } } : one),
    )
    const plain = listBySpace(rows, READING, '  These could use\n a review ').plain
    expect(plain.split('\n')).toEqual([
      'These could use a review',
      '',
      '### Tool & Skill Catalog',
      '',
      `- [!4916](${rows[0]!.url}) fix(tools): add an offered tool in one click (suggested: @mona)`,
      '',
      '### Bundles',
      '',
      `- [!4798](${rows[1]!.url}) feat(agents): no pinned tools (suggested: Bo Ek)`,
      '',
      '### Not in any space',
      '',
      `- [!9](${rows[2]!.url}) Loose`,
    ])
    /* No heading: the list starts at its first space. The html escapes the person's words too. */
    expect(listBySpace(rows, READING).plain.startsWith('### Tool')).toBe(true)
    expect(listBySpace(rows.slice(0, 1), null, '<b>hi</b>').html).toContain('<p>&lt;b&gt;hi&lt;/b&gt;</p>')
  })

  test('the heading is kept with the order, on one line, and typed into the footer', async () => {
    const kept = keptReading(writing({ ordering: DEFAULT_ORDER, heading: 'These could\nuse a saviour' }))
    expect(kept?.heading).toBe('These could use a saviour')
    expect(keptReading(writing({ ordering: DEFAULT_ORDER }))?.heading).toBeUndefined()
    const facts = { project: '/p', showing: 3, total: 3, scope: null, also: [], at: null, unread: [], fresh: 0 }
    const items = footerItems(facts, null, { copyShown: { shown: 3, copied: null, list: { plain: 'x' } }, heading: { value: 'Hi' } })
    expect(items.find((one) => one.id === FOOTER.heading)).toMatchObject({ kind: 'input', value: 'Hi', optional: true })
    /* No field where the host draws none, nor where there is no list to copy. */
    expect(footerItems(facts, null, { copyShown: { shown: 3, copied: null, list: { plain: 'x' } } }).some((one) => one.id === FOOTER.heading)).toBe(false)
    expect(footerItems(facts, null, { heading: { value: '' } }).some((one) => one.id === FOOTER.heading)).toBe(false)
    const typed: string[] = []
    const acts = { copied: () => {}, setStack: () => {}, clear: () => {}, goToEpic: async () => true, setHeading: (h: string) => void typed.push(h) }
    expect(await footerPressed(FOOTER.heading, 'Please review', acts)).toBeUndefined()
    expect(typed).toEqual(['Please review'])
  })
})

describe('the checkout’s hints', () => {
  test('remotes, noreply logins and committers, the author left out', () => {
    expect(remoteIs('git@github.com:Jalez/kehikko.git', 'github.com', 'Jalez/kehikko')).toBe(true)
    expect(remoteIs('https://gitlab.com/group/sub/project', 'gitlab.com', 'group/sub/project')).toBe(true)
    expect(remoteIs('https://github.com/other/repo.git', 'github.com', 'Jalez/kehikko')).toBe(false)
    expect(loginOfEmail('123+mona@users.noreply.github.com')).toBe('mona')
    expect(loginOfEmail('77-otto@users.noreply.gitlab.com')).toBe('otto')
    expect(loginOfEmail('bo@example.com')).toBeUndefined()
    const log = ['Ada\x00ada@x.test', 'Bo Ek\x00bo@x.test', 'Bo Ek\x00bo@x.test', 'Mona\x00123+mona@users.noreply.github.com'].join('\n')
    expect(committersOf(log, { authorLogin: 'ada', author: 'Ada' })).toEqual([
      { name: 'Bo Ek', email: 'bo@x.test', commits: 2 },
      { name: 'Mona', email: '123+mona@users.noreply.github.com', login: 'mona', commits: 1 },
    ])
  })

  test('only for the checkout’s own repository, each path a literal pathspec, no shell', async () => {
    const calls: string[][] = []
    const run: Git = async (_cwd, args) => {
      calls.push(args)
      if (args[0] === 'remote') return 'origin\tgit@gitlab.com:group/project.git (fetch)\n'
      return 'Bo Ek\x00bo@x.test\n'
    }
    const hints = await hintsFor('/nowhere/project', [
      { ref: '!1', repo: 'group/project', host: 'gitlab.com', files: ['src/$(rm -rf).ts'] },
      { ref: '!2', repo: 'other/repo', host: 'gitlab.com', files: ['a.ts'] },
    ], run)
    expect(Object.keys(hints)).toEqual(['!1'])
    expect(hints['!1']).toEqual({ files: 1, committers: [{ name: 'Bo Ek', email: 'bo@x.test', commits: 1 }] })
    expect(calls[1]!.slice(-2)).toEqual(['--', ':(literal)src/$(rm -rf).ts'])
  })
})

/** A host that holds `/work/app`, answers a module server's questions from these tables, and counts them. */
function fakeHost(rows: Record<string, unknown>[], details: Record<string, Record<string, unknown>> = {}) {
  const asked: { method: string; params: Record<string, unknown> }[] = []
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
    if (url.includes('/host/is-project')) return json({ ok: true, project: true, id: 'app' })
    if (url.includes('/host/server-ask')) {
      const body = JSON.parse(String(init?.body)) as { method: string; params: Record<string, unknown> }
      asked.push(body)
      const ok = (data: unknown) => json({ ok: true, data })
      if (body.method === 'tracker.get' && body.params.detail === 'detail') {
        const refs = body.params.refs as string[]
        return ok({ at: null, refreshing: false, sources: [], rows: refs.filter((ref) => details[ref]).map((ref) => ({ ...rows.find((one) => one.ref === ref), detail: { readAt: '2026-12-01T10:00:00Z', ...details[ref] } })), missing: [] })
      }
      if (body.method === 'tracker.get') return ok({ at: '2026-12-01T00:00:00Z', refreshing: false, sources: [], rows, missing: [] })
      /* What each space names rides on a part here: the host's answers are parsed by the protocol's schemas. */
      if (body.method === 'epics.list') return ok({ epics: READING.epics.map((one) => ({ slug: one.slug, title: one.title, parts: [...one.parts, { id: 'rest', heading: 'Rest', refs: one.refs }] })) })
      if (body.method === 'steps.list') return ok({ steps: [{ refs: READING.epics.find((one) => one.slug === body.params.epic)?.refs ?? [] }] })
      if (body.method === 'epic.get') return ok({})
    }
    return new Response('{}', { status: 404 })
  }) as typeof fetch
  return { asked, options: { fetch: fetcher, env: { KEHIKOT_HOST: 'http://127.0.0.1:4999' }, keepMs: 0 } }
}

const READING_ROWS = [
  change('!4916', { title: 'fix(tools): add an offered tool in one click', reviewers: [{ login: 'nina', state: 'requested' }] }),
  change('!4798', { title: 'feat(agents): an app edit no longer pins bundle tools' }),
  change('!5000', { title: 'A draft', draft: true }),
  change('!5001', { title: 'Asked to change', labels: ['waiting-on-author'] }),
  change('!5002', { title: 'Merged', state: 'merged' }),
  row('#10', { title: 'An issue' }),
]

describe('list_for_review', () => {
  test('which rows: the ids as written, or the filter', () => {
    const rows = collect([...READING_ROWS, row('gh#41', { kind: 'change' })])
    expect(idNames('#41', rows.find((one) => one.ref === 'gh#41')!)).toBe(true)
    expect(idNames('!41', rows.find((one) => one.ref === 'gh#41')!)).toBe(false)
    expect(chosenRows(rows, [], 'ready-for-review').map((one) => one.ref)).toEqual(['!4916', '!4798', 'gh#41'])
    expect(chosenRows(rows, [], 'open').map((one) => one.ref)).toEqual(['!4916', '!4798', '!5000', '!5001', 'gh#41'])
    expect(chosenRows(rows, ['!5002', '#41'], 'ready-for-review').map((one) => one.ref)).toEqual(['!5002', 'gh#41'])
  })

  test('the ready ones by space with suggestions; the detail asked only for the one the summary leaves, once', async () => {
    const comment = (id: string, login: string) => ({ id, login, at: '2026-12-01T10:00:00Z', body: 'hm' })
    const host = fakeHost(READING_ROWS, { '!4798': { comments: [comment('1', 'otto'), comment('2', 'ada')] } })
    const said = await listForReview({ project: '/work/app', heading: 'These could use a saviour!' }, new URLSearchParams(), {
      module: 'kehikot.references',
      options: host.options,
      git: async () => null,
      waitMs: 0,
    })
    expect(said.markdown.split('\n')).toEqual([
      'These could use a saviour!',
      '',
      '### Tool & Skill Catalog',
      '',
      '- [!4916](https://gitlab.com/group/project/pull/4916) fix(tools): add an offered tool in one click (suggested: @nina)',
      '',
      '### Bundles',
      '',
      '- [!4798](https://gitlab.com/group/project/pull/4798) feat(agents): an app edit no longer pins bundle tools (suggested: @otto)',
    ])
    const details = host.asked.filter((one) => one.method === 'tracker.get' && one.params.detail === 'detail')
    expect(details.map((one) => one.params.refs)).toEqual([['!4798']])
    expect(said.stats).toEqual({ detailAsks: 1, refsAsked: 1, hintAsks: 0 })
    expect(said.note).toContain('2 ready for review')
    expect(said.note).toContain('Tracker calls for details: 1 (1 refs).')
  })

  test('through the MCP door: listed, called, and a refusal said as an error the agent reads', async () => {
    const host = fakeHost(READING_ROWS)
    DEPS.options = host.options
    DEPS.git = async () => null
    DEPS.waitMs = 0
    try {
      const listed = await answer('POST', '/mcp', new URLSearchParams(), { jsonrpc: '2.0', id: 1, method: 'tools/list' })
      const tools = (listed?.body as { result: { tools: { name: string; annotations: unknown }[] } }).result.tools
      expect(tools.map((one) => one.name)).toEqual(['list_for_review'])
      expect(tools[0]!.annotations).toEqual({ readOnlyHint: true })
      const called = await answer('POST', '/mcp', new URLSearchParams(), {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'list_for_review', arguments: { project: '/work/app', ids: ['!4916'] } },
      })
      const content = (called?.body as { result: { content: { text: string }[]; isError?: boolean } }).result
      expect(content.isError).toBeUndefined()
      expect(content.content[0]!.text).toBe('### Tool & Skill Catalog\n\n- [!4916](https://gitlab.com/group/project/pull/4916) fix(tools): add an offered tool in one click (suggested: @nina)')
      const refused = await answer('POST', '/mcp', new URLSearchParams(), {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'list_for_review', arguments: { project: '/work/app', filter: 'everything' } },
      })
      expect((refused?.body as { result: { isError?: boolean } }).result.isError).toBe(true)
    } finally {
      DEPS.options = {}
      delete DEPS.waitMs
    }
  })

  test('the page’s hints door: only for a project the host vouches for, items read leniently', async () => {
    const host = fakeHost([])
    DEPS.options = host.options
    DEPS.git = async (_cwd, args) => (args[0] === 'remote' ? 'origin\tgit@gitlab.com:group/project.git (fetch)\n' : 'Bo Ek\x00bo@x.test\n')
    try {
      const said = await answer('POST', '/api/review-hints', new URLSearchParams(), {
        project: '/work/app',
        items: [{ ref: '!1', repo: 'group/project', host: 'gitlab.com', files: ['a.ts'] }, { ref: '!2', files: [] }, 'nonsense'],
      })
      expect(said).toEqual({ status: 200, body: { ok: true, hints: { '!1': { files: 1, committers: [{ name: 'Bo Ek', email: 'bo@x.test', commits: 1 }] } } } })
      expect((await answer('POST', '/api/review-hints', new URLSearchParams(), { project: '' }))?.status).toBe(400)
      expect((await answer('GET', '/api/review-hints', new URLSearchParams(), null))?.status).toBe(405)
    } finally {
      DEPS.options = {}
    }
  })
})

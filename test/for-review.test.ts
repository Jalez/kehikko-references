import { describe, expect, test } from 'bun:test'

import { collect } from '@/live/collect.ts'
import { Enricher } from '@/live/enrich.ts'
import type { EpicsReading } from '@/live/epics.ts'
import { decorate, forReview, picked } from '@/live/for-review.ts'
import { row } from './fixtures.ts'

/** Jalez/kehikko#880: the list for review, shared by the copy and the tool. */

const rows = collect([
  row('!4916', { title: 'fix(tools): add an offered tool', url: 'https://g.test/4916', authorLogin: 'ann', reviewers: [{ login: 'bo', state: 'requested' }] }),
  row('!5723', { title: 'feat(shared): a tool package', url: 'https://g.test/5723', authorLogin: 'ann' }),
  row('!4798', { title: 'feat(agents): bundle tools', url: 'https://g.test/4798', authorLogin: 'cy', draft: true }),
  row('gh#9', { kind: 'change', title: 'on GitHub', url: 'https://github.com/o/r/pull/9', authorLogin: 'dee', labels: ['waiting-on-author'] }),
  row('#3', { title: 'an issue' }),
])
const spaces: EpicsReading = {
  open: null,
  epics: [
    { slug: 'catalog', title: 'Tool & Skill Catalog', refs: ['!4916', '!5723'], parts: [] },
    { slug: 'bundles', title: 'Bundles', refs: ['!4798'], parts: [] },
  ],
}
const enricher = () =>
  new Enricher({
    detail: async (refs) => ({ rows: refs.map((ref) => ({ ref, detail: { files: [{ path: 'a.ts' }] } })), missing: [] }),
    owners: async () => ({ owners: [{ login: '@team/catalog', path: 'a.ts' }], committers: [] }),
  })

describe('picking', () => {
  test('ready for review: never a draft, never one waiting on its author, never an issue', () => {
    expect(picked(rows, { filter: 'ready-for-review' }).rows.map((r) => r.ref)).toEqual(['!4916', '!5723'])
  })

  test('the draft filter is the same signal', () => {
    expect(picked(rows, { filter: 'drafts' }).rows.map((r) => r.ref)).toEqual(['!4798'])
    expect(picked(rows, { filter: 'not-drafts' }).rows.map((r) => r.ref)).toEqual(['!4916', '!5723', 'gh#9'])
  })

  test('by id, as the list spells it or as the forge does; an id the reading does not hold is said', () => {
    const got = picked(rows, { ids: ['!5723', '#9', '!1'] })
    expect(got.rows.map((r) => r.ref)).toEqual(['!5723', 'gh#9'])
    expect(got.unknown).toEqual(['!1'])
  })
})

describe('the list', () => {
  test('grouped by space, a linked line each, with the suggested reviewer and its rule', async () => {
    const got = await forReview(rows, { ids: ['!4916', '!5723', '!4798'] }, spaces, enricher())
    expect(got.payload.plain).toBe(
      [
        '### Tool & Skill Catalog',
        '',
        '- [!4916](https://g.test/4916) fix(tools): add an offered tool (suggested: @bo — assigned reviewer)',
        '- [!5723](https://g.test/5723) feat(shared): a tool package (suggested: @team/catalog — code owner of a.ts)',
        '',
        '### Bundles',
        '',
        '- [!4798](https://g.test/4798) feat(agents): bundle tools (suggested: @team/catalog — code owner of a.ts)',
      ].join('\n'),
    )
  })

  test('without an enricher, only what the summary says', async () => {
    const got = await forReview(rows, { filter: 'ready-for-review' }, null, null)
    expect(got.payload.plain).toContain('(suggested: @bo — assigned reviewer)')
    expect(got.payload.plain).toMatch(/feat\(shared\): a tool package$/)
  })
})

describe('the rows as drawn', () => {
  test('a change carries its space and what is known of its reviewer; an issue has no reviewer', () => {
    const drawn = decorate(rows, spaces)
    expect(drawn[0]).toMatchObject({ spaces: ['Tool & Skill Catalog'], suggested: { login: 'bo' } })
    expect(drawn[1]).toMatchObject({ suggested: null })
    expect('suggested' in drawn[4]!).toBe(false)
    expect('spaces' in drawn[3]!).toBe(false)
  })

  test('not worked out yet is absent, never "nobody"', () => {
    const drawn = decorate(rows, null, () => undefined)
    expect(drawn.some((row) => 'suggested' in row)).toBe(false)
  })
})

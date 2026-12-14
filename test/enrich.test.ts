import { describe, expect, test } from 'bun:test'

import { collect } from '@/live/collect.ts'
import { DETAIL_MOST, Enricher } from '@/live/enrich.ts'
import { row } from './fixtures.ts'

/** Jalez/kehikko#880: the suggested reviewer past the summary, asked lazily and kept. */

const rows = collect([
  row('!1', { authorLogin: 'ann', reviewers: [{ login: 'bo', state: 'requested' }] }),
  row('!2', { authorLogin: 'ann', lastPushAt: '2026-08-20T10:00:00Z' }),
  row('!3', { authorLogin: 'ann' }),
  row('#4', {}),
])

function fakes(detail: Record<string, unknown> = {}) {
  const asked: string[][] = []
  const owned: string[][] = []
  const enricher = new Enricher({
    detail: async (refs) => {
      asked.push([...refs])
      return {
        rows: refs.map((ref) => ({
          ref,
          detail: detail[ref] ?? { files: [{ path: `src/${ref.slice(1)}.ts` }], comments: [] },
        })),
        missing: [],
      }
    },
    owners: async (files) => {
      owned.push([...files])
      return { owners: [], committers: [{ login: 'gil', count: 5 }] }
    },
  })
  return { enricher, asked, owned }
}

describe('enriching', () => {
  test('only the changes the summary named nobody for are asked about, in one question', async () => {
    const { enricher, asked } = fakes()
    const got = await enricher.suggest(rows)
    expect(asked).toEqual([['!2', '!3']])
    expect(got.get('!1')).toMatchObject({ login: 'bo', rule: 'assigned' })
    expect(got.get('!2')).toMatchObject({ login: 'gil', rule: 'committer' })
    expect(got.has('#4')).toBe(false)
  })

  test('kept: asking again over the same heads asks the tracker nothing', async () => {
    const { enricher, asked, owned } = fakes()
    await enricher.suggest(rows)
    await enricher.suggest(rows)
    expect(asked).toHaveLength(1)
    expect(owned).toHaveLength(2)
  })

  test('a new push is a new head, and asked about again', async () => {
    const { enricher, asked } = fakes()
    await enricher.suggest(rows)
    const pushed = collect([row('!2', { authorLogin: 'ann', lastPushAt: '2026-08-21T10:00:00Z' })])
    await enricher.suggest(pushed)
    expect(asked).toEqual([['!2', '!3'], ['!2']])
  })

  test('commenters a detail names come before the files’ owners and committers', async () => {
    const { enricher, owned } = fakes({ '!3': { files: [{ path: 'a.ts' }], comments: [{ login: 'dee' }] } })
    const got = await enricher.suggest(rows.filter((one) => one.ref === '!3'))
    expect(got.get('!3')).toMatchObject({ login: 'dee', rule: 'involved' })
    expect(owned).toEqual([])
  })

  test('a ref the host has not read yet is not kept, so the next ask tries again', async () => {
    const asked: string[][] = []
    const enricher = new Enricher({
      detail: async (refs) => (asked.push([...refs]), { rows: [], missing: refs.map((ref) => ({ ref, reason: 'pending' })) }),
      owners: async () => ({ owners: [], committers: [] }),
    })
    const one = rows.filter((r) => r.ref === '!3')
    expect((await enricher.suggest(one)).get('!3')).toBeNull()
    await enricher.suggest(one)
    expect(asked).toHaveLength(2)
  })

  test('at most DETAIL_MOST refs per ask: the request budget', async () => {
    const many = collect(Array.from({ length: DETAIL_MOST + 5 }, (_, i) => row(`!${i + 10}`, { authorLogin: 'ann' })))
    const { enricher, asked } = fakes()
    await enricher.suggest(many)
    expect(asked[0]).toHaveLength(DETAIL_MOST)
    expect(enricher.spent).toEqual({ detail: DETAIL_MOST, owners: DETAIL_MOST })
  })
})

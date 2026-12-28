import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { cleanup, render, screen } from '@testing-library/react'
import { collect } from '@/live/collect.ts'
import { ReferenceRow } from '@/view/reference-row.tsx'
import { row } from '../test/fixtures.ts'
import { runFeature, type Step } from './gherkin.ts'

const head = 'a'.repeat(40)
const prior = 'b'.repeat(40)
const approval = { historyComplete: true, login: 'bo', state: 'approved', reviewedAt: '2026-01-01T00:00:00Z', reviewedSha: prior }
const facts = {
  kind: 'change', url: 'https://github.com/example/repo/pull/7', reviewers: [approval], lastPushAt: '2026-01-02T00:00:00Z',
  headSha: head, pipeline: 'canceled', pipelineSha: head,
}
function show(data: Record<string, unknown>, ref = 'gh#7') {
  const change = collect([row(ref, data)])[0]!
  render(<ReferenceRow row={change} landed={false} selected={false} onPick={() => {}} onToggle={() => {}} />)
}
type World = { data: Record<string, unknown> }
const steps: Step<World>[] = [
  [/^a push after approval and canceled CI$/, w => { w.data = facts }],
  [/^I read the change$/, w => show(w.data)],
  [/^I see the reviewed commit, current head and canceled CI$/, () => {
    expect(document.body.textContent).toContain('New commits since @bo approved · Reviewed bbbbbbbbbb, head now aaaaaaaaaa · CI canceled')
  }],
  [/^I can compare the two commits$/, () => {
    expect(screen.getByText('Changes since review').getAttribute('href')).toBe('https://github.com/example/repo/compare/' + prior + '..' + head)
  }],
]
runFeature<World>(readFileSync(new URL('./review-again.feature', import.meta.url), 'utf8'), () => ({ data: {} }), steps, cleanup)

test('GitLab keeps the subgroup and starts at the change request', () => {
  const url = 'https://gitlab.com/group/sub/project/-/merge_requests/7'
  show({ ...facts, url, reviewers: [{ ...approval, state: 'changes' }] }, '!7')
  expect(document.body.textContent).toContain('@bo asked for changes')
  expect(screen.getByText('Changes since review').getAttribute('href')).toBe(url + '/diffs?start_sha=' + prior)
})

for (const reviewedSha of [undefined, 123, '../bad']) {
  test('unknown review commit gives only the full diff ' + reviewedSha, () => {
    show({ ...facts, reviewers: [{ ...approval, reviewedSha }] })
    expect(document.body.textContent).toContain('Reviewed an unknown commit')
    expect(screen.getByText('All changes').getAttribute('href')).toBe('https://github.com/example/repo/pull/7/files')
  })
}

test('missing head and stale CI do not give a comparison or a passing result', () => {
  show({ ...facts, headSha: undefined, pipeline: 'success' })
  expect(document.body.textContent).toContain('head now an unknown commit · CI unknown')
  expect(screen.queryByText('Changes since review')).toBeNull()
})

for (const patch of [{ state: 'merged' }, { lastPushAt: approval.reviewedAt }, { headSha: prior }, { reviewers: [{ login: 'bo', state: 'requested' }] }]) {
  test('no re-review evidence ' + JSON.stringify(patch), () => {
    show({ ...facts, ...patch })
    expect(document.body.textContent).not.toContain('New commits since')
  })
}

test('GitLab without a reviewed commit links to all changes', () => {
  const url = 'https://gitlab.com/group/project/-/merge_requests/7'
  show({ ...facts, url, reviewers: [{ ...approval, reviewedSha: undefined }] }, '!7')
  expect(screen.getByText('All changes').getAttribute('href')).toBe(url + '/diffs')
})

test('an unrelated URL does not become a comparison link', () => {
  show({ ...facts, url: 'https://github.com/example/repo/issues/7' })
  expect(screen.queryByText('Changes since review')).toBeNull()
  expect(screen.queryByText('All changes')).toBeNull()
})

for (const historyComplete of [false, undefined]) {
  test('partial history qualifies the observed review ' + historyComplete, () => {
    show({ ...facts, reviewers: [{ ...approval, historyComplete, state: 'requested' }] })
    expect(document.body.textContent).toContain('Review history incomplete · New commits since @bo reviewed')
    expect(screen.getByText('Changes since review').getAttribute('href')).toContain(prior + '..' + head)
  })
}

test('GitLab without a known head links to all changes', () => {
  const url = 'https://gitlab.com/group/project/-/merge_requests/7'
  show({ ...facts, url, headSha: undefined }, '!7')
  expect(document.body.textContent).toContain('head now an unknown commit · CI unknown')
  expect(screen.getByText('All changes').getAttribute('href')).toBe(url + '/diffs')
})

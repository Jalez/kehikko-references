import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { asksIn, livesIn, type LiveAsk } from '@/live/live-check.ts'
import { checkLive, placeOf, type RunGit } from '../server/live.ts'

/** Issue #89: whether a change merges right now, asked of git, with the project left as it was. */

let root: string
const git = (at: string, args: string[], date = '2026-08-20T10:00:00Z') =>
  execFileSync('git', ['-c', 'user.name=A', '-c', 'user.email=a@example.org', '-c', 'commit.gpgsign=false', ...args], {
    cwd: join(root, at),
    env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date, GIT_CONFIG_GLOBAL: '/dev/null' },
    stdio: ['ignore', 'pipe', 'ignore'],
  }).toString()
const write = (text: string, file = 'a.txt') => writeFileSync(join(root, 'work', file), text)
const ask = (number: number, more: Partial<LiveAsk> = {}): LiveAsk => ({ ref: `!${number}`, origin: 'gitlab', host: 'gitlab.example', repo: 'group/project', number, base: 'main', ...more })

/** Real git, told that the folder's `origin` (a path here) is the tracker's repository. */
const run: RunGit = (args, cwd, env = {}) => {
  if (args[0] === 'remote') return Promise.resolve({ ok: true, code: 0, out: 'origin\tgit@gitlab.example:group/project.git (fetch)\n' })
  const ran = Bun.spawnSync(['git', ...args], { cwd, env: { ...process.env, ...env } })
  return Promise.resolve({ ok: ran.exitCode === 0, code: ran.exitCode, out: ran.stdout.toString() })
}

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'refs-live-'))
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', join(root, 'remote')])
  execFileSync('git', ['init', '-q', '-b', 'main', join(root, 'work')])
  git('work', ['remote', 'add', 'origin', join(root, 'remote')])
  write('one\n')
  git('work', ['add', '.'])
  git('work', ['commit', '-qm', 'base'])
  git('work', ['push', '-q', 'origin', 'main'])
  /* The project: cloned now, so it has none of what is pushed after. */
  execFileSync('git', ['clone', '-q', join(root, 'remote'), join(root, 'project')])
  git('work', ['checkout', '-qb', 'clean'])
  write('new\n', 'b.txt')
  git('work', ['add', '.'])
  git('work', ['commit', '-qm', 'clean'], '2026-08-21T10:00:00Z')
  git('work', ['checkout', '-qb', 'clash', 'main'])
  write('two\n')
  git('work', ['commit', '-qam', 'clash'], '2026-08-21T11:00:00Z')
  git('work', ['checkout', '-q', 'main'])
  write('three\n')
  git('work', ['commit', '-qam', 'main moves'], '2026-08-22T10:00:00Z')
  git('work', ['push', '-q', 'origin', 'main'])
  /* The target merged into the clean one: a newer commit, and nothing new to review. */
  git('work', ['checkout', '-q', 'clean'])
  git('work', ['merge', '-q', '--no-ff', '-m', 'merge main', 'main'], '2026-08-23T10:00:00Z')
  git('work', ['push', '-q', 'origin', 'clean:refs/merge-requests/1/head', 'clash:refs/merge-requests/2/head'])
})
afterAll(() => rmSync(root, { recursive: true, force: true }))

describe('against the heads the remote has now', () => {
  test('a clean one merges, a clashing one conflicts, each with its newest commits; a missing one says so', async () => {
    const got = await checkLive(join(root, 'project'), [ask(1), ask(2), ask(3), ask(4, { base: 'gone' }), ask(5, { repo: 'other/project' })], run)
    const said = Object.fromEntries([...got].map(([ref, one]) => [ref, one.at === 'unknown' ? one : { ...one, headAt: Date.parse(one.headAt), changedAt: Date.parse(one.changedAt!) }]))
    expect(said).toEqual({
      '!1': { headSha: expect.any(String), baseSha: expect.any(String), at: 'merges', headAt: Date.parse('2026-08-23T10:00:00Z'), changedAt: Date.parse('2026-08-21T10:00:00Z') },
      '!2': { headSha: expect.any(String), baseSha: expect.any(String), at: 'conflicts', headAt: Date.parse('2026-08-21T11:00:00Z'), changedAt: Date.parse('2026-08-21T11:00:00Z') },
      '!3': { at: 'unknown', why: 'its source is gone' },
      '!4': { at: 'unknown', why: 'its source is gone' },
      '!5': { at: 'unknown', why: 'no git remote of this project is other/project' },
    })
  })

  test('the project is left as it was: no ref moved, no object added', async () => {
    const objects = () => readdirSync(join(root, 'project/.git/objects'), { recursive: true }).length
    const before = { refs: git('project', ['for-each-ref']), objects: objects(), files: readdirSync(join(root, 'project/.git')).sort() }
    await checkLive(join(root, 'project'), [ask(1), ask(2)], run)
    expect({ refs: git('project', ['for-each-ref']), objects: objects(), files: readdirSync(join(root, 'project/.git')).sort() }).toEqual(before)
    expect(readFileSync(join(root, 'project/a.txt'), 'utf8')).toBe('one\n')
  })

  test('a remote that does not answer, or no repository at all, is not known', async () => {
    const silent: RunGit = (args, cwd, env) => (args[0] === 'ls-remote' ? Promise.resolve({ ok: false, code: 128, out: '' }) : run(args, cwd, env))
    expect((await checkLive(join(root, 'project'), [ask(1)], silent)).get('!1')).toEqual({ at: 'unknown', why: 'origin did not answer git' })
    const none: RunGit = () => Promise.resolve({ ok: false, code: 128, out: '' })
    expect((await checkLive(root, [ask(1)], none)).get('!1')).toMatchObject({ at: 'unknown' })
  })
})

describe('what crosses to the server and back', () => {
  test('a remote’s address, however it is written', () => {
    for (const address of ['git@gitlab.example:group/project.git', 'https://me@gitlab.example/group/project.git', 'ssh://git@gitlab.example:2222/Group/project/']) {
      expect(placeOf(address)).toBe('gitlab.example/group/project')
    }
    expect(placeOf('/srv/git/project.git')).toBeNull()
  })

  test('what does not read as an ask or an answer is left out', () => {
    expect(asksIn([ask(1), { ...ask(2), number: '2' }, null, { ...ask(3), base: '' }])).toEqual([ask(1)])
    expect(asksIn('x')).toEqual([])
    expect([...livesIn({ '!1': { at: 'merges', headAt: 'x' }, '!2': { at: 'sure' }, '!3': { at: 'unknown' } })]).toEqual([
      ['!1', { at: 'merges', headAt: 'x' }],
      ['!3', { at: 'unknown', why: 'not checked' }],
    ])
  })
})

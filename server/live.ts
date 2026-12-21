import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'

import type { Live, LiveAsk } from '../src/live/live-check.ts'

/**
 * Whether changes merge right now, asked of git in the project's folder (#89).
 *
 * The heads are the remote's own at this moment (`git ls-remote`, one call per remote), and the merge
 * is git's (`git merge-tree`), so nothing is taken from a reading and no tracker's API is spent. Git
 * uses the sign-in the person's own `git fetch` uses; this module holds none, and is never prompted.
 *
 * The project is not touched: commits it lacks and the merge's trees go to a temporary object folder
 * that borrows the project's, removed at the end. No ref, no FETCH_HEAD, no index, no working tree.
 */

export interface Ran {
  ok: boolean
  code: number | null
  out: string
}
export type RunGit = (args: readonly string[], cwd: string, env?: Readonly<Record<string, string>>) => Promise<Ran>

/** How long one git command may take: a fetch over a slow line is the longest. */
const GIT_MS = 20_000
/** How many merges are worked out at once. */
const AT_ONCE = 4

const runGit: RunGit = (args, cwd, env = {}) =>
  new Promise((resolve) => {
    execFile(
      'git',
      args as string[],
      { cwd, timeout: GIT_MS, maxBuffer: 8 << 20, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', SSH_ASKPASS_REQUIRE: 'never', LC_ALL: 'C', ...env } },
      (error, stdout) => resolve({ ok: !error, code: error ? (typeof error.code === 'number' ? error.code : null) : 0, out: String(stdout) }),
    )
  })

/** `host/owner/repo` of a remote's address, lowercase; null for one that is not on a host. */
export function placeOf(address: string): string | null {
  const url = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/]*@)?([^:/]+)(?::\d+)?\/(.+)$/i.exec(address)
  const scp = url ? null : /^(?:[^@/]+@)?([^:/]+):(?!\/)(.+)$/.exec(address)
  const found = url ?? scp
  return found ? `${found[1]}/${found[2]!.replace(/\/+$/, '').replace(/\.git$/, '')}`.toLowerCase() : null
}

/** The remote that is a change's repository: by host and path, else the only one with that path (an ssh alias for the host). */
function remoteFor(ask: LiveAsk, remotes: ReadonlyMap<string, string>): string | null {
  const exact = remotes.get(`${ask.host}/${ask.repo}`.toLowerCase())
  if (exact) return exact
  const path = `/${ask.repo}`.toLowerCase()
  const same = [...remotes].filter(([place]) => place.slice(place.indexOf('/')) === path)
  return same.length === 1 ? same[0]![1] : null
}

const headRef = (ask: LiveAsk) => (ask.origin === 'gitlab' ? `refs/merge-requests/${ask.number}/head` : `refs/pull/${ask.number}/head`)
const baseRef = (ask: LiveAsk) => `refs/heads/${ask.base}`
const SHA = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/

/** Where each change stands now, by ref. Every ask has an answer; one that cannot be told says why. */
export async function checkLive(project: string, asks: readonly LiveAsk[], run: RunGit = runGit): Promise<Map<string, Live>> {
  const out = new Map<string, Live>()
  const unknown = (some: readonly LiveAsk[], why: string) => some.forEach((ask) => out.set(ask.ref, { at: 'unknown', why }))
  if (!asks.length) return out

  const [listed, about] = await Promise.all([run(['remote', '-v'], project), run(['rev-parse', '--is-shallow-repository', '--git-path', 'objects'], project)])
  const [shallow, objects] = about.out.trim().split('\n')
  if (!listed.ok || !about.ok || !objects) return unknown(asks, 'the project’s folder is not a git repository'), out
  if (shallow === 'true') return unknown(asks, 'the project’s folder is a shallow clone'), out

  const remotes = new Map<string, string>()
  for (const line of listed.out.split('\n')) {
    const [name, address, way] = line.split(/\s+/)
    const place = name && address && way === '(fetch)' && !name.startsWith('-') ? placeOf(address) : null
    if (place && !remotes.has(place)) remotes.set(place, name!)
  }
  const byRemote = new Map<string, LiveAsk[]>()
  for (const ask of asks) {
    const remote = remoteFor(ask, remotes)
    if (remote) byRemote.set(remote, [...(byRemote.get(remote) ?? []), ask])
    else unknown([ask], `no git remote of this project is ${ask.repo}`)
  }
  if (!byRemote.size) return out

  const scratch = await mkdtemp(join(tmpdir(), 'kehikot-references-'))
  try {
    const env = { GIT_OBJECT_DIRECTORY: scratch, GIT_ALTERNATE_OBJECT_DIRECTORIES: isAbsolute(objects) ? objects : join(project, objects) }
    await Promise.all([...byRemote].map(([remote, some]) => checkRemote(project, remote, some, run, env, out)))
  } finally {
    await rm(scratch, { recursive: true, force: true }).catch(() => {})
  }
  return out
}

async function checkRemote(project: string, remote: string, asks: readonly LiveAsk[], run: RunGit, env: Readonly<Record<string, string>>, out: Map<string, Live>): Promise<void> {
  const unknown = (ask: LiveAsk, why: string) => void out.set(ask.ref, { at: 'unknown', why })
  const heads = new Map<string, string>()
  const said = await run(['ls-remote', '--', remote, ...new Set(asks.flatMap((ask) => [headRef(ask), baseRef(ask)]))], project)
  if (!said.ok) return asks.forEach((ask) => unknown(ask, `${remote} did not answer git`))
  for (const line of said.out.split('\n')) {
    const [sha, name] = line.split('\t')
    if (sha && name && SHA.test(sha)) heads.set(name, sha)
  }
  const found = asks.flatMap((ask) => {
    const head = heads.get(headRef(ask))
    const base = heads.get(baseRef(ask))
    if (head && base) return [{ ask, head, base }]
    unknown(ask, head ? `its target ${ask.base} is gone` : 'its source is gone')
    return []
  })
  if (!found.length) return

  const shas = [...new Set(found.flatMap((one) => [one.head, one.base]))]
  const missing: string[] = []
  for (const sha of shas) if (!(await run(['cat-file', '-e', `${sha}^{commit}`], project, env)).ok) missing.push(sha)
  /* By sha and with no refmap, so git has no ref of the person's to move to a commit only the scratch folder holds. */
  if (missing.length) {
    await run(['-c', 'gc.auto=0', '-c', 'maintenance.auto=false', 'fetch', '--quiet', '--no-tags', '--no-write-fetch-head', '--no-recurse-submodules', '--refmap=', '--', remote, ...missing], project, env)
  }

  const left = [...found]
  const work = async () => {
    for (let one = left.shift(); one; one = left.shift()) {
      const { ask, head, base } = one
      const [merge, headAt, changed] = await Promise.all([
        run(['merge-tree', '--write-tree', '--name-only', '--no-messages', base, head], project, env),
        run(['show', '-s', '--format=%cI', head], project, env),
        run(['log', '-1', '--no-merges', '--format=%cI', head, '--not', base], project, env),
      ])
      /* 0 merges, 1 conflicts; anything else is git not being able to say. */
      if ((merge.code !== 0 && merge.code !== 1) || !headAt.ok || !headAt.out.trim() || !changed.ok) unknown(ask, 'git could not work out the merge')
      else out.set(ask.ref, { at: merge.code === 0 ? 'merges' : 'conflicts', headSha: head, baseSha: base, headAt: headAt.out.trim(), ...(changed.out.trim() ? { changedAt: changed.out.trim() } : {}) })
    }
  }
  await Promise.all(Array.from({ length: AT_ONCE }, work))
}

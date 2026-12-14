import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { CODEOWNERS_PATHS, ownersFor, parseCodeowners, type OwnerRule } from '../src/live/codeowners.ts'
import type { Hints } from '../src/live/reviewer.ts'
import { SUGGEST_LIMITS, type HintItem } from '../src/live/suggest.ts'

/**
 * The suggested reviewer's last two rungs (Jalez/kehikko#880), read off the
 * project's own checkout: who owns a change's files by its CODEOWNERS, and who
 * made most commits to them. No tracker is asked and no credential is used:
 * `git log` and one file read, in the folder the host vouched for.
 *
 * Only for a change of the repository the checkout IS: its `repo` has to be
 * one of the checkout's remotes, or nothing is said about it (another
 * repository's owners are not this file's). Every `git` is an argv with no
 * shell, its paths given as literal pathspecs after `--`, a timeout and a
 * capped output. Never throws: what cannot be read is not said.
 */

/** How long one `git` may take, and how much it may print. */
const GIT_MS = 4000
const GIT_BYTES = 1024 * 1024
/** Commits read per change: enough to rank people, bounded on a big history. */
const COMMITS = 300
/** The most of a CODEOWNERS file read. */
const CODEOWNERS_BYTES = 256 * 1024
/** Committers kept per change. */
const COMMITTERS = 5

export type Git = (cwd: string, args: string[]) => Promise<string | null>

/** `git` in `cwd`, or null when it failed, timed out or is not there. */
export const git: Git = (cwd, args) =>
  new Promise((resolve) => {
    execFile('git', ['-C', cwd, ...args], { timeout: GIT_MS, maxBuffer: GIT_BYTES, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }, (error, stdout) =>
      resolve(error ? null : stdout),
    )
  })

/** The checkout's CODEOWNERS rules, from the first place a tracker looks that has the file. */
export async function codeownersOf(project: string): Promise<OwnerRule[]> {
  for (const path of CODEOWNERS_PATHS) {
    try {
      const text = await readFile(join(project, path), 'utf8')
      return parseCodeowners(text.slice(0, CODEOWNERS_BYTES))
    } catch {
      /* Not there: the next place. */
    }
  }
  return []
}

/** Whether a remote's URL is this host's repository: `git@host:owner/repo.git`, `https://host/owner/repo`, `ssh://…`. */
export function remoteIs(url: string, host: string | undefined, repo: string): boolean {
  const clean = url.trim().replace(/\.git$/, '').replace(/\/+$/, '')
  const path = /^[\w.-]+@([^:/]+):(.+)$/.exec(clean) ?? /^[a-z+]+:\/\/(?:[^@/]+@)?([^/:]+)(?::\d+)?\/(.+)$/i.exec(clean)
  if (!path) return false
  return (!host || path[1]!.toLowerCase() === host.toLowerCase()) && path[2]!.toLowerCase() === repo.toLowerCase()
}

/** The login a forge's noreply address carries: GitHub's `123+mona@users.noreply.github.com`, GitLab's `12-mona@users.noreply.gitlab.com`. */
export function loginOfEmail(email: string): string | undefined {
  const github = /^(?:\d+\+)?([^@+]+)@users\.noreply\.github\.com$/i.exec(email)
  if (github) return github[1]
  const gitlab = /^\d+-([^@]+)@users\.noreply\.[^@]+$/i.exec(email)
  return gitlab?.[1]
}

/** `git log` lines (`name\0email`) as committers, most commits first, the author left out. */
export function committersOf(log: string, item: Pick<HintItem, 'authorLogin' | 'author'>): NonNullable<Hints['committers']> {
  const same = (a?: string, b?: string) => Boolean(a && b && a.toLowerCase() === b.toLowerCase())
  const by = new Map<string, { name: string; email: string; login?: string; commits: number }>()
  for (const line of log.split('\n')) {
    const [name = '', email = ''] = line.split('\0')
    if (!name && !email) continue
    const key = email.toLowerCase() || name.toLowerCase()
    const login = loginOfEmail(email)
    const author =
      same(login, item.authorLogin) || same(name, item.author) || same(name, item.authorLogin) || same(email.split('@')[0], item.authorLogin)
    if (author) continue
    const was = by.get(key)
    by.set(key, { name: was?.name ?? name, email, ...(login ? { login } : {}), commits: (was?.commits ?? 0) + 1 })
  }
  return [...by.values()].sort((a, b) => b.commits - a.commits).slice(0, COMMITTERS)
}

/** CODEOWNERS and committers for each change of this checkout's own repository, by ref. */
export async function hintsFor(project: string, items: readonly HintItem[], run: Git = git): Promise<Record<string, Hints>> {
  const out: Record<string, Hints> = {}
  if (!items.length) return out
  const remotes = ((await run(project, ['remote', '-v'])) ?? '').split('\n').map((line) => line.split(/\s+/)[1] ?? '').filter(Boolean)
  const ours = (item: HintItem) => !item.repo || remotes.some((url) => remoteIs(url, item.host, item.repo!))
  let rules: OwnerRule[] | null = null
  for (const item of items.slice(0, SUGGEST_LIMITS.perPass)) {
    if (!ours(item)) continue
    const files = item.files.filter((file) => file && !file.includes('\0')).slice(0, SUGGEST_LIMITS.files)
    if (!files.length) continue
    rules ??= await codeownersOf(project)
    const owners = ownersFor(rules, files)
    const log = await run(project, ['log', '--no-merges', '-n', String(COMMITS), '--format=%an%x00%ae', '--', ...files.map((file) => `:(literal)${file}`)])
    const committers = log ? committersOf(log, item) : []
    out[item.ref] = { files: files.length, ...(owners.length ? { owners } : {}), ...(committers.length ? { committers } : {}) }
  }
  return out
}

/** A page's or a tool's list of items, read leniently: anything that is not one is left out. */
export function hintItemsOf(value: unknown): HintItem[] {
  if (!Array.isArray(value)) return []
  const text = (v: unknown, most = 512) => (typeof v === 'string' && v && v.length <= most ? v : undefined)
  return value.slice(0, SUGGEST_LIMITS.perPass).flatMap((one): HintItem[] => {
    if (typeof one !== 'object' || one === null) return []
    const raw = one as Record<string, unknown>
    const ref = text(raw.ref, 128)
    const files = Array.isArray(raw.files) ? raw.files.flatMap((file) => (text(file, 1024) ? [file as string] : [])).slice(0, SUGGEST_LIMITS.files) : []
    if (!ref || !files.length) return []
    const optional = (key: 'repo' | 'host' | 'authorLogin' | 'author') => (text(raw[key], 256) ? { [key]: raw[key] as string } : {})
    return [{ ref, files, ...optional('repo'), ...optional('host'), ...optional('authorLogin'), ...optional('author') }]
  })
}

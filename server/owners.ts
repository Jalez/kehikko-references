import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { isAbsolute, join, normalize } from 'node:path'

import { CODEOWNERS_AT, committersFrom, ownersOf, parseCodeowners } from '../src/live/owners.ts'
import type { Extra } from '../src/live/review.ts'

/**
 * The third and fourth rules of the suggested reviewer, read in the project's own folder
 * (Jalez/kehikko#880): its CODEOWNERS, and `git log` over the files a change touches. Read only:
 * nothing is written, no tracker is asked and no credential is used. The project is one the host
 * holds (`resolveDoorProject`, the caller's job); the files are the tracker's paths, kept inside it.
 */

/** The most files one `git log` names, and the commits it reads back. */
export const FILES_MOST = 50
export const COMMITS_MOST = 400

/** A path the tracker said, as a path inside the project, or null for one that would leave it. */
export function inside(path: string): string | null {
  if (!path || isAbsolute(path) || path.includes('\0')) return null
  const clean = normalize(path)
  return clean.startsWith('..') || clean.startsWith('/') ? null : clean
}

export type Run = (command: string, args: readonly string[], cwd: string) => Promise<string>

const runGit: Run = (command, args, cwd) =>
  new Promise((resolve) => {
    execFile(command, args as string[], { cwd, timeout: 5000, maxBuffer: 1 << 20 }, (error, stdout) => resolve(error ? '' : String(stdout)))
  })

export async function readOwners(project: string, files: readonly string[], author: string | null, run: Run = runGit): Promise<Pick<Extra, 'owners' | 'committers'>> {
  const paths = [...new Set(files.map(inside).filter((one): one is string => one !== null))].slice(0, FILES_MOST)
  if (!paths.length) return { owners: [], committers: [] }
  let rules = null
  for (const at of CODEOWNERS_AT) {
    const text = await readFile(join(project, at), 'utf8').catch(() => null)
    if (text !== null) {
      rules = parseCodeowners(text)
      break
    }
  }
  const log = await run('git', ['log', `-n${COMMITS_MOST}`, '--no-merges', '--format=%ae%x09%an', '--', ...paths], project)
  return { owners: rules ? ownersOf(rules, paths) : [], committers: committersFrom(log, author) }
}

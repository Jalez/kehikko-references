/**
 * The code owners and the committers of the files a change touches (Jalez/kehikko#880), the third
 * and fourth rules of `suggestReviewer`. Pure: the server reads the project's CODEOWNERS and runs
 * `git log` (`server/owners.ts`), and hands the text here. Nothing here asks a tracker anything.
 *
 * CODEOWNERS is GitHub's and GitLab's one format: a pattern and its owners per line, `#` comments,
 * the LAST matching line wins, a line with no owners takes a file back from everybody. GitLab's
 * `[Section]` headings are skipped (their owners would be the section's default, a nuance a
 * suggestion does not need). Patterns are gitignore's: a leading `/` anchors to the root, a
 * trailing `/` is a directory and everything in it, a pattern without a slash matches at any depth,
 * `*` is any run of characters but `/`, `**` is any run at all.
 */

export interface OwnerRule {
  pattern: RegExp
  owners: string[]
}

/** A gitignore-style pattern as a regular expression over a path from the repository's root. */
function patternOf(raw: string): RegExp {
  let pattern = raw
  const anchored = pattern.startsWith('/') || /\/./.test(pattern.replace(/\/$/, ''))
  pattern = pattern.replace(/^\//, '')
  const directory = pattern.endsWith('/')
  pattern = pattern.replace(/\/$/, '')
  let source = ''
  for (let i = 0; i < pattern.length; i += 1) {
    const c = pattern[i]!
    if (c === '*' && pattern[i + 1] === '*') {
      source += '.*'
      i += 1
      if (pattern[i + 1] === '/') i += 1
    } else if (c === '*') source += '[^/]*'
    else if (c === '?') source += '[^/]'
    else source += c.replace(/[.+^${}()|[\]\\]/g, '\\$&')
  }
  const start = anchored ? '^' : '(^|.*/)'
  /* A name matches the file itself, or anything under it as a directory. */
  return new RegExp(`${start}${source}${directory ? '/.*' : '(/.*)?'}$`)
}

/** The rules of a CODEOWNERS file, in its order. */
export function parseCodeowners(text: string): OwnerRule[] {
  const rules: OwnerRule[] = []
  for (const line of text.split(/\r?\n/)) {
    const bare = line.replace(/(^|\s)#.*$/, '').trim()
    if (!bare || bare.startsWith('[') || bare.startsWith('^[')) continue
    const [raw, ...owners] = bare.split(/\s+/)
    if (!raw) continue
    rules.push({ pattern: patternOf(raw), owners: owners.filter((one) => one.startsWith('@') || one.includes('@')) })
  }
  return rules
}

/** The owners of some files, each once, in the order of the files, with the first file each owns. */
export function ownersOf(rules: readonly OwnerRule[], files: readonly string[]): { login: string; path: string }[] {
  const out = new Map<string, string>()
  for (const path of files) {
    let last: OwnerRule | undefined
    for (const rule of rules) if (rule.pattern.test(path)) last = rule
    for (const owner of last?.owners ?? []) if (!out.has(owner)) out.set(owner, path)
  }
  return [...out].map(([login, path]) => ({ login, path }))
}

/** The login a GitHub noreply address says, or null for any other address. */
export function loginOfEmail(email: string): string | null {
  const found = /^(?:\d+\+)?([A-Za-z0-9-]+)@users\.noreply\.github\.com$/i.exec(email.trim())
  return found ? found[1]! : null
}

/**
 * Who committed, counted from `git log --format=%ae%x09%an` lines, most first, without `author`
 * (a login). A committer is named by the login their address says, else by their git name.
 */
export function committersFrom(log: string, author: string | null): { login: string; count: number }[] {
  const counts = new Map<string, number>()
  const skip = author?.replace(/^@/, '').toLowerCase() ?? null
  for (const line of log.split('\n')) {
    const [email = '', name = ''] = line.split('\t')
    const login = loginOfEmail(email) ?? name.trim()
    if (!login || login.toLowerCase() === skip) continue
    counts.set(login, (counts.get(login) ?? 0) + 1)
  }
  return [...counts].map(([login, count]) => ({ login, count })).sort((a, b) => b.count - a.count)
}

/** Where a repository keeps CODEOWNERS, in the order GitHub and GitLab look. */
export const CODEOWNERS_AT = ['.github/CODEOWNERS', 'CODEOWNERS', 'docs/CODEOWNERS', '.gitlab/CODEOWNERS'] as const

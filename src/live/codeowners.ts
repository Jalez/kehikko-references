/**
 * A repository's CODEOWNERS, read as GitHub and GitLab read it, for the third
 * rung of the suggested reviewer (`reviewer.ts`): who owns the files a change
 * touches. Pure: the text comes from the module's server (`server/hints.ts`),
 * which reads the file out of the project's own checkout.
 *
 * - A line is a pattern and its owners: `@login`, `@org/team`, `@group/sub`, or an
 *   email. `#` starts a comment. The LAST matching line wins, on both trackers.
 * - GitLab sections, `[Section]`, `^[Optional]` and `[Section][2] @default`: the
 *   header is not a pattern, and a line under it with no owners takes the
 *   section's default owners. Sections are read as one list (a file is owned by
 *   the last match across them), which is GitHub's rule and close enough to
 *   GitLab's "each section's last match" for a suggestion.
 * - Patterns are gitignore's: `/` at the start, or one in the middle, anchors it
 *   to the root; otherwise it matches at any depth. `*` stays within a folder,
 *   `**` crosses them, a trailing `/` is a folder and everything under it, and a
 *   pattern naming a folder also owns what is inside. `docs/*` owns
 *   `docs/a.md` but not `docs/sub/b.md`, as GitHub documents.
 *
 * Never throws: a line it cannot read is skipped.
 */

export interface OwnerRule {
  pattern: string
  owners: string[]
  test: RegExp
}

/** Where a repository may keep the file, in the order the trackers look. */
export const CODEOWNERS_PATHS = ['.github/CODEOWNERS', 'CODEOWNERS', 'docs/CODEOWNERS', '.gitlab/CODEOWNERS'] as const

const escape = (char: string) => char.replace(/[.+^${}()|[\]\\]/g, '\\$&')

/** A pattern as a regular expression over a path relative to the repository's root, without a leading `/`. */
export function patternRegExp(raw: string): RegExp | null {
  let pattern = raw.replace(/\\ /g, ' ')
  if (!pattern || pattern.startsWith('!')) return null
  const folder = pattern.endsWith('/')
  if (folder) pattern = pattern.slice(0, -1)
  const anchored = pattern.startsWith('/') || pattern.includes('/')
  pattern = pattern.replace(/^\/+/, '')
  if (!pattern) return /^.*$/
  let body = ''
  for (let i = 0; i < pattern.length; i += 1) {
    const char = pattern[i]!
    if (char === '*' && pattern[i + 1] === '*') {
      const slash = pattern[i + 2] === '/'
      body += slash ? '(?:.*/)?' : '.*'
      i += slash ? 2 : 1
    } else if (char === '*') body += '[^/]*'
    else if (char === '?') body += '[^/]'
    else body += escape(char)
  }
  /* A last segment with a `*` in it is that many files, not a folder to descend into (`docs/*`). */
  const last = pattern.split('/').pop() ?? ''
  const tail = folder ? '/.*' : last.includes('*') && !last.includes('**') ? '' : '(?:/.*)?'
  try {
    return new RegExp(`^${anchored ? '' : '(?:.*/)?'}${body}${tail}$`)
  } catch {
    return null
  }
}

/** Every rule of a CODEOWNERS text, in file order. */
export function parseCodeowners(text: string): OwnerRule[] {
  const rules: OwnerRule[] = []
  let defaults: string[] = []
  for (const line of text.split(/\r?\n/)) {
    const bare = line.replace(/(^|\s)#.*$/, '').trim()
    if (!bare) continue
    /* A GitLab section header: `[Name]`, `^[Name]`, `[Name][2]`, with default owners after it. */
    const section = /^\^?\[[^\]]+\](?:\[\d+\])?(.*)$/.exec(bare)
    if (section) {
      defaults = ownersIn(section[1] ?? '')
      continue
    }
    const [pattern = '', ...rest] = bare.split(/(?<!\\)\s+/)
    const test = patternRegExp(pattern)
    if (!test) continue
    const owners = rest.length ? ownersIn(rest.join(' ')) : defaults
    rules.push({ pattern, owners, test })
  }
  return rules
}

/** The owners written on a line: `@login`, `@org/team`, or an email. Anything else is not an owner. */
function ownersIn(text: string): string[] {
  return text
    .split(/\s+/)
    .filter((word) => /^@[\w.-]+(?:\/[\w.-]+)*$/.test(word) || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(word))
}

/** Who owns one path: the owners of the last rule that matches it, or none. */
export function ownersOf(rules: readonly OwnerRule[], path: string): string[] {
  const clean = path.replace(/^\/+/, '')
  for (let i = rules.length - 1; i >= 0; i -= 1) if (rules[i]!.test.test(clean)) return rules[i]!.owners
  return []
}

/** The owners of a change's files, most files owned first, then in the order they were first met. */
export function ownersFor(rules: readonly OwnerRule[], files: readonly string[]): { owner: string; files: number }[] {
  const count = new Map<string, number>()
  for (const file of files) for (const owner of new Set(ownersOf(rules, file))) count.set(owner, (count.get(owner) ?? 0) + 1)
  return [...count].map(([owner, files]) => ({ owner, files })).sort((a, b) => b.files - a.files)
}

import { describe, expect, test } from 'bun:test'

import { committersFrom, loginOfEmail, ownersOf, parseCodeowners } from '@/live/owners.ts'

/** Jalez/kehikko#880: the code owners and the committers of the files a change touches, read locally. */

describe('CODEOWNERS', () => {
  const rules = parseCodeowners(
    [
      '# a comment',
      '*            @everyone',
      '/docs/       @writers',
      '*.ts         @ts-people  @ann',
      'src/server/** @org/backend',
      '[Frontend] @fe-lead',
      'src/view/    @fe',
      '/build.ts',
    ].join('\n'),
  )

  test('the last matching rule wins, with each of its owners and the file', () => {
    expect(ownersOf(rules, ['src/server/api/a.ts'])).toEqual([{ login: '@org/backend', path: 'src/server/api/a.ts' }])
    expect(ownersOf(rules, ['src/live/x.ts'])).toEqual([
      { login: '@ts-people', path: 'src/live/x.ts' },
      { login: '@ann', path: 'src/live/x.ts' },
    ])
  })

  test('an anchored directory, an unanchored one, and a catch-all', () => {
    expect(ownersOf(rules, ['docs/a.md'])[0]!.login).toBe('@writers')
    expect(ownersOf(rules, ['other/docs/a.md'])[0]!.login).toBe('@everyone')
    /* A slash in the middle anchors it too, as gitignore says. */
    expect(ownersOf(rules, ['src/view/x.css'])[0]!.login).toBe('@fe')
    expect(ownersOf(rules, ['app/src/view/x.css'])[0]!.login).toBe('@everyone')
    expect(ownersOf(rules, ['deep/a/b.ts'])[0]!.login).toBe('@ts-people')
  })

  test('a rule with no owners takes the file back from everybody; GitLab section headings are skipped', () => {
    expect(ownersOf(rules, ['build.ts'])).toEqual([])
    expect(rules.some((rule) => rule.owners.includes('@fe-lead'))).toBe(false)
  })

  test('each owner once, in the order of the files', () => {
    expect(ownersOf(rules, ['a.md', 'b.md']).map((o) => o.login)).toEqual(['@everyone'])
  })
})

describe('committers', () => {
  test('a GitHub noreply address says the login; another address keeps the name', () => {
    expect(loginOfEmail('12345+mona@users.noreply.github.com')).toBe('mona')
    expect(loginOfEmail('mona@users.noreply.github.com')).toBe('mona')
    expect(loginOfEmail('mona@example.com')).toBeNull()
  })

  test('counted from git log, most first, the author left out', () => {
    const log = ['1+bo@users.noreply.github.com\tBo', 'x@y.z\tCy Young', '1+bo@users.noreply.github.com\tBo', '2+ann@users.noreply.github.com\tAnn', ''].join('\n')
    expect(committersFrom(log, 'ann')).toEqual([
      { login: 'bo', count: 2 },
      { login: 'Cy Young', count: 1 },
    ])
  })
})

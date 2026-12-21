import { expect, test } from 'bun:test'
import { readFileSync, readdirSync } from 'node:fs'
import { scenariosOf } from './gherkin.ts'

test('each use case maps to one executable scenario or outline and back', () => {
  const docs = readFileSync(new URL('../docs/use-cases.md', import.meta.url), 'utf8')
  const ids = new Set<string>()
  const expected: string[] = []
  const files = readdirSync(import.meta.dir)
  for (const file of files.filter(name => name.endsWith('.feature'))) {
    expect(files).toContain(file.replace(/\.feature$/, '.test.tsx'))
    const text = readFileSync(new URL(file, import.meta.url), 'utf8')
    const { scenarios } = scenariosOf(text)
    expect(scenarios.length).toBeGreaterThan(0)
    for (const match of text.matchAll(/^\s*Scenario(?: Outline)?:\s*(.+)$/gm)) {
      const title = match[1]!
      const id = title.split(' ')[0]!
      expect(id).toMatch(/^UC-\d{3}$/)
      expect(ids.has(id)).toBe(false)
      ids.add(id)
      const cases = scenarios.filter(s => s.name.startsWith(id + ' '))
      expect(cases.length).toBeGreaterThan(0)
      for (const scenario of cases) expect(scenario.steps.length).toBeGreaterThan(0)
      const label = title.slice(id.length + 1).replaceAll('<', '&lt;').replaceAll('>', '&gt;')
      expected.push(`| [${id}](../behaviour/${file}) | ${label} |`)
    }
  }
  const rows = docs.split('\n').filter(line => line.startsWith('| [UC-'))
  expect(rows.sort()).toEqual(expected.sort())
})

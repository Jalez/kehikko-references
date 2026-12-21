import { describe, test } from 'bun:test'

/**
 * Just enough Gherkin to run this module's `.feature` files under `bun test`: `Feature`, `Background`, `Scenario`,
 * `Scenario Outline` with `Examples`, and `Given` / `When` / `Then` / `And` / `But` steps. A step runs the first
 * definition whose pattern matches the whole line, with the pattern's groups as its arguments; a step no definition
 * matches fails its scenario, naming the line.
 */

export type Step<World> = [RegExp, (world: World, ...said: string[]) => unknown]

interface Scenario {
  name: string
  steps: string[]
}

const STEP = /^(Given|When|Then|And|But)\s+(.*)$/

/** The scenarios of a feature's text, outlines spelled out once per example, each with the background first. */
export function scenariosOf(text: string) {
  let feature = ''
  const titles: string[] = []
  let tags: string[] = []
  const background: string[] = []
  const scenarios: Scenario[] = []
  let current: { name: string; steps: string[]; outline: boolean; examples: string[][] } | null = null
  let inBackground = false
  let inExamples = false
  const close = () => {
    if (!current) return
    if (!current.outline) scenarios.push({ name: current.name, steps: [...background, ...current.steps] })
    else {
      const [head, ...rows] = current.examples
      for (const row of rows) {
        const fill = (line: string) => line.replace(/<([^>]+)>/g, (_, key: string) => row[head!.indexOf(key)] ?? `<${key}>`)
        scenarios.push({ name: `${current.name} (${row.join(', ')})`, steps: [...background, ...current.steps.map(fill)] })
      }
    }
    current = null
  }
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    if (line.startsWith('@')) {
      tags.push(...line.split(/\s+/).filter(tag => tag.startsWith('@UC-')))
      continue
    }
    const declaration = line.startsWith('Scenario Outline:') || line.startsWith('Scenario:')
    if (tags.length && !declaration) throw new Error(`Unbound use case: ${tags.join(' ')}`)
    if (line.startsWith('Feature:')) feature = line.slice(8).trim()
    else if (line.startsWith('Background:')) {
      close()
      inBackground = true
    } else if (declaration) {
      close()
      inBackground = false
      inExamples = false
      const outline = line.startsWith('Scenario Outline:')
      const name = line.slice(line.indexOf(':') + 1).trim()
      const id = name.split(' ')[0]!
      if (!/^UC-\d{3}$/.test(id) || tags.length !== 1 || tags[0] !== `@${id}`) {
        throw new Error(`Expected one matching use case tag for "${name}", got ${tags.join(' ') || 'none'}`)
      }
      titles.push(name)
      tags = []
      current = { name, steps: [], outline, examples: [] }
    } else if (line.startsWith('Examples:')) inExamples = true
    else if (line.startsWith('|') && inExamples && current) current.examples.push(line.split('|').slice(1, -1).map((cell) => cell.trim()))
    else if (STEP.test(line)) (inBackground ? background : current?.steps)?.push(line.replace(STEP, '$2'))
  }
  close()
  if (tags.length) throw new Error(`Unbound use case: ${tags.join(' ')}`)
  return { feature, titles, scenarios }
}

/** Run a feature's scenarios as tests, each on a fresh world. */
export function runFeature<World>(text: string, world: () => World, steps: readonly Step<World>[], after?: (world: World) => unknown) {
  const { feature, scenarios } = scenariosOf(text)
  describe(feature, () => {
    for (const scenario of scenarios) {
      test(scenario.name, async () => {
        const here = world()
        try {
          for (const line of scenario.steps) {
            const found = steps.map(([pattern, run]) => [pattern.exec(line), run] as const).find(([match]) => match && match[0] === line)
            if (!found) throw new Error(`No step matches: ${line}`)
            await found[1](here, ...found[0]!.slice(1))
          }
        } finally {
          await after?.(here)
        }
      })
    }
  })
}

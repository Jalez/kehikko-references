import { green, heads } from '../test/fixtures.ts'
import { readFileSync } from 'node:fs'
import { expect } from 'bun:test'
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { MESSAGE, PROTOCOL, footerItemsSchema, footerLayout, LIMITS, type FooterItem } from 'kehikot-module-protocol'
import { mailbox, resetServerStanding } from 'kehikot-module-protocol/client'

import { App } from '@/app.tsx'
import { CHOICE_TICKS, formatCopy, type CopyChoice } from '@/live/copy-choice.ts'
import { listForReview, type DoorDeps } from '../server/mcp.ts'
import { collect } from '@/live/collect.ts'
import { reading, row } from '../test/fixtures.ts'
import { runFeature, type Step } from './gherkin.ts'

/**
 * `copy.feature`, end to end: the whole page, greeted by a stand-in host that draws the footer and carries
 * its copies (protocol 2.40.0) — it writes a run's `copy` to the clipboard in the press, as Kehikot does — and
 * answers the reading and the project's spaces. Without the footer, the page's own Copy menu, by keyboard.
 * The page's own server is a stand-in `fetch`: every change merges, and nobody owns code.
 */

const PROJECT = '/Users/somebody/Projects/harbour'
const URL_OF = (n: string) => `https://gitlab.com/g/p/-/merge_requests/${n}`

interface Change { ref: string; title: string; onTopOf?: string; space?: string; ready?: string; canceled?: boolean; partial?: boolean }

interface World {
  changes: Change[]
  selection: string[]
  said: Record<string, unknown>[]
  texts: string[]
  kept: string | null
  footer: boolean
  width: number | null
  /** Laid out as a host before protocol 2.207.0 does: without the `menu` mark. */
  older?: boolean
  post: (data: unknown) => void
  fetched: typeof fetch
  told: string
}

const quoted = (list: string) => [...list.matchAll(/"([^"]+)"/g)].map((one) => one[1]!)
const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 0)) })
const settleMore = async () => { for (let i = 0; i < 6; i += 1) await settle() }

function world(): World {
  return { changes: [], selection: [], said: [], texts: [], kept: null, footer: true, width: null, post: () => {}, fetched: globalThis.fetch, told: '' }
}

const number = (ref: string) => ref.replace(/^!/, '')

/** A change as the host's reading holds it: open, merge-ready when the scenario says so, stacked when it says so. */
function rowOf(w: World, change: Change): Record<string, unknown> {
  const below = change.onTopOf
  const above = w.changes.filter((one) => one.onTopOf === change.ref).map((one) => one.ref)
  const stack = below || above.length ? { stack: { ...(below ? { below } : {}), ...(above.length ? { above } : {}) } } : {}
  return row(change.ref, {
    ...green,
    kind: 'change',
    title: change.title,
    url: URL_OF(number(change.ref)),
    authorLogin: 'someone',
    baseBranch: 'main',
    lastPushAt: '2026-08-20T10:00:00Z',
    discussions: { resolved: 0, unresolved: 0 },
    ...(change.ready ? { reviewers: [{ login: change.ready, name: 'Simone', state: 'requested', historyComplete: true }] } : { draft: !change.canceled, reviewers: [] }),
    ...(change.canceled ? { pipeline: 'canceled' } : {}),
    ...(change.partial ? { reviewers: [{ login: change.ready, state: 'commented', activeAt: '2026-08-19T10:00:00Z', historyComplete: false }] } : {}),
    ...stack,
  })
}

const spaceNames = (w: World) => [...new Set(w.changes.flatMap((one) => (one.space ? [one.space] : [])))]

function open(w: World) {
  Object.defineProperty(globalThis.navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => void w.texts.push(text) } })
  ;(globalThis as Record<string, unknown>).ClipboardItem = undefined
  /* The page's own server: every change merges as read; nobody owns code. */
  w.fetched = globalThis.fetch
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const path = String(input)
    if (path.includes('/api/live')) {
      const asked = JSON.parse(String(init?.body ?? '{}')) as { changes?: { ref: string }[] }
      const live = Object.fromEntries((asked.changes ?? []).map((one) => [one.ref, { at: 'merges', ...heads, headAt: '2026-08-20T10:00:00Z' }]))
      return new Response(JSON.stringify({ live }), { status: 200 })
    }
    if (path.includes('/api/owners')) return new Response(JSON.stringify({ owners: [], committers: [] }), { status: 200 })
    return new Response('{}', { status: 404 })
  }) as typeof fetch
  const post = (data: unknown) => {
    const event = new MessageEvent('message', { data, origin: 'http://localhost:7777' })
    Object.defineProperty(event, 'source', { value: source })
    window.dispatchEvent(event)
  }
  const answer = (method: string, params: Record<string, unknown>): unknown => {
    if (method === 'tracker.get') {
      const rows = w.changes.map((one) => rowOf(w, one))
      if (Array.isArray(params.refs)) return { rows: rows.filter((one) => (params.refs as string[]).includes(one.ref as string)), missing: [] }
      return reading(rows)
    }
    if (method === 'spaces.tree') return { tree: spaceNames(w).map((name) => ({ id: name.toLowerCase(), name, children: [] })) }
    if (method === 'epics.list') return { epics: spaceNames(w).map((name) => ({ slug: name.toLowerCase(), title: name })) }
    if (method === 'epic.get') return {}
    if (method === 'steps.list') {
      const key = Array.isArray(params.space) ? (params.space as string[]).join('/') : String(params.epic)
      return { steps: [{ refs: w.changes.filter((one) => one.space?.toLowerCase() === key).map((one) => one.ref) }] }
    }
    if (method === 'selection.set') {
      w.selection = [...(params.refs as string[])]
      queueMicrotask(() => void context(w))
      return { refs: w.selection }
    }
    if (method === 'state.set') {
      w.kept = params.state as string
      return {}
    }
    if (method === 'filters.set') return { filters: params.filters }
    return undefined
  }
  const source = {
    postMessage: (message: Record<string, unknown>) => {
      w.said.push(message)
      if (message.type !== MESSAGE.REQUEST) return
      const data = answer(message.method as string, (message.params ?? {}) as Record<string, unknown>)
      if (data !== undefined) queueMicrotask(() => post({ type: MESSAGE.RESPONSE, id: message.id, ok: true, data }))
    },
  }
  w.post = post
  render(<App />)
  act(() =>
    post({
      type: MESSAGE.HELLO,
      protocol: PROTOCOL,
      session: 'test-1',
      context: { epic: null, project: 'harbour', projectPath: PROJECT, theme: 'light', selection: [...w.selection], filters: { scope: 'all' } },
      state: w.kept,
      ...(w.footer ? { footer: true, carries: ['copy', 'open'] } : { footer: false }),
    }),
  )
}

const context = (w: World) =>
  act(() => w.post({ type: MESSAGE.CONTEXT, protocol: PROTOCOL, epic: null, project: 'harbour', projectPath: PROJECT, theme: 'light', selection: [...w.selection], filters: { scope: 'all' } }))

/** The last footer the page declared, as the host reads it. */
function footer(w: World): FooterItem[] {
  const items = (w.said.findLast((message) => message.type === MESSAGE.FOOTER) as { items: unknown } | undefined)?.items ?? []
  const parsed = footerItemsSchema.safeParse(items)
  if (!parsed.success) throw new Error(`The footer does not parse: ${parsed.error.message}`)
  return parsed.data
}
const item = (w: World, id: string) => footer(w).find((one) => one.id === id)
const tickByLabel = (w: World, label: string) => footer(w).find((one) => one.kind === 'toggle' && one.label === label) as Extract<FooterItem, { kind: 'toggle' }> | undefined

/** A press the host sends from the footer; for a run with `copy`, the host writes it first, in the person's click. */
async function press(w: World, id: string, value?: boolean) {
  const target = item(w, id)
  if (!target) throw new Error(`No footer item ${id}: ${footer(w).map((one) => one.id).join(', ')}`)
  let carried: 'copy' | undefined
  if (target.kind === 'run') {
    if (target.disabled) throw new Error(`${id} is disabled: ${target.disabled}`)
    if (target.copy) {
      w.texts.push(target.copy.plain)
      carried = 'copy'
    }
  }
  act(() => w.post({ type: MESSAGE.PRESS, protocol: PROTOCOL, id: `p-${id}-${w.said.length}`, item: id, place: 'footer', ...(value !== undefined ? { value } : {}), ...(carried ? { carried } : {}) }))
  await settleMore()
}

async function waitForCopy(w: World) {
  await waitFor(() => {
    const copy = item(w, 'copy') as Extract<FooterItem, { kind: 'run' }> | undefined
    expect(copy?.copy).toBeDefined()
  })
}

async function setTick(w: World, label: string, on: boolean) {
  const tick = tickByLabel(w, label)
  if (!tick) throw new Error(`No tick "${label}" in the footer`)
  await press(w, tick.id, on)
  expect(tickByLabel(w, label)?.checked).toBe(on)
}

const DOOR = (w: World): DoorDeps => ({
  project: async () => ({ ok: true, path: PROJECT }),
  ask: async (method, params) => {
    if (method === 'tracker.get') return { ok: true, data: reading(w.changes.map((one) => rowOf(w, one))) }
    if (method === 'spaces.tree') return { ok: true, data: { tree: spaceNames(w).map((name) => ({ id: name.toLowerCase(), name, children: [] })) } }
    if (method === 'epics.list') return { ok: true, data: { epics: spaceNames(w).map((name) => ({ slug: name.toLowerCase(), title: name })) } }
    if (method === 'steps.list') {
      const key = Array.isArray(params.space) ? (params.space as string[]).join('/') : String(params.epic)
      return { ok: true, data: { steps: [{ refs: w.changes.filter((one) => one.space?.toLowerCase() === key).map((one) => one.ref) }] } }
    }
    return { ok: true, data: {} }
  },
  owners: async () => ({ owners: [], committers: [] }),
  live: async (_, asks) => new Map(asks.map((one) => [one.ref, { at: 'merges' as const, ...heads, headAt: '2026-08-20T10:00:00Z' }])),
  publish: () => 0,
})

const menuItems = (role: string) => [...document.querySelectorAll<HTMLElement>(`[role="${role}"]`)]
/* A ticked item draws its check as a glyph before the words; the words are what it is called. */
const words = (one: HTMLElement) => one.textContent?.replace(/^✓/, '').trim()

const steps: Step<World>[] = [
  [/^"([^"]+)" has a canceled pipeline$/, (w, ref) => void (w.changes.find(one => one.ref === ref)!.canceled = true)],
  [/^I press Review lists in the footer$/, w => press(w, 'review-lists')],
  [/^I enter "([^"]+)" as the reviewer$/, async (_, name) => {
    fireEvent.change(document.querySelector('input[aria-label="Reviewer"]')!, { target: { value: name } })
    await settleMore()
  }],
  [/^I press "([^"]+)" in the review dialog$/, async (_, label) => {
    const button = [...document.querySelectorAll('dialog button')].find(one => one.textContent === label)
    fireEvent.click(button!)
    await settleMore()
  }],
  [/^the review dialog shows "([^"]+)"$/, (_, text) => expect(document.querySelector('dialog')?.textContent).toContain(text)],
  [/^the review selection is "([^"]+)"$/, (w, ref) => expect(w.selection).toEqual([ref])],
  [/^the project has (.+)$/, (w, list) => {
    const said = quoted(list)
    for (let at = 0; at < said.length; at += 2) w.changes.push({ ref: said[at]!, title: said[at + 1]! })
  }],
  [/^"([^"]+)" is built on "([^"]+)"$/, (w, top, below) => void (w.changes.find((one) => one.ref === top)!.onTopOf = below)],
  [/^"([^"]+)" is in the space "([^"]+)" and "([^"]+)" and "([^"]+)" are in the space "([^"]+)"$/, (w, a, first, b, c, second) => {
    w.changes.find((one) => one.ref === a)!.space = first
    for (const ref of [b, c]) w.changes.find((one) => one.ref === ref)!.space = second
  }],
  [/^"([^"]+)" is ready for review, with "@([^"]+)" as its suggested reviewer$/, (w, ref, login) => void (w.changes.find((one) => one.ref === ref)!.ready = login)],
  [/^Issues & PRs is open in a kehikko whose footer the host draws$/, async (w) => {
    open(w)
    await settleMore()
  }],
  [/^the host does not draw the footer$/, async (w) => {
    cleanup()
    mailbox.forget?.()
    resetServerStanding()
    w.footer = false
    w.said = []
    open(w)
    await settleMore()
  }],
  [/^I have selected (.+)$/, async (w, list) => {
    w.selection = quoted(list)
    context(w)
    await settleMore()
  }],
  [/^the (footer|menu) offers the ticks (.+)$/, async (w, where, list) => {
    if (where === 'footer') {
      await waitFor(() => expect(footer(w).filter((one) => one.kind === 'toggle').map((one) => (one as { label: string }).label)).toEqual(quoted(list)))
    } else {
      expect(menuItems('menuitemcheckbox').map(words)).toEqual(quoted(list))
    }
  }],
  [/^the ticks are under the headings (.+)$/, (w, list) => {
    const groups = [...new Set(footer(w).filter((one) => one.kind === 'toggle').map((one) => (one as { group?: string }).group))]
    expect(groups).toEqual(quoted(list))
  }],
  [/^the footer has one copy button, "Copy"$/, (w) => {
    const runs = footer(w).filter((one) => one.kind === 'run' && /copy/i.test(one.label))
    expect(runs.map((one) => (one as { label: string }).label)).toEqual(['Copy'])
  }],
  [/^no footer item is called (.+)$/, (w, list) => {
    const labels = footer(w).map((one) => ('label' in one ? one.label : ''))
    for (const label of quoted(list)) expect(labels).not.toContain(label)
  }],
  [/^I press Copy in the footer$/, async (w) => {
    await waitForCopy(w)
    w.texts = []
    await press(w, 'copy')
  }],
  [/^I (tick|untick) "([^"]+)" in the footer$/, (w, how, label) => setTick(w, label, how === 'tick')],
  [/^the clipboard holds "([^"]+)"$/, (w, text) => expect(w.texts).toEqual([text])],
  [/^the footer says "([^"]+)"$/, (w, text) => {
    const said = footer(w).flatMap((one) => [('text' in one ? one.text : ''), ('result' in one ? one.result ?? '' : '')])
    expect(said).toContain(text)
  }],
  [/^the container keeps the ticks$/, async (w) => {
    await act(async () => { await new Promise((done) => setTimeout(done, 500)) })
    expect(w.kept).not.toBeNull()
    expect(JSON.parse(w.kept!).c).toBeDefined()
  }],
  [/^Issues & PRs is opened again in that container$/, async (w) => {
    cleanup()
    mailbox.forget?.()
    resetServerStanding()
    w.said = []
    open(w)
    await settleMore()
  }],
  [/^"([^"]+)" is (not )?ticked in the footer$/, async (w, label, not) => {
    await waitFor(() => expect(tickByLabel(w, label)?.checked).toBe(!not))
  }],
  [/^I open the Copy menu with the keyboard$/, async () => {
    const trigger = document.querySelector('[data-copy-menu] button') as HTMLElement
    trigger.focus()
    act(() => void fireEvent.keyDown(trigger, { key: 'Enter' }))
    await waitFor(() => expect(document.querySelector('[role="menu"]')).not.toBeNull())
    await settle()
  }],
  [/^I tick "([^"]+)" in the menu with the keyboard$/, async (_, label) => {
    const tick = menuItems('menuitemcheckbox').find((one) => words(one) === label)!
    tick.focus()
    act(() => void fireEvent.keyDown(tick, { key: ' ' }))
    await settle()
    await waitFor(() => expect(menuItems('menuitemcheckbox').find((one) => words(one) === label)?.getAttribute('aria-checked')).toBe('true'))
  }],
  [/^I choose Copy in the menu with the keyboard$/, async (w) => {
    w.texts = []
    const copy = menuItems('menuitem').find((one) => one.textContent?.trim() === 'Copy')!
    copy.focus()
    act(() => void fireEvent.keyDown(copy, { key: 'Enter' }))
    await settleMore()
  }],
  [/^the footer is (\d+) pixels wide$/, (w, px) => void (w.width = Number(px))],
  [/^every tick and Copy is in the footer's ⋯ menu, the ticks before Copy$/, (w) => {
    const laid = footerLayout(footer(w), w.width)
    const ids = laid.overflow.map((one) => one.id)
    const copyIds = footer(w).filter((one) => one.id === 'copy' || one.id.startsWith('copy-')).map((one) => one.id)
    for (const id of copyIds) expect(ids).toContain(id)
    expect(ids.indexOf('copy')).toBeGreaterThan(Math.max(...copyIds.filter((id) => id !== 'copy').map((id) => ids.indexOf(id))))
    for (const one of laid.overflow) if (one.id.startsWith('copy-')) expect(one.kind).toBe('toggle')
  }],
  [/^a host before protocol 2\.207\.0 lays the footer out at (\d+) pixels$/, (w, px) => void ((w.width = Number(px)), (w.older = true))],
  [/^every tick and Copy is in the footer's row$/, (w) => {
    /* A host before 2.207.0 strips `menu` and lays the items out as any other. */
    const laid = footerLayout(w.older ? footer(w).map((one) => ({ ...one, menu: false }) as FooterItem) : footer(w), w.width)
    const row = [...laid.start, ...laid.center, ...laid.end].map((one) => one.id)
    for (const one of footer(w)) if (one.id === 'copy' || one.id.startsWith('copy-')) expect(row).toContain(one.id)
  }],
  [/^the footer has at most 16 items$/, (w) => expect(footer(w).length).toBeLessThanOrEqual(LIMITS.FOOTER_ITEMS)],
  [/^the agent reads only an earlier comment on "([^"]+)" from partial reviewer history$/, (w, ref) => {
    w.changes.find(one => one.ref === ref)!.partial = true
  }],
  [/^the agent reports incomplete history for "([^"]+)" and no re-reviews$/, (w, ref) => {
    expect(w.told).toContain(ref + ' (review history incomplete)')
    expect(w.told).not.toContain('To review again')
  }],
  [/^an agent asks for the list for review$/, async (w) => {
    w.told = await listForReview({ project: PROJECT }, DOOR(w))
  }],
  [/^the agent's list is what Copy makes with (.+) ticked$/, (w, list) => {
    const on = new Set(quoted(list))
    const choice = Object.fromEntries(CHOICE_TICKS.map((tick) => [tick.key, on.has(tick.label)])) as unknown as CopyChoice
    expect(choice.ready && choice.bySpace && choice.links && choice.reviewer).toBe(true)
    const rows = collect(w.changes.filter((one) => one.ready).map((one) => rowOf(w, one))).map((one) => ({ ...one, suggested: { login: w.changes.find((c) => c.ref === one.ref)!.ready!, rule: 'assigned' as const, said: 'assigned' } }))
    const spaces = { open: null, epics: spaceNames(w).map((name) => ({ slug: name.toLowerCase(), title: name, refs: w.changes.filter((one) => one.space === name).map((one) => one.ref), parts: [] })) }
    expect(w.told.startsWith(formatCopy(rows, choice, { spaces }).plain)).toBe(true)
  }],
]

/** A step with a doc string after it is the clipboard's whole text. */
function withDocStrings(text: string): { text: string; docs: Map<number, string> } {
  const lines = text.split('\n')
  const out: string[] = []
  const docs = new Map<number, string>()
  for (let at = 0; at < lines.length; at += 1) {
    const line = lines[at]!
    if (line.trim() === '"""') {
      const indent = line.indexOf('"""')
      const body: string[] = []
      for (at += 1; lines[at]!.trim() !== '"""'; at += 1) body.push(lines[at]!.slice(indent))
      const key = docs.size
      docs.set(key, body.join('\n'))
      out[out.length - 1] = `${out[out.length - 1]!.replace(/the clipboard holds$/, `the clipboard holds doc ${key}`)}`
      continue
    }
    out.push(line)
  }
  return { text: out.join('\n'), docs }
}

const { text, docs } = withDocStrings(readFileSync(new URL('./copy.feature', import.meta.url), 'utf8'))
steps.unshift([/^the clipboard holds doc (\d+)$/, async (w, key) => {
  await waitFor(() => expect(w.texts).toHaveLength(1))
  /* A stack's tree keeps its prefix in no-break spaces and ends its lines in a hard break: two spaces a feature file cannot show. */
  const shown = (text: string) => text.replace(/\u00a0/g, ' ').replace(/ +$/gm, '')
  expect(shown(w.texts[0]!)).toBe(shown(docs.get(Number(key))!))
}])

runFeature(text, world, steps, (w) => {
  cleanup()
  mailbox.forget?.()
  resetServerStanding()
  globalThis.fetch = w.fetched
})

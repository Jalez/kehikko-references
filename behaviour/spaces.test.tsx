import { readFileSync } from 'node:fs'
import { expect } from 'bun:test'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { MESSAGE, PROTOCOL } from 'kehikot-module-protocol'
import { mailbox, resetServerStanding } from 'kehikot-module-protocol/client'

import { App } from '@/app.tsx'
import { reading, row } from '../test/fixtures.ts'
import { runFeature, type Step } from './gherkin.ts'

/**
 * `spaces.feature`, end to end: the whole page, greeted by a stand-in host that answers the tracker reading, the
 * project's tree of spaces (`spaces.tree`), its epics and what each space names (`steps.list`), the way Kehikot does.
 */

const PROJECT = '/Users/somebody/Projects/harbour'
const SEP = ' › '
const idOf = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-')

interface Node { id: string; name: string; children: Node[] }

interface World {
  tree: Node[]
  names: Map<string, string[]>
  refs: string[]
  said: Record<string, unknown>[]
  kept: string | null
  width: number
  observers: Set<(width: number) => void>
  texts: string[]
  restore: (() => void)[]
}

const quoted = (list: string) => [...list.matchAll(/"([^"]+)"/g)].map((one) => one[1]!)

function world(): World {
  const w: World = { tree: [], names: new Map(), refs: [], said: [], kept: null, width: 1200, observers: new Set(), texts: [], restore: [] }
  /* happy-dom lays nothing out: the list is as wide as the scenario says. */
  const had = (globalThis as { ResizeObserver?: unknown }).ResizeObserver
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
    constructor(private readonly told: (entries: { contentRect: { width: number } }[]) => void) {}
    private readonly take = (width: number) => this.told([{ contentRect: { width } }])
    observe() { w.observers.add(this.take) }
    disconnect() { w.observers.delete(this.take) }
  }
  const box = HTMLElement.prototype.getBoundingClientRect
  HTMLElement.prototype.getBoundingClientRect = function () { return { width: w.width, height: 20, top: 0, left: 0, right: w.width, bottom: 20, x: 0, y: 0, toJSON() {} } as DOMRect }
  w.restore.push(() => {
    ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = had
    HTMLElement.prototype.getBoundingClientRect = box
  })
  return w
}

const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 0)) })

const pathOf = (w: World, label: string) => label.split(SEP).map(idOf).join('/')

/** The stand-in host: posts as Kehikot does, answers at once what it holds. */
function host(w: World) {
  const post = (data: unknown) => {
    const event = new MessageEvent('message', { data, origin: 'http://localhost:7777' })
    Object.defineProperty(event, 'source', { value: source })
    window.dispatchEvent(event)
  }
  const answer = (method: string, params: Record<string, unknown>): unknown => {
    if (method === 'tracker.get') {
      return reading(w.refs.map((ref, at) => row(ref, { updatedAt: `2026-08-2${at}T10:00:00Z` })))
    }
    if (method === 'spaces.tree') return { tree: w.tree }
    if (method === 'epics.list') return { epics: w.tree.map((node) => ({ slug: node.id, title: node.name })) }
    if (method === 'epic.get') return {}
    if (method === 'steps.list') {
      const key = Array.isArray(params.space) ? (params.space as string[]).join('/') : String(params.epic)
      return { steps: [{ refs: w.names.get(key) ?? [] }] }
    }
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
  return { post }
}

async function open(w: World) {
  Object.defineProperty(globalThis.navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => void w.texts.push(text) } })
  ;(globalThis as Record<string, unknown>).ClipboardItem = undefined
  const { post } = host(w)
  render(<App />)
  act(() =>
    post({
      type: MESSAGE.HELLO,
      protocol: PROTOCOL,
      session: 'test-1',
      context: { epic: null, project: 'harbour', projectPath: PROJECT, theme: 'light', selection: [], filters: { scope: 'all' } },
      state: w.kept,
    }),
  )
  for (let i = 0; i < 4; i += 1) await settle()
  ;(w as World & { post?: typeof post }).post = post
}

const press = (w: World, item: string, value: string | boolean) =>
  act(() => (w as World & { post: (data: unknown) => void }).post({ type: MESSAGE.PRESS, protocol: PROTOCOL, id: `p-${item}-${value}`, item, value }))

const lastHeader = (w: World) =>
  (w.said.findLast((message) => message.type === MESSAGE.HEADER) as { items: Record<string, unknown>[] }).items

const headings = () => [...document.querySelectorAll('[data-space-heading]')]
const headingOf = (title: string) => headings().find((one) => one.getAttribute('data-space-heading') === title)
const refsShown = () => [...document.querySelectorAll('li[data-ref]')].map((li) => li.getAttribute('data-ref'))

const steps: Step<World>[] = [
  [/^the project's spaces are (.+)$/, (w, list) => {
    for (const label of quoted(list)) {
      const names = label.split(SEP)
      let level = w.tree
      for (const name of names) {
        let node = level.find((one) => one.name === name)
        if (!node) level.push((node = { id: idOf(name), name, children: [] }))
        level = node.children
      }
    }
  }],
  [/^"([^"]+)" names "([^"]+)"$/, (w, space, ref) => {
    const key = pathOf(w, space)
    w.names.set(key, [...(w.names.get(key) ?? []), ref])
    w.refs.push(ref)
  }],
  [/^"([^"]+)" is in no space$/, (w, ref) => void w.refs.push(ref)],
  [/^Issues & PRs is open in a kehikko$/, (w) => open(w)],
  [/^the list is (\d+) px wide$/, async (w, px) => {
    w.width = Number(px)
    act(() => { for (const take of w.observers) take(w.width) })
    await settle()
  }],
  [/^I choose "([^"]+)" under Sort by$/, async (w, label) => {
    const order = lastHeader(w).find((item) => item.id === 'order') as { options: { id: string; label: string }[] }
    press(w, 'order', order.options.find((option) => option.label === label)!.id)
    await settle()
  }],
  [/^I turn on "Group by space"$/, async (w) => {
    press(w, 'group', true)
    await settle()
  }],
  [/^the container is opened again with what it kept$/, async (w) => {
    await act(async () => { await new Promise((done) => setTimeout(done, 450)) })
    const kept = w.said.filter((message) => message.type === MESSAGE.REQUEST && message.method === 'state.set').at(-1) as { params: { state: string } }
    expect(kept).toBeTruthy()
    w.kept = kept.params.state
    cleanup()
    mailbox.forget?.()
    resetServerStanding()
    w.said = []
    await open(w)
  }],
  [/^I tick "By space" in the Copy menu and copy$/, async () => {
    const trigger = document.querySelector('[data-copy-menu] button') as HTMLElement
    trigger.focus()
    act(() => void fireEvent.keyDown(trigger, { key: 'Enter' }))
    await settle()
    const tick = document.querySelector('[data-tick="bySpace"]') as HTMLElement
    act(() => void fireEvent.keyDown(tick, { key: ' ' }))
    await settle()
    const copy = document.querySelector('[role="menuitem"][data-item="copy"]') as HTMLElement
    act(() => void fireEvent.keyDown(copy, { key: 'Enter' }))
    for (let i = 0; i < 4; i += 1) await settle()
  }],
  [/^the row "([^"]+)" says its space is "([^"]+)"$/, (_, ref, text) => {
    expect(document.querySelector(`li[data-ref="${ref}"] [data-cell="space"]`)?.textContent).toBe(text)
  }],
  [/^the row "([^"]+)" tells "([^"]+)" on hover$/, (_, ref, text) => {
    expect(document.querySelector(`li[data-ref="${ref}"] [data-cell="space"]`)?.getAttribute('title')).toBe(text)
  }],
  [/^the rows are (.+) in that order$/, (_, list) => expect(refsShown()).toEqual(quoted(list))],
  [/^the headings are (.+) in that order$/, (_, list) => expect(headings().map((one) => one.getAttribute('data-space-heading'))).toEqual(quoted(list))],
  [/^under the heading "([^"]+)" is "([^"]+)"$/, (_, title, ref) => {
    const under: string[] = []
    for (let at = headingOf(title)?.nextElementSibling; at && !at.hasAttribute('data-space-heading'); at = at.nextElementSibling) under.push(at.getAttribute('data-ref') ?? '')
    expect(under).toContain(ref)
  }],
  [/^no row has a Space column$/, () => expect(document.querySelectorAll('[data-cell="space"]')).toHaveLength(0)],
  [/^the heading "([^"]+)" reads "([^"]+)"$/, (_, title, text) => {
    const cell = headingOf(title)?.querySelector('[role="rowheader"]')
    expect(cell?.textContent).toBe(text)
    expect(cell?.getAttribute('title')).toBe(title)
  }],
  [/^Sort by is on "([^"]+)"$/, (w, label) => {
    const order = lastHeader(w).find((item) => item.id === 'order') as { value: string; options: { id: string; label: string }[] }
    expect(order.options.find((option) => option.id === order.value)?.label).toBe(label)
  }],
  [/^"Group by space" is on$/, (w) => expect(lastHeader(w).find((item) => item.id === 'group')).toMatchObject({ kind: 'toggle', checked: true })],
  [/^the copy has the headings (.+) in that order$/, (w, list) => {
    expect(w.texts).toHaveLength(1)
    expect(w.texts[0]!.split('\n').filter((line) => line.startsWith('### ')).map((line) => line.slice(4))).toEqual(quoted(list))
  }],
]

runFeature(readFileSync(new URL('./spaces.feature', import.meta.url), 'utf8'), world, steps, (w) => {
  cleanup()
  mailbox.forget?.()
  resetServerStanding()
  for (const undo of w.restore) undo()
})

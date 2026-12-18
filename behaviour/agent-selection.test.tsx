import { readFileSync } from 'node:fs'
import { expect } from 'bun:test'
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { MESSAGE, PROTOCOL } from 'kehikot-module-protocol'
import { mailbox, resetServerStanding } from 'kehikot-module-protocol/client'

import { App } from '@/app.tsx'
import { PICKS } from '@/wire/picks.ts'
import { selectReferences, type DoorDeps } from '../server/mcp.ts'
import { reading, row } from '../test/fixtures.ts'
import { runFeature, type Step } from './gherkin.ts'

/**
 * `agent-selection.feature`, end to end (Jalez/kehikko#1107): the whole page, greeted by a stand-in
 * host that answers the reading and makes a `selection.set` the selection, as Kehikot does; and the
 * door's own `select_references`, whose pick reaches the page over the module's event stream — a
 * stand-in `EventSource` that the door's `publish` writes to, as `server/picks.ts` does.
 */

const PROJECT = '/Users/somebody/Projects/lighthouse'

class Stream {
  static open = new Set<Stream>()
  readyState = 1
  onopen: (() => void) | null = null
  onmessage: ((message: { data: unknown }) => void) | null = null
  onerror: (() => void) | null = null
  constructor(readonly url: string) {
    Stream.open.add(this)
  }
  addEventListener() {}
  close() {
    this.readyState = 2
    Stream.open.delete(this)
  }
}

interface World {
  refs: string[]
  selection: string[]
  said: Record<string, unknown>[]
  texts: string[]
  told: string | null
  refused: string | null
  post: (data: unknown) => void
}

const quoted = (list: string) => [...list.matchAll(/"([^"]+)"/g)].map((one) => one[1]!)

function world(): World {
  PICKS.EventSource = Stream as unknown as typeof EventSource
  return { refs: [], selection: [], said: [], texts: [], told: null, refused: null, post: () => {} }
}

const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 0)) })

/** The context Kehikot sends after anything about the canvas changes. */
const context = (w: World) =>
  act(() => w.post({ type: MESSAGE.CONTEXT, protocol: PROTOCOL, epic: null, project: 'lighthouse', projectPath: PROJECT, theme: 'light', selection: [...w.selection], filters: { scope: 'all' } }))

async function open(w: World) {
  Object.defineProperty(globalThis.navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => void w.texts.push(text) } })
  ;(globalThis as Record<string, unknown>).ClipboardItem = undefined
  const post = (data: unknown) => {
    const event = new MessageEvent('message', { data, origin: 'http://localhost:7777' })
    Object.defineProperty(event, 'source', { value: source })
    window.dispatchEvent(event)
  }
  const answer = (method: string, params: Record<string, unknown>): unknown => {
    if (method === 'tracker.get') return reading(w.refs.map((ref) => row(ref)))
    if (method === 'selection.set') {
      w.selection = [...(params.refs as string[])]
      queueMicrotask(() => void context(w))
      return { refs: w.selection }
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
      context: { epic: null, project: 'lighthouse', projectPath: PROJECT, theme: 'light', selection: [...w.selection], filters: { scope: 'all' } },
      state: null,
    }),
  )
  for (let i = 0; i < 4; i += 1) await settle()
}

/** The door as an agent calls it, reaching the host's reading and the open pages' streams. */
function door(w: World): DoorDeps {
  return {
    project: async () => ({ ok: true, path: PROJECT }),
    ask: async (method, params) => {
      if (method !== 'tracker.get') return { ok: true, data: {} }
      if (Array.isArray(params.refs)) {
        const refs = params.refs as string[]
        return { ok: true, data: { rows: [], missing: refs.filter((ref) => ref.startsWith('!')).map((ref) => ({ ref, reason: 'not-found' })) } }
      }
      return { ok: true, data: reading(w.refs.map((ref) => row(ref))) }
    },
    owners: async () => ({ owners: [], committers: [] }),
    live: async () => new Map(),
    publish: (project, pick) => {
      const heard = [...Stream.open].filter((one) => one.url.includes(`project=${encodeURIComponent(project)}`))
      for (const one of heard) one.onmessage?.({ data: JSON.stringify(pick) })
      return heard.length
    },
  }
}

async function agentSelects(w: World, refs: string[]) {
  w.told = null
  w.refused = null
  try {
    w.told = await selectReferences({ project: PROJECT, refs }, door(w))
  } catch (error) {
    w.refused = (error as Error).message
  }
  for (let i = 0; i < 3; i += 1) await settle()
}

const ticked = () => [...document.querySelectorAll('li[data-ref][data-selected="true"]')].map((li) => li.getAttribute('data-ref'))

const steps: Step<World>[] = [
  [/^the project has (.+)$/, (w, list) => void w.refs.push(...quoted(list))],
  [/^Issues & PRs is open in a kehikko$/, (w) => open(w)],
  [/^Issues & PRs is closed$/, () => void cleanup()],
  [/^I have selected "([^"]+)"$/, async (w, ref) => {
    w.selection = [ref]
    context(w)
    await settle()
  }],
  [/^an agent selects (".+)$/, (w, list) => agentSelects(w, quoted(list))],
  [/^an agent selects (\d+) references$/, (w, n) => agentSelects(w, Array.from({ length: Number(n) }, (_, at) => `gh#${at + 1}`))],
  [/^an agent selects nothing$/, (w) => agentSelects(w, [])],
  [/^I choose "([^"]+)" in the selection menu$/, async (_, label) => {
    const trigger = document.querySelector('[data-selection-menu] button') as HTMLElement
    trigger.focus()
    act(() => void fireEvent.keyDown(trigger, { key: 'Enter' }))
    await waitFor(() => expect(document.querySelector('[role="menu"]')).not.toBeNull())
    await settle()
    const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((one) => one.textContent === label)!
    act(() => item.click())
    await settle()
    await settle()
  }],
  [/^I tick "([^"]+)"$/, async (_, ref) => {
    act(() => (document.querySelector(`li[data-ref="${ref}"] [data-slot="checkbox"]`) as HTMLElement).click())
    await settle()
    await settle()
  }],
  [/^I copy the selection$/, async () => {
    act(() => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', metaKey: true, bubbles: true })))
    await settle()
    await settle()
  }],
  [/^the selection is (.+)$/, (w, list) => expect(w.selection).toEqual(quoted(list))],
  [/^nothing is selected$/, (w) => {
    expect(w.selection).toEqual([])
    expect(ticked()).toEqual([])
  }],
  [/^the rows (.+) are ticked$/, (_, list) => expect(ticked()).toEqual(quoted(list))],
  [/^the agent is told "([^"]+)"$/, (w, text) => {
    expect(w.refused).toBeNull()
    expect(w.told).toContain(text)
  }],
  [/^the agent is refused with "([^"]+)"$/, (w, text) => {
    expect(w.told).toBeNull()
    expect(w.refused).toContain(text)
  }],
  [/^the copy holds (.+) and nothing else$/, (w, list) => {
    expect(w.texts).toHaveLength(1)
    for (const ref of quoted(list)) expect(w.texts[0]).toContain(ref)
    for (const ref of w.refs.filter((one) => !quoted(list).includes(one))) expect(w.texts[0]).not.toContain(ref)
  }],
]

runFeature(readFileSync(new URL('./agent-selection.feature', import.meta.url), 'utf8'), world, steps, () => {
  cleanup()
  mailbox.forget?.()
  resetServerStanding()
  Stream.open.clear()
  PICKS.EventSource = undefined
})

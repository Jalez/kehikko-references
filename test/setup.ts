/* The shared test preload (protocol 2.104.0): the running app's environment never reaches a test. */
import 'kehikot-module-protocol/testing/setup'

import { afterEach } from 'bun:test'
import { GlobalRegistrator } from '@happy-dom/global-registrator'

/**
 * No test reaches the network.
 *
 * A test pressed an ordinary `target="_blank"` link to a GitLab pipeline, and
 * happy-dom did what a browser does: opened a page and fetched
 * `https://gitlab.com/...`, which printed `403 (Forbidden)` in every run. So
 * there are three locks:
 *
 * - happy-dom follows no link and opens no page (`navigation`). A press on a
 *   link is still a press and its default is still observable; nothing loads.
 * - Every request happy-dom would send (fetch, XMLHttpRequest, a script, an
 *   image) goes through `interceptor`, which sends none off this machine: it
 *   answers 599 and records the address.
 * - `fetch` itself, whichever one is global, does the same.
 *
 * A recorded request fails the test that made it, when it ends, naming the
 * address. Loopback is allowed: a test may stand up its own server.
 */
const reached: string[] = []

function local(address: string): boolean {
  try {
    const { protocol, hostname } = new URL(address)
    if (protocol === 'data:' || protocol === 'blob:' || protocol === 'about:') return true
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname === '::1'
  } catch {
    return true
  }
}

const REFUSED = 'A test may not reach the network'

/**
 * A document, for the tests that render one.
 *
 * Registered globally rather than per-file because half the value of these
 * tests is that they run the real components — the words on screen are the
 * thing being asserted, and a fake renderer would let a component say something
 * different from what it says in a browser.
 */
GlobalRegistrator.register({
  settings: {
    navigation: {
      disableMainFrameNavigation: true,
      disableChildFrameNavigation: true,
      disableChildPageNavigation: true,
    },
    fetch: {
      interceptor: {
        beforeAsyncRequest: async ({ request, window }) => {
          if (local(request.url)) return undefined
          reached.push(request.url)
          return new window.Response('', { status: 599, statusText: REFUSED })
        },
        beforeSyncRequest: ({ request }) => {
          if (local(request.url)) return undefined
          reached.push(request.url)
          return { status: 599, statusText: REFUSED, ok: false, url: request.url, redirected: false, headers: new globalThis.Headers(), body: Buffer.from('') } as never
        },
      },
    },
  },
})

const fetched = globalThis.fetch
globalThis.fetch = Object.assign(
  (input: string | URL | Request, init?: RequestInit) => {
    const address = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (local(address)) return fetched(input, init)
    reached.push(address)
    return Promise.resolve(new Response('', { status: 599, statusText: REFUSED }))
  },
  fetched,
) as typeof fetch

afterEach(() => {
  if (!reached.length) return
  const said = [...new Set(reached.splice(0))].join(', ')
  throw new Error(`This test reached the network: ${said}. Stub the request; no test talks to a forge.`)
})

/* A blip is not an outage (protocol 2.183.0): the page asks again quietly and says down only after 10 s. These tests
   are about what the page shows once its server IS down, so here it is down at the first failure; the quiet retries
   are the protocol's own to test. */
/* Imported here, after the DOM above is registered: a static import is hoisted above it. */
const { standingRules } = await import('kehikot-module-protocol/client')
standingRules({ retries: [], downAfterMs: 0 })

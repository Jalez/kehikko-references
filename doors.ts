import { establishBuild, resolveDoorProject, type HostHasProjectOptions, type Reply } from 'kehikot-module-protocol/serve'

import { ID, MANIFEST, VERSION } from './manifest.ts'
import { hintItemsOf, hintsFor, git, type Git } from './server/hints.ts'
import { LIST_FOR_REVIEW, listForReview, reviewTool } from './server/review.ts'

/**
 * Every door this app answers on that is not the page itself.
 *
 * ## Why this is a file of functions rather than a server
 *
 * A module is ONE ORIGIN or it is nothing. The protocol refuses a manifest whose
 * `entry` points anywhere but the origin that served the manifest, and it is
 * right to — a program that could name somebody else's page would be a program
 * that could have the host frame somebody else. The page is Vite's, because a
 * `dist/` served off disk has cost this codebase whole afternoons of a stale
 * page answering 200 with every symptom of a working app and none of the
 * changes. So the manifest and the health check have to be Vite's too:
 * middleware in front of the same server, not a second process on a second
 * port however much tidier that would look.
 *
 * Hence: no listener here. `answer()` takes a method, a path and a query and
 * returns a status and a document, and the protocol's `doors()` — named in
 * `vite.config.ts` — is what adapts a node request to it. See
 * `test/doors.test.ts`.
 *
 * ## No ticket
 *
 * A ticket fences writes, and this app has no door that writes. Beside the
 * health check it answers two reads (Jalez/kehikko#880): `/mcp`, whose one tool
 * `list_for_review` asks the host from this server, and `/api/review-hints`,
 * which the page asks for CODEOWNERS and commit history of the changes it shows
 * — read off the project's checkout, for a project the host vouches for. The
 * protocol's doors refuse a page on another origin for both. So the page is
 * printed without a ticket.
 *
 * ## The door that is gone
 *
 * `/api/references` ran `gh` under this machine's login, in a project folder
 * the page named, and kept what it read in
 * `<project>/.kehikot/references/tracker.json`. It saw GitHub and nothing else,
 * and it was a second reader of trackers the host already reads (issue #4). The
 * rows come from the host's shared reading now — `tracker.get`, asked over the
 * bridge in `src/live/ask.ts` — so this app spends no credential, starts no
 * subprocess and writes nothing beside the project. A `tracker.json` an older
 * version left there is read by nothing; `rm -rf .kehikot/references` is a
 * complete answer to it.
 */

/**
 * What this process is built from, established once so it is one identity for
 * the life of the process. `doors()` says it in the manifest, in the health
 * check's answer, in the page, and as a stamp on every answer — which is how a
 * page tells that the server answering it is no longer the one that served it.
 */
export const BUILD = establishBuild({ version: VERSION, dir: import.meta.dirname })

/**
 * The doors this app answers on are `doors()` from the protocol, served by the
 * one process that serves the page: the manifest at its well-known path, the
 * page (generated, with this process's build printed into it, `no-store`,
 * `frame-ancestors`) at `/`, and the health check through `answer` in
 * `doors.ts`. See the protocol's docs/module-plumbing.md.
 *
 * A module is ONE ORIGIN or it is nothing: the protocol refuses a manifest
 * whose `entry` points anywhere but the origin that served the manifest. So the
 * manifest, the health check and the page cannot be split across two processes
 * on two ports, however tidy that would be.
 *
 * ## Who may frame this page, and the stub host
 *
 * This module declares storage, so a host frames it WITH `allow-same-origin`
 * and it keeps its real origin. Having an origin is what makes
 * `frame-ancestors` mean something: without it any page anywhere could frame
 * this one. `doors()` sends the header from `frameAncestors()` — whoever runs
 * this decides, through `KEHIKOT_ORIGINS`, and the default is every address a
 * host in this workspace actually serves on.
 *
 * `127.0.0.1:7821` is added to whatever that says, and it is the stub host in
 * `dev/stub-host.ts`. That was not planned: the first time this page was
 * measured in a browser after the header was added, the frame did not load at
 * all and the probe reported "no module frame" at every width, with nothing in
 * any log — because a refused frame is refused by the browser and this app
 * never hears about it. A development harness that silently stops working the
 * moment somebody adds a security header is a harness people stop trusting, so
 * the one loopback port it runs on is named, as `ancestors` on `doors()`.
 */
export const STUB_HOST = 'http://127.0.0.1:7821'

/** `/health` beside the protocol's own three: see `answer` in `doors.ts`. */
export const ours = (path: string) => path === '/healthz' || path === '/health' || path === '/mcp' || path.startsWith('/api/')

export type { Reply }

/**
 * What this app answers, for one request.
 *
 * `null` means "not one of ours", and the caller passes the request on to Vite —
 * which is how the page, its modules and the hot-reload socket all keep working
 * through the same middleware stack.
 */
/** How the doors ask the host and run `git`. Tests replace both. */
export const DEPS: { options: HostHasProjectOptions; git: Git; waitMs?: number } = { options: {}, git }

interface Rpc {
  id?: number | string
  method?: string
  params?: { name?: string; arguments?: Record<string, unknown> }
}

/** The MCP door: one read-only tool. A refusal is an answer the agent reads (`isError`), not a transport failure. */
async function mcp(rpc: Rpc, query: URLSearchParams): Promise<Reply> {
  const reply = (result: unknown): Reply => ({ status: 200, body: { jsonrpc: '2.0', id: rpc.id ?? null, result } })
  if (rpc.method === 'initialize') {
    return reply({ protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: ID, version: VERSION }, instructions: MANIFEST.mcp?.about ?? '' })
  }
  if (typeof rpc.method === 'string' && rpc.method.startsWith('notifications/')) return { status: 202, body: null }
  if (rpc.method === 'tools/list') return reply({ tools: [reviewTool()] })
  if (rpc.method === 'tools/call') {
    const name = String(rpc.params?.name ?? '')
    if (name !== LIST_FOR_REVIEW) return reply({ content: [{ type: 'text', text: `There is no tool "${name.slice(0, 60)}" here. This door has ${LIST_FOR_REVIEW}.` }], isError: true })
    try {
      const said = await listForReview(rpc.params?.arguments ?? {}, query, { module: ID, ...DEPS })
      return reply({ content: [...(said.markdown ? [{ type: 'text', text: said.markdown }] : []), { type: 'text', text: said.note }] })
    } catch (error) {
      return reply({ content: [{ type: 'text', text: error instanceof Error ? error.message : String(error) }], isError: true })
    }
  }
  return { status: 404, body: { jsonrpc: '2.0', id: rpc.id ?? null, error: { code: -32601, message: String(rpc.method).slice(0, 80) } } }
}

export async function answer(method: string, path: string, query: URLSearchParams, body: Record<string, unknown> | null = null): Promise<Reply | null> {
  if (path === '/mcp') {
    if (method !== 'POST') return { status: 405, body: { ok: false, error: 'The MCP door takes POST.' } }
    if (!body || typeof body.method !== 'string') return { status: 400, body: { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'not a request' } } }
    return mcp(body as Rpc, query)
  }
  /* The page's question for the suggested reviewer's last two rungs: CODEOWNERS and committers, off the checkout. */
  if (path === '/api/review-hints') {
    if (method !== 'POST') return { status: 405, body: { ok: false, error: 'This door takes POST.' } }
    const project = await resolveDoorProject(typeof body?.project === 'string' ? body.project : '', DEPS.options)
    if (!project.ok) return { status: 400, body: { ok: false, error: project.why } }
    return { status: 200, body: { ok: true, hints: await hintsFor(project.path, hintItemsOf(body?.items), DEPS.git) } }
  }
  if (path.startsWith('/api/')) return { status: 404, body: { ok: false, error: 'Not here.' } }
  /* `/health` is kept beside `/healthz` because this app answered on it for its
     whole life and something on somebody's machine is watching it. Two
     spellings of a liveness check cost nothing; a monitor that starts reporting
     a dead module because a path was tidied costs an afternoon. */
  if (path === '/healthz' || path === '/health') {
    if (method !== 'GET') return { status: 405, body: { ok: false, error: 'this door only answers GET' } }
    return { status: 200, body: { ok: true, id: ID, version: VERSION } }
  }
  return null
}

/** Re-exported so `vite.config.ts` imports its doors from one place. */
export { MANIFEST }

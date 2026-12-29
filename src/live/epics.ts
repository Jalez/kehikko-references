import { HostRefused } from 'kehikot-module-protocol/client'

import type { Ask } from './ask.ts'

/**
 * Which epics of the project a reference belongs to.
 *
 * The host answers it from three questions it already answers, and nothing is
 * added to the protocol: `epics.list` (every epic of the open project, each
 * with its parts and the refs a part names), then, per epic, `steps.list` and
 * `epic.get` — the same two questions the page asks for the open epic to
 * narrow "This epic" — for every ref the epic names, steps, related work and
 * the umbrella. Asked when the selection menu opens, and never in between:
 * what an epic names changes when a person edits it, and a menu that is not
 * open is not reading anything.
 *
 * ## Connected
 *
 * A reference is connected to an epic when the epic names it, or — for a
 * change — names an issue it closes or is part of (the ties of `ties.ts`, the
 * same rule "This epic" uses). An issue is connected when the epic names it:
 * an epic that names a change does not take in the issue the change closes.
 */

/** One epic of the project, as much of it as this page needs. */
export interface EpicReach {
  slug: string
  title: string
  /** Every ref the epic names, steps and umbrella and parts. */
  refs: string[]
  parts: { id: string; heading: string; refs: string[] }[]
}

/**
 * One space of the project's tree, at any depth, with the refs it names itself. `ids` is its path, top-level space
 * first (Root, the project itself, is no entry); `names` the same path in words.
 */
export interface SpaceReach {
  ids: string[]
  names: string[]
  refs: string[]
}

/**
 * What one asking found. `open` is the epic the page stands on, or null. `spaces` is every space of the project in
 * tree order, at every depth: from the host's tree (`spaces.tree`) where it answers, else the epics and their parts.
 */
export interface EpicsReading {
  open: string | null
  currentPath?: readonly string[]
  epics: EpicReach[]
  spaces?: SpaceReach[]
}

/** One node of `spaces.tree`, as much of it as this page reads. */
interface TreeNode {
  id: string
  name: string
  children: TreeNode[]
}

/** `spaces.tree`'s nodes, read leniently: a node without an id is not a space, and neither is what is under it. */
export function treeNodes(answer: unknown): TreeNode[] {
  const read = (list: unknown): TreeNode[] =>
    (Array.isArray(list) ? list : []).flatMap((one) =>
      isObject(one) && text(one.id) ? [{ id: text(one.id), name: text(one.name) || text(one.id), children: read(one.children) }] : [],
    )
  return isObject(answer) ? read(answer.tree) : []
}

/** Where each epic and part is held now (`spaces.tree`'s `holds`), by `epic/part` (`epic` alone for the epic). */
function holdsOf(answer: unknown): Map<string, string[]> {
  const out = new Map<string, string[]>()
  if (!isObject(answer) || !Array.isArray(answer.holds)) return out
  for (const one of answer.holds) {
    if (!isObject(one) || !text(one.epic)) continue
    const path = strings(one.path)
    if (path.length) out.set(text(one.part) ? `${text(one.epic)}/${text(one.part)}` : text(one.epic), path)
  }
  return out
}

const keyOf = (ids: readonly string[]) => ids.join('/')

/**
 * Every space of the tree in tree order (a space before what is under it), each with the refs it names itself: what
 * its own plans name (`ownRefs`, by path), and what the epic or part held at that path names. Pure.
 */
export function spacesIn(
  tree: readonly TreeNode[],
  epics: readonly EpicReach[],
  holds: ReadonlyMap<string, string[]>,
  ownRefs: ReadonlyMap<string, readonly string[]>,
): SpaceReach[] {
  const held = new Map<string, Set<string>>()
  const add = (path: readonly string[], refs: readonly string[]) => {
    const key = keyOf(path)
    const set = held.get(key) ?? new Set<string>()
    for (const ref of refs) set.add(ref)
    held.set(key, set)
  }
  /* An epic keeps every ref it names, its parts' too: the deepest space that names a ref says it (`placesOf`), and a
     part with no space of its own in the tree still leaves its refs in the epic. */
  for (const epic of epics) {
    add(holds.get(epic.slug) ?? [epic.slug], epic.refs)
    for (const part of epic.parts) add(holds.get(`${epic.slug}/${part.id}`) ?? [epic.slug, part.id], part.refs)
  }
  const out: SpaceReach[] = []
  const walk = (nodes: readonly TreeNode[], ids: string[], names: string[]) => {
    for (const node of nodes) {
      const path = [...ids, node.id]
      const words = [...names, node.name.replace(/\s+/g, ' ').trim() || node.id]
      const refs = new Set([...(held.get(keyOf(path)) ?? []), ...(ownRefs.get(keyOf(path)) ?? [])])
      out.push({ ids: path, names: words, refs: [...refs] })
      walk(node.children, path, words)
    }
  }
  walk(tree, [], [])
  return out
}

/** The spaces when the host gives no tree: each epic, and each of its parts under it. */
export function spacesOfEpics(epics: readonly EpicReach[]): SpaceReach[] {
  return epics.flatMap((epic) => {
    const title = epic.title.replace(/\s+/g, ' ').trim() || epic.slug
    return [
      { ids: [epic.slug], names: [title], refs: epic.refs },
      ...epic.parts
        .filter((part) => part.heading)
        .map((part) => ({ ids: [epic.slug, part.id], names: [title, part.heading.replace(/\s+/g, ' ').trim()], refs: part.refs })),
    ]
  })
}

/** The row's facts this reads: its ref and the issues it is part of or closes. */
export interface Tied {
  ref: string
  partOf?: readonly string[]
  closes?: readonly string[]
}

/** One line of the menu's "In epics" section. */
export interface EpicLink {
  slug: string
  title: string
  /** How many of the selected references are connected to this epic. */
  count: number
  /** Of how many were selected. */
  of: number
  /** The headings of the parts that name them, once each, in the epic's order. */
  parts: string[]
  open: boolean
}

/** What the menu draws for the section. */
export type EpicsState =
  | { state: 'reading' }
  | { state: 'failed'; why: string }
  | { state: 'read'; links: EpicLink[] }

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown): string => (typeof value === 'string' ? value : '')
const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((one): one is string => typeof one === 'string' && one !== '') : []

/** `epics.list`'s rows, read leniently: a row without a slug is not an epic. */
export function epicRows(answer: unknown): { slug: string; title: string; parts: EpicReach['parts'] }[] {
  if (!isObject(answer) || !Array.isArray(answer.epics)) return []
  return answer.epics.flatMap((one) => {
    if (!isObject(one) || !text(one.slug)) return []
    const parts = (Array.isArray(one.parts) ? one.parts : []).flatMap((part) =>
      isObject(part) ? [{ id: text(part.id), heading: text(part.heading), refs: strings(part.refs) }] : [],
    )
    return [{ slug: text(one.slug), title: text(one.title) || text(one.slug), parts }]
  })
}

/**
 * Ask the host which refs every epic of the project names.
 *
 * `{ ok: false }` with a sentence when `epics.list` cannot be answered, which
 * is the one question the rest hangs on. An epic whose steps or umbrella could
 * not be read still counts with what its parts name, which is less than it
 * names but never more.
 */
export async function askEpics(
  ask: Ask,
  open: string | null,
  /** `namedBy` of the wire: the refs one epic names, out of its `steps.list` and `epic.get`. */
  namedBy: (steps: unknown, epic: unknown) => string[],
): Promise<{ ok: true; reading: EpicsReading } | { ok: false; why: string }> {
  let listed: unknown
  try {
    listed = await ask('epics.list', {})
  } catch (error) {
    return {
      ok: false,
      why:
        error instanceof HostRefused
          ? error.refusal.error || 'The host would not list the project’s epics.'
          : 'This app failed while reading the host’s answer.',
    }
  }
  const rows = epicRows(listed)
  const epics = await Promise.all(
    rows.map(async (one): Promise<EpicReach> => {
      const [steps, whole] = await Promise.allSettled([ask('steps.list', { epic: one.slug }), ask('epic.get', { epic: one.slug })])
      const named = namedBy(steps.status === 'fulfilled' ? steps.value : null, whole.status === 'fulfilled' ? whole.value : null)
      const refs = [...new Set([...named, ...one.parts.flatMap((part) => part.refs)])]
      return { ...one, refs }
    }),
  )
  return { ok: true, reading: { open, epics, spaces: await askTree(ask, epics, namedBy) } }
}

/**
 * The project's spaces at every depth (`spaces.tree`), and for each space under a top-level one, what its own plans
 * name (`steps.list { space }`). A host that will not answer the tree leaves the epics and their parts as the spaces;
 * a space whose plans could not be read counts with what its epic or part names.
 */
async function askTree(ask: Ask, epics: readonly EpicReach[], namedBy: (steps: unknown, epic: unknown) => string[]): Promise<SpaceReach[]> {
  let answer: unknown
  try {
    answer = await ask('spaces.tree', {})
  } catch {
    return spacesOfEpics(epics)
  }
  const tree = treeNodes(answer)
  if (!tree.length) return spacesOfEpics(epics)
  const deep: string[][] = []
  const walk = (nodes: readonly TreeNode[], ids: string[]) => {
    for (const node of nodes) {
      const path = [...ids, node.id]
      if (path.length > 1) deep.push(path)
      walk(node.children, path)
    }
  }
  walk(tree, [])
  const own = new Map<string, string[]>()
  await Promise.all(
    deep.map(async (path) => {
      try {
        own.set(keyOf(path), namedBy(await ask('steps.list', { space: path }), null))
      } catch {
        /* What its epic or part names is still known. */
      }
    }),
  )
  return spacesIn(tree, epics, holdsOf(answer), own)
}

/**
 * The epics the selected references belong to, with a count of how many of
 * them each one has. Epics with none are left out. Most first, then by title.
 */
export function epicsFor(selected: readonly string[], reading: EpicsReading, rows: readonly Tied[]): EpicLink[] {
  const byRef = new Map(rows.map((row) => [row.ref, row]))
  const links: EpicLink[] = []
  for (const epic of reading.epics) {
    const named = new Set(epic.refs)
    let count = 0
    const parts = new Set<string>()
    for (const ref of selected) {
      const row = byRef.get(ref)
      const hit = [ref, ...(row?.partOf ?? []), ...(row?.closes ?? [])].filter((one) => named.has(one))
      if (!hit.length) continue
      count += 1
      for (const part of epic.parts) if (part.heading && hit.some((one) => part.refs.includes(one))) parts.add(part.heading)
    }
    if (count) {
      const ordered = epic.parts.map((part) => part.heading).filter((heading) => parts.has(heading))
      links.push({
        slug: epic.slug,
        title: epic.title,
        count,
        of: selected.length,
        parts: [...new Set(ordered)],
        open: epic.slug === reading.open,
      })
    }
  }
  return links.sort((a, b) => b.count - a.count || a.title.localeCompare(b.title))
}

/** The words after an epic's title: which part, and for several selected how many are in it. */
export function linkSaid(link: EpicLink): string {
  const said: string[] = []
  if (link.of > 1) said.push(`${link.count} of ${link.of}`)
  if (link.parts.length) said.push(link.parts.length === 1 ? `part: ${link.parts[0]}` : `parts: ${link.parts.join(', ')}`)
  return said.join(' · ')
}

export const NOT_IN_ANY_EPIC = 'Not in any epic of this project.'

/**
 * The refs an epic names, out of what `steps.list` and `epic.get` answered.
 *
 * Read leniently: `epic.get` is the host's own material, which the protocol
 * gives no schema, and `steps.list` from a host before 2.21.0 had none either.
 * What is taken: every string in every step's `refs` and `related`, from either
 * answer, and the epic's `umbrella`. From 2.21.0 `steps.list` is every steps
 * provider's plan (`stepsListResult`), where a ref that is named beside a step
 * without delivering it (prior art, related work) is in `related` rather than
 * `refs` — and it was in a journey step's `refs` before, so it is taken from
 * there too. In the order they were found and once each; anything that is not
 * a non-empty string is not a ref and is skipped.
 */
export function namedBy(steps: unknown, epic: unknown): string[] {
  const out = new Set<string>()
  const take = (value: unknown) => {
    if (typeof value === 'string' && value) out.add(value)
  }
  const fromSteps = (list: unknown) => {
    if (!Array.isArray(list)) return
    for (const step of list) {
      if (!isObject(step)) continue
      if (Array.isArray(step.refs)) step.refs.forEach(take)
      if (Array.isArray(step.related)) step.related.forEach(take)
    }
  }
  if (isObject(steps)) fromSteps(steps.steps)
  if (isObject(epic)) {
    take(epic.umbrella)
    fromSteps(epic.steps)
  }
  return [...out]
}

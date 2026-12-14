import { createRoot } from 'react-dom/client'

import '../src/index.css'

import { collect } from '../src/live/collect.ts'
import { roleRefs } from '../src/live/roles.ts'
import { KEHIKKO, REVIEWER, sift, siftingOf } from '../src/live/sift.ts'
import { READY } from '../src/live/only.ts'
import { suggestReviewer } from '../src/live/reviewer.ts'
import { spacesOf } from '../src/live/list-copy.ts'
import { Heading } from '../src/view/heading.tsx'
import { CopyShownButton, SelectAllButton, SelectionMenu } from '../src/view/selection-menu.tsx'
import { ShownMenu, type Batch } from '../src/view/batch-menu.tsx'
import { ReferenceList } from '../src/view/reference-list.tsx'
import { row as base } from '../test/fixtures.ts'

/*
 * The page `shoot.mjs` photographs: the real `ReferenceList`, as wide as the window (which is how a container holds
 * it), with a reading in the protocol's own shape that has every state a row can show — issues open, done, closed and
 * not planned; pull requests open, draft, merged and closed; CI passing, running and failing — with titles as long as
 * people write them, labels, assignees, reviewers, a relation and somebody else's fresh activity. No host, no server,
 * no network. Query:
 *   ?theme=dark   the `dark` class on <html>, as the protocol's `applyTheme` sets it from the host.
 *   ?case=narrowed  the list narrowed by "Show only" to "I'm reviewer" and "Updated in 6 h" (Jalez/kehikko#783),
 *                   with the heading that says so under it. The roles and times ride on the same rows, held at `NOW`.
 *   ?case=select-all     the same list with nothing selected: the heading's "Select all" (Jalez/kehikko#792).
 *   ?case=selected-menu  the same list with both rows selected and the selection menu in the heading, which
 *                        `shoot.mjs` opens to photograph "Copy as a list, by space".
 *   ?case=review   "Show only: Ready for review" (Jalez/kehikko#880): the open changes that are not drafts nor waiting
 *                  on their author, with the Space and Suggested reviewer columns filled as the page fills them.
 */

const params = new URLSearchParams(location.search)
const dark = params.get('theme') === 'dark'
document.documentElement.classList.toggle('dark', dark)
document.documentElement.classList.toggle('light', !dark)

const pr = { kind: 'change', author: 'ada' }
const shot = params.get('case')
const narrowed = shot === 'narrowed' || shot === 'select-all' || shot === 'selected-menu'

/* What the host's reading says about the person and when each row last moved, for the narrowed case only. */
const NOW = Date.parse('2026-12-09T12:00:00Z')
const ago = (hours: number) => new Date(NOW - hours * 3_600_000).toISOString()
const MINE: Record<string, Record<string, unknown>> = {
  'gh#1401': { myRoles: ['reviewer-done'], updatedAt: ago(2) },
  'gh#1408': { myRoles: ['reviewer-asked'], updatedAt: ago(3) },
  'gh#1412': { myRoles: ['reviewer-asked'], updatedAt: ago(30) },
  'gh#1392': { myRoles: ['assignee'], updatedAt: ago(1) },
  'gh#87': { myRoles: [], updatedAt: ago(0.5) },
}
const row = (ref: string, more: Record<string, unknown>) => base(ref, narrowed ? { ...more, ...MINE[ref] } : more)

const all = collect([
  row('gh#1392', {
    title: 'Move every page of a community into the one tree table, with the permissions it derives from its parent',
    labels: ['area::pages', 'importance::P1'],
    assignees: ['ada', 'bob'],
  }),
  row('gh#1401', {
    ...pr,
    title: 'Migrate the communities that still keep their pages in the old flat list',
    pipeline: 'success',
    reviewers: [{ login: 'mona', state: 'approved' }],
    links: [{ ref: 'gh#1392', relation: 'closes' }],
  }),
  row('gh#1408', {
    ...pr,
    draft: true,
    title: 'A page whose permission is derived from a parent nobody can see',
    pipeline: 'running',
    lastActivity: { login: 'nina', at: '2026-12-09T09:00:00Z', kind: 'review', mine: false, verdict: 'changes' },
  }),
  row('gh#1377', { ...pr, state: 'merged', title: 'Built-in pages moved under a community keep behaving as if they lived at the root', pipeline: 'success' }),
  row('gh#1380', { ...pr, state: 'closed', title: 'Free pages can hold sub-pages to any depth', pipeline: 'failed' }),
  row('gh#1412', { ...pr, title: 'Remove the hardcoded exceptions for the dashboard, the inbox and the settings pages from the dispatcher', pipeline: 'failed' }),
  row('gh#1299', { state: 'closed', stateReason: 'COMPLETED', title: 'The breadcrumb shows the whole path of a nested page' }),
  row('gh#1305', { state: 'closed', stateReason: 'NOT_PLANNED', title: 'Pages in two communities at once' }),
  row('gh#1311', { state: 'closed', title: 'Rename "space" to "area" in the sidebar' }),
  row('gh#87', { title: 'Short one' }),
  ...(shot === 'review'
    ? [
        row('gh#1420', { ...pr, title: 'Offer a tool in one click from the catalog', reviewers: [{ login: 'nina', state: 'requested' }] }),
        row('gh#1421', { ...pr, title: 'Waiting on its author', labels: ['waiting-on-author'] }),
      ]
    : []),
])
/* The spaces of the review case, as the host's epics would name them. */
const SPACES = {
  open: null,
  epics: [
    { slug: 'pages', title: 'Pages in one tree', refs: ['gh#1392', 'gh#1412'], parts: [{ id: 'permissions', heading: 'Permissions', refs: ['gh#1412'] }] },
    { slug: 'catalog', title: 'Tool & Skill Catalog', refs: ['gh#1420'], parts: [] },
  ],
}
const reviewed = (rows: typeof all) =>
  rows.map((one) => ({
    ...one,
    spaces: spacesOf(one, SPACES),
    suggested: suggestReviewer(one, null, one.ref === 'gh#1412' ? { files: 4, owners: [{ owner: '@pages-team', files: 3 }] } : null),
  }))
const sifting = siftingOf({ [KEHIKKO]: [REVIEWER, 'updated-6h'] }, { roles: roleRefs(all), now: NOW })
const rows = narrowed ? sift(all, sifting) : shot === 'review' ? reviewed(sift(all, siftingOf({ [KEHIKKO]: [READY] }, { now: NOW }))) : all

/* Move to a space, and Don't track, on all shown (#792): two spaces, one with a part whose name is long. */
const batch: Batch = {
  noun: `all ${rows.length} shown`,
  spaces: [
    { id: 'pages', epic: 'pages', parts: [], label: 'Pages in one tree' },
    { id: 'pages/permissions', epic: 'pages', parts: ['permissions'], label: 'Pages in one tree › Permissions derived from the parent' },
  ],
  onMove: () => {},
  onUntrack: () => {},
}

const selection = shot === 'select-all' ? [] : shot === 'selected-menu' ? rows.map((one) => one.ref) : ['gh#1401']

function Fixture() {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <ReferenceList rows={rows} landedOn={null} selection={selection} onPick={() => {}} onToggle={() => {}} fresh={new Set(['gh#1408'])} />
      {narrowed && (
        <Heading
          project="/projects/pages"
          showing={rows.length}
          total={all.length}
          also={sifting.only}
          at={ago(0.2)}
          now={NOW}
          action={
            shot === 'select-all' ? (
              <>
                <SelectAllButton selectAll={{ shown: rows.length, refused: null, onSelect: () => {} }} />
                <CopyShownButton copy={{ shown: rows.length, ready: true, copied: null, onCopy: () => {} }} />
                <ShownMenu batch={batch} />
              </>
            ) : shot === 'selected-menu' ? (
              <SelectionMenu
                count={selection.length}
                urls={rows.map((one) => one.url)}
                copied={null}
                onCopy={() => {}}
                onClear={() => {}}
                epics={{ state: 'read', links: [{ slug: 'pages', title: 'Pages in one tree', count: 2, of: 2, parts: [], open: true }] }}
              />
            ) : null
          }
        />
      )}
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<Fixture />)

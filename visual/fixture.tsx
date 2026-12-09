import { createRoot } from 'react-dom/client'

import '../src/index.css'

import { collect } from '../src/live/collect.ts'
import { ReferenceList } from '../src/view/reference-list.tsx'
import { row } from '../test/fixtures.ts'

/*
 * The page `shoot.mjs` photographs: the real `ReferenceList`, as wide as the window (which is how a container holds
 * it), with a reading in the protocol's own shape that has every state a row can show — issues open, done, closed and
 * not planned; pull requests open, draft, merged and closed; CI passing, running and failing — with titles as long as
 * people write them, labels, assignees, reviewers, a relation and somebody else's fresh activity. No host, no server,
 * no network. Query:
 *   ?theme=dark   the `dark` class on <html>, as the protocol's `applyTheme` sets it from the host.
 */

const params = new URLSearchParams(location.search)
const dark = params.get('theme') === 'dark'
document.documentElement.classList.toggle('dark', dark)
document.documentElement.classList.toggle('light', !dark)

const pr = { kind: 'change', author: 'ada' }

const rows = collect([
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
])

function Fixture() {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <ReferenceList rows={rows} landedOn={null} selection={['gh#1401']} onPick={() => {}} onToggle={() => {}} fresh={new Set(['gh#1408'])} />
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<Fixture />)

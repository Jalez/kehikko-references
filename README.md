# Issues & PRs

Every issue, merge request and pull request in a project — GitHub and GitLab
together — as one dense list. A row is an identifier, a state, a title and who
is on it.

It is a program of its own: its own server, its own page, its own
`package.json`, its own port. A host frames it, tells it which project is
open, and hands it the rows.

```
bun install
./run.sh           # or PORT=7820 ./run.sh
bun test
bun run dev/stub-host.ts   # a host that is not one, for looking at all of it
```

Two documents come out of the server besides the page at `/`: the manifest at
`/.well-known/kehikot-module.json`, which is the one path a host ever asks for,
and `/healthz`. Nothing here spends a credential.

## Recap

Open **Recap** in the header to see merges across the project, regardless of
the list filters. The chart ends today and uses local calendar dates. Pick a
day to open its pull requests and merge requests. Close or press Escape to
return to the list.

Opening Recap asks the host once for `tracker.merges` (protocol 2.211.0),
from local midnight 59 days ago up to the moment the dialog opened. That
covers the longest range and its preceding 30 days. Each repository and
change number counts once on its merge date. A complete reading shows zero
on empty days. If a repository is missing or incomplete, a plus marks known
minimums and a dash marks unknown counts. Older hosts use the shared project
reading, which cannot establish complete history.

## Where the rows come from, and what changed

Three times now, and each move is the reason for the next.

They came from the host's `live.get` — a cached reading refreshed by somebody
remembering to run `refresh_epic`. Then, after the owner asked

> Issues/MRs can be gotten from the project's own GitHub, no? Doesn't need
> separate maintenance.

they came from this app's own server running `gh issue list` and `gh pr list`
in the project folder, cached in `.kehikot/references/tracker.json`. That was
fresh, and it saw GitHub and nothing else: a GitLab project showed its issues and
merge requests only through a hand-imported snapshot, and then refused to
refresh, because a GitHub-only read would have replaced the imported rows
(issue #4). It was also a second reader of trackers the host was already reading.

Since 3.0.0 the rows are the **host's shared tracker reading**:

- `tracker.get({ project: true })` under `trackers:read` — everything the host
  reads for the open project: the refs every epic names, the refs modules have
  asked about, and the 400 most recent issues and changes of each listed
  source, GitHub and GitLab. Answered at once from what the host holds.
- `tracker.refresh({ project: true })` under `trackers:refresh` — what the
  host's refresh control now does. The host reads the trackers again, for every
  module standing in the project, and joins two presses into one read.
- `reacts: ['tracker']` — `context.tracker = { at, refreshing }` is the signal.
  When `at` moves, from a press in any container or the project's schedule,
  this page asks `tracker.get` again; while `refreshing` is true it tells the
  host it is busy.

A row is the protocol's `TrackerRow`, and it is a `Sighting` as it stands —
`kind`, `state`, `stateReason`, `closedByMerge` under the facets module's own
names — so `facetsOf`, `dispositionOf` and `deriveDisposition` read it with
nothing translated. The private reader is gone: no `gh`, no `tracker/`, no
`/api/references`, no `tracker.json`. One left on disk by an older version is
read by nothing, and `rm -rf <project>/.kehikot/references` is a complete answer
to it.

It needs a host that answers `tracker.get` (Jalez/kehikko#25). An older one
gets a sentence saying so, not an empty list.

### The list on screen is the epic's by default

The reading is the project's, and on a real project it reads as noise — 466 rows
under an epic that names about 80 (issue #1). The epic itself says which refs
are its own: every step's `refs`, and its umbrella. So the container header has
a **Scope** group, on by default:

- **This epic** (the resting option) narrows to the refs the open epic names,
  asked of the host with `steps.list` and `epic.get`, and to the changes in the
  reading that are part of one of those issues ("Part of #3912": protocol
  2.26.0 `contributes` / `contributedBy`, `src/live/ties.ts`). Such a change's
  row says `part of #3912`, and the issue's `has contributions from !3907`. A
  change that closes one of those issues ("Closes #3913") is reached too, and
  keeps its `closes` tie; one way only, so an epic that names a change does not
  take in the issue it closes.
- **While containers are picked out** on the kehikko, the same option narrows to
  the union of what they say they are showing (`context.containers`,
  `showing.refs`) instead, with the same part-of and closing changes added, and
  its label says `Picked containers`. This
  container's own row is left out.
- **Everything** is the other option, one press away, and every "show all" on
  this page — the empty-list panels, `goto` — asks for it explicitly, because
  `{}` would put the scope back on the epic.
- **Asked to review** and **Mine, any role** narrow, across the whole project,
  to the references the host says you are asked to review, and to every one you
  have a role on (protocol 2.7.0 `myRoles`: asked to review, reviewed, author,
  assignee). Offered only while the reading says who you are; an empty one
  draws its own sentence. In the Scope group because all four filter groups
  are spent and "what is waiting on my review" is a set of references — one
  press from the default.
- **All epics** in the host (protocol 2.9.0, `context.scope: 'project'`): the
  group rests on **Everything** by itself — offered as `Everything (all epics)`,
  without "This epic", which has no one epic to name — and goes back to the
  epic's scope when an epic is picked again. Nothing is written to the stored
  choice. Picked containers and the role options still narrow.

### My role

Each row says what you are on it — `Reviewer (asked) · Author` — in a column
where there is room (it goes after the labels and the date), and in its tooltip
at every width. Empty on a row you have no role on. The roles are
the host's (`myRoles`, worked out from who you are on that tracker); this app
computes nothing about people. A host older than 2.7.0, or one that does not
know who you are, leaves the column empty and the two Scope options unoffered.

### Markers: the stack, who holds it, and activity by somebody else

Beside the row's pressable box, at every width, up to four markers and the state (issues #23
and #25). Each says only what the host's reading says; none is worked out here
from a name.

- **The stack** — `⧉ 2/3` on a change whose base branch is another open
  change's head branch (protocol 2.8.0 `stack`, which the host works out across
  its reading). Its tooltip lists the whole stack bottom first, refs and
  titles, this one marked. Pressing it opens the same list as buttons, and
  pressing one selects that change, as pressing its row would. A stack that
  forks — two changes built on the same one — is a tree, not a line
  (`live/stack.ts`): the marker says `⑂ 4` (how many changes the tree holds,
  since `3 of 4` would claim a line), its label names the branch this change
  is on (`#12 → #14`), and the tooltip and popover draw the tree with text fork
  markers, `├─ └─ │`, never colour or indentation alone:

  ```
  #12 base
  ├─ #13
  │  └─ #15
  └─ #14
  ``` The stack is worked out over every row read
  (`stackPlaces` in `live/markers.ts`), so a filter that hides the change
  underneath does not unstack this one.
- **Assigned** — the faces of whoever is assigned (see *Faces* below), naming
  them in the tooltip, and `(you among them)` when you are one. Nothing when
  nobody is: the row's tooltip says `nobody`, and a marker on most rows would
  be noise.
- **Review** — on a change somebody was asked to review: each reviewer's face
  with a badge for where they stand, worked out from everything they did
  (`live/activity.ts`), not only the tracker's word — an hourglass (asked, not
  started), an eye (reviewing: any comment, thread note or review from them
  counts), a ring with a bang (changes requested, or threads they opened still
  open), a ring with a tick (approved) or a commit (new commits since their
  review). The tooltip leads with the strongest and gives every reviewer a
  line with the specific thing and when: `Mona: Reviewing: commented 2 h ago`,
  `Jo: Approved 1 h ago`, `Cat: Requested changes · 3 open threads · 2 h ago`,
  `Ali: New commits since their review · approved yesterday`.
- **State** — the row's state as a small coloured glyph, the pipeline mark's
  size and just before it, so the two read as a pair (`StateMark`; words in
  `live/state.ts`). A merge or pull request is `git-pull-request` open (green),
  `git-pull-request-draft` draft (muted), `git-merge` merged (purple),
  `git-pull-request-closed` closed (red); an issue is `circle-dot` open
  (green), `circle-check` closed — purple when done (a merged closer or
  `COMPLETED`), muted otherwise — and `circle-slash` not planned or a
  duplicate. A state the reading did not carry is a question mark, never open.
  Tooltip and `aria-label` say it in words: `Merge request · open`,
  `Issue · closed by !4019`.
- **New activity** — the last thing done was somebody else's (protocol 2.8.0
  `lastActivity.mine === false`) and this kehikko has not seen it since: a
  bell with a dot on the row and its title in bold, the sentence as tooltip and
  label; pressing it opens the page in your browser (`openOutside`). It clears
  when you select the row (here or anywhere on the kehikko) or press the bell,
  using the seen record kept per space (`live/one-up.ts`); the footer counts
  `3 with new activity`. Only when the host says whose it was against who you
  are; when it does not know who you are there is nothing, never a guess.

The last activity itself is said as what it was — `Mona commented on line 42
of api.ts · 5 min ago`, `Ali pushed 2 commits · 1 h ago`, `Jo approved ·
yesterday`, `CI failed · 10 min ago` — in its own column where the
title leaves room (truncated, the whole sentence its tooltip), on the one-up card,
and in the row's tooltip at every width. The file, line, commit count and
verdict come from hosts that say them (protocol 2.67.0); an older host's
sentence says only who did what kind of thing.

Every marker is its own focusable element with an `aria-label` saying the
whole sentence, and its shadcn tooltip (`components/ui/tooltip.tsx`) opens on
keyboard focus as well as hover. Every state has its own shape; colour is
only the second telling. The row's own tooltip says all of them too.

Every row's marker cluster is one width, at every width of the list: each mark
has a column as wide as this list needs (`markColumns` in `live/columns.ts`; a
face is 20px, 12 more per face up to three and a `+N`, so 56px at most, less in
a narrow list), and a row without that mark draws an empty slot. A list where
nobody has more than one assignee pays for one face, not four, and a mark no row
has takes no column.

### Copying, and opening outside

Each row's copy button (from 24rem of the list; narrower, the selection menu
copies) puts its reference, linked, and its title on the clipboard
(`live/copy.ts`): `text/html` with the reference as a link, and `text/plain` as
Markdown, `[!4013](url) title`.

**One copy, with a checklist of what it takes.** Every copy of several references is
made by one function, `buildCopy` in `live/copy-choice.ts`, from the rows and six ticks:

| Tick | Heading | On | Off |
|---|---|---|---|
| Only the selected | Include | the selected rows | every row the list shows |
| Only ready for review | Include | the open changes ready as they stand now (checked live, below); what could not be told is left out and said | all of them |
| By space | Group | a `### a › b` heading per space and a bullet per line (`groupBySpace`) | one line after another |
| Titles and links | Each line | `[!3907](url) Wire the store` | the ids alone (`!4019 !4039 #3911`) |
| Stack tree | Each line | each stack a copied row is in, drawn whole as a tree where its rows are | nothing more |
| Suggested reviewer | Each line | `(suggested: @ana)`, or `(reviewed before by @bo)`, then "To review" / "To review again" | nothing more |

"Only the selected" is offered only while something, and not everything shown, is
selected; otherwise the copy is of what is shown. With a footer the host draws, the
ticks are footer toggles under their headings and Copy is one run that hands the
host its text (protocol 2.40.0), all `optional`, so under 300 pixels they are
together in the footer's "⋯", the checklist over Copy. Where the page draws its own
bar, the same checklist is a "Copy" menu (`view/copy-menu.tsx`, a Radix menu: Space
ticks, Enter copies). The ticks are kept per container with the order
(`live/keep.ts`, `c`; the old "With stack" `k` reads as the stack ticked) and read
by the row's own copy button for its stack. ⌘C copies the selection with the
checklist's lines. Afterwards the bar and the footer say what was copied
(`Copied 2`, `Copied 2 + stack`, `Copied 1 · 1 blocked`).

What each copy that used to be its own item is now:

| Old item | Ticks |
|---|---|
| Copy (with links and titles) | Only the selected, Titles and links |
| Copy ids | Only the selected; Titles and links off |
| With stack | the above, and Stack tree |
| Copy as a list, by space / Copy list | Only the selected, By space, Titles and links |
| Copy all shown as a list / Copy list (nothing selected) | Only the selected off (or nothing selected), By space, Titles and links |
| Copy ready for review | Only the selected off, Only ready for review, By space, Titles and links, Suggested reviewer |

Clicking a row selects it, and a module that shows pages shows it. There is no
per-row menu. With one or more rows selected the bar shows a menu labelled
"N selected" (`view/selection-menu.tsx`, a shadcn dropdown): "Open in your
browser" opens each selected reference in the person's own browser
(`openOutside` in `live/links.ts`; a new-window request the desktop shell hands
to the operating system's opener, never handed to the canvas), asking first
past five ("Open 8 pages in your browser?"), and "Clear selection"
(`selection.set` with no refs). Cmd+C (Ctrl+C) copies while rows are selected,
unless text is selected or focus is in a field (`takesCopyKey`).

**Select all shown** (Jalez/kehikko#792).
With nothing selected the bar has a "Select all" button (its icon alone under
24rem, named "Select all 12 shown" at every width); with something selected the
menu has "Select all 12 shown" while any row the list shows is not selected; a
host-drawn footer has a "Select all" run. One press selects every row the list
draws after every filter (`allShown` in `live/select-all.ts`), added to what is
already selected so a pick in another container stays. A selection holds at most
`LIMITS.REFS` (32); a press that would go past it is flat, saying so, rather
than selecting part of the list. A copy of what is shown is not held to it.

Group by space and By space in Copy use one heading per immediate child of
the current space, or per top-level space at Root. Each issue or change counts
once in each child that contains it, even across several deeper paths. The Space
column keeps the full locations. Direct items stay under the current space
and "Not in any space" comes last. The reference is written as its
forge writes it: `!3907` and `#187` on GitLab, `#41` (not `gh#41`) on GitHub. The
footer's Copy waits while the spaces are read; with no host the list has no
headings. Titles and space names stay text, escaped in the html: the links are
the only thing a copy formats.

**Move to a space, and Don't track, on many at once** (protocol 2.172.0,
`live/batch.ts`, `view/batch-menu.tsx`). The selection menu has "Move 12 selected
to" with the project's spaces (each epic, then its parts) and "Don't track 12
selected"; with nothing selected the bar's "⋯" menu has the same on "all 40
shown", and the footer the host draws has "Move to" and "Don't track". What an
act names is the selected rows the list shows, or every row it shows — the list
this page holds, up to `LIMITS.BATCH_REFS` (500), never the canvas selection,
so a filter of 200 changes moves in one press. The page asks the host
(`inbox.adoptMany`, `inbox.untrackMany`, under `inbox:person`); the host does it
as one act on the person's own press, moving a reference another space has
adopted, leaving one a space's plan names, and answers what it did, what it
left and the act. A note above the list says it, with Undo (`inbox.undo` of the
act) while the host named one; the Inbox has the same item and Undo.

Under those, the menu has an "In epics" section: every epic of the project the
selected references belong to. A reference belongs to an epic when the epic
names it, or, for a change, names an issue it closes or is part of (the ties of
`live/ties.ts`); an issue only when the epic names it. Each row is the epic's
title, the part that names it where there is one, and for several selected
"2 of 3"; the epic open now is marked "open now", and with none the section
says "Not in any epic of this project." It is read when the menu opens, with
`epics.list` and then `steps.list` and `epic.get` for each epic (`askEpics` in
`live/epics.ts`), and never in between. Pressing an epic asks the host to go
there with `view.goto { epic }` (the `view:navigate` capability), on that press
and nothing else.

The bar (`view/heading.tsx`: count, scope, age, and the selection menu) is the
module's footer: last in the page, sticky at the bottom, the list scrolling
above it, so the host's frame header, which overlaps the top of a folded or
collapsed container, never covers it. It wraps rather than overflows.

### Asking for reviews: Space, Reviewer, and a list for review (Jalez/kehikko#880)

Asking a teammate for reviews is a list like this in a team chat, and it used to be
built by hand or by an agent with a dozen tracker calls:

```
## To review

### Tool & Skill Catalog

- [!4916](url) fix(tools): add an offered tool (suggested: @bo)

## To review again

### Tool & Skill Catalog

- [!5723](url) feat(shared): declare a tool package (reviewed before by @cy)
```

The two `##` headings are there only when something was reviewed before.

- **Space column** — the spaces that name a row (`Epic › part`), by the same rule as
  "Copy as a list, by space": the host's epics, their journey steps' refs and their
  parts (`epics.list`, `steps.list`, `epic.get`), read once per reading. No second
  mapping, no tracker call.
- **Reviewer column** — `suggestReviewer` in `src/live/review.ts`, the first rule
  that names somebody, said in the tooltip: an assigned reviewer (one still asked
  first) › somebody who already reviewed or commented › a code owner of its files
  (the project's CODEOWNERS) › the most frequent other committer on its files
  (`git log` in the project's folder). Never the author, never a bot.
- **Ready for review** — `readyForReview`: an open change nothing blocks. Blockers, none
  overridden by a "ready for review" label: a draft, a label saying it waits on its
  author (`waiting-on-author`, `workflow::in dev`), approved, changes requested and
  nothing new since, failed or canceled CI, an unresolved thread, reviewed with
  nothing new and nobody still asked.
- **As it stands now** (#89) — before a copy, `server/live.ts` asks git for the current
  source and target heads (`git ls-remote`) and whether they merge (`git merge-tree`).
  A conflict leaves the change out. One that could not be checked, was pushed to
  since the reading, or whose reviews or threads Kehikot has not all read, is named
  beside the list and never in it. CI must have passed on the recorded source SHA. Both source
  and target revisions must still match git and the tracker must report no conflict
  and no required rebase. Missing evidence is shown separately from known blockers.
  It uses the sign-in your own `git fetch` uses, asks no tracker API, and leaves the
  project untouched: commits it lacks go to a temporary folder, removed at the end.
- **To review again** — a person reviewed it and a commit that is not a merge came after.
  Only complete reviewer history establishes that the commit came after the latest
  action. An older note in partial history leaves that comparison unknown.
- **The review lists** in the footer cover the changes shown. Choose an exact workflow
  label if needed, then check readiness or enter a name, part of a name or an
  exact @login for **Needs a re-review**. Pick a tracker account if several match.
  The named list is independent of readiness. It shows first reviews, new commits
  and replies by others since the reviewer's latest note or approval. It uses
  assigned reviewers and history in the shared reading, without a directory call.
  **Replace selection with matches** leaves held changes out.
- **My changes** — in Show only: the changes you opened.
- **Draft filter** — Show only › Drafts / Not drafts; neither or both on is both.
  The same `isDraft` ready-for-review reads.
- **Copy ready for review** — the copy's checklist with Only ready for review, By
  space and Suggested reviewer ticked.
- **`list_for_review`** — an MCP tool of this module (`server/mcp.ts`), by `ids` or
  `filter` (`ready-for-review`, `drafts`, `not-drafts`, `open`) and `mine`. Its list is
  optionally narrowed by an exact `label`. Pass `reviewer` instead of `filter`
  or `ids` for the named list. Resolve ambiguity with the returned `host/@login`.
  The default list uses `forReview` (`src/live/for-review.ts`), which calls `buildCopy`.
- **`select_references`** — the other tool (Jalez/kehikko#1107): makes the selection
  the matches of `review: { reviewer: "Simone" }` or `review: { filter: "ready-for-review" }`
  (optional `label`, `mine`, `epic`). Ambiguous or empty review lists leave the selection
  alone. Alternatively select exactly the `refs` named (at most 32; empty clears), replacing what was selected.
  The refs are checked against the project's reading, and each one not in it is named
  with why; then every list open on the project asks `selection.set`, as a tick does,
  having heard the pick on `/api/picks` (`server/picks.ts`). It is the one selection:
  the person changes, copies, moves and clears it as always. With no list open,
  nothing is selected and the agent is told.

**What it costs.** Rules 1 and 2 by the summary are free: the reading the list is
drawn from carries the reviewers and the last activity. Only a change those name
nobody for is worked out further, and only on a selection, a "Copy ready for
review" or a tool call — never on a refresh, never for every row: one
`tracker.get({ refs, detail })` of at most 16 refs (`DETAIL_MOST`), which the host
reads once per ref and keeps until the change moves, then one CODEOWNERS read and
one `git log` per change in the project's folder. What was worked out is kept per
ref and head (`enrich.ts`), so a second ask over the same heads asks nothing. The
live check is one `git ls-remote` per remote and at most one fetch, for at most 64
changes, on that press or call only. This module holds no credential.

### One at a time in a tiny container, and the item menu

Under three rows tall (108 pixels of list), or narrower than the tight fit
(240) and shorter than 240, the list becomes one card at a time
(`live/one-up.ts`, `view/one-up.tsx`). Each card is the list's whole height
and says what a row hides: the state in words, the whole title, where it sits
in its stack, CI, the review, the last activity, and "Unseen". The list snaps
(`scroll-snap-type: y mandatory`), so a wheel, a trackpad or a swipe lands on a
whole card; the arrow keys, Page Up/Down, Home and End move one card. The
footer leads with where you are, `3 / 12`. A tall narrow column stays a list.

The cards are ordered unseen first, newest activity first, then the rest by
recent activity. "Seen" is kept per space, in the string the host keeps for
this module (`state.set`, `live/keep.ts`), never in browser storage: a card on
screen for 0.8 seconds is seen up to its current activity, the person's own
activity is always seen, and a kehikko with no record yet counts the last three
days as unseen. The record is trimmed to fit the protocol's cap, least
recently used kehikko first.

Right-click a row or a card, press Shift+F10 or the context-menu key on it, or
hold it on a touch screen, for the item menu (`view/item-menu.tsx`): Copy this
(with link) or its id; Copy all filtered (with links) or their ids, everything
the list shows; Copy related (with links) or their ids, the item's whole stack
and what it is tied to. The copies are `formatCopy`'s lines, with the stack only under
"Stack tree"; a related copy always carries whole stacks, so nothing in them
is "(not selected)". The footer says
what was copied, "Copied 12". The menu closes on Escape, Tab, a press outside
it, or when focus leaves for another module's frame.

### The footer the host draws

A host that says in its greeting that it draws a module's footer
(`hello.footer`, protocol 2.38.0) AND carries out a copy and an open itself
(`hello.carries`, protocol 2.40.0) gets the same facts as `kehikot.footer` items
instead (`live/footer.ts`, `declaresFooter`), and the page draws no bar of its
own. With any other host the page draws its bar and selection menu exactly as
above, where the person's click is in this page, and declares nothing. The items, from the heading's own words (`headingSaid`):

- `count` (text): `412 references` or `37 of 412 shown`; its tooltip is the
  bar's, the project folder and every fact. The one text a narrow row keeps.
- `scope`, `age`, `unread` (texts, `optional`): `this epic`, `read 6 d ago`,
  `3 unread` (the reasons in the tooltip), each only when the bar would say it.
- At the row's end, while anything is shown: the copy's checklist, a toggle per
  tick (`copy-selected`, `copy-ready`, `copy-bySpace`, `copy-links`,
  `copy-stack`, `copy-reviewer`) under its heading, then `copy`, one run carrying
  `copy: { plain, html }` (the html dropped and then the run flat when over the
  protocol's caps; flat while the text is worked out, or with why there is
  nothing to copy). All `optional`, so under 300 pixels they are together in "⋯".
- While rows are selected, at the row's end: `selected` (`3 selected`, or
  `Copied 3` a moment after a copy), `open` (run, `external` icon, carrying
  `open: <address>` when exactly one selected row has an https address, else
  flat with a sentence), `epics` (a `go` jump to each epic the selection
  is in, read when something becomes selected rather than when a menu opens),
  and `clear` (run, `x` icon). All but the count of the selection and Clear are
  `optional`, so a narrow row keeps them in its "⋯".
- Never more than the protocol's 16 items: past it, the texts that only say
  something give way first, then the rarer acts (`fitted` in `live/footer.ts`).

A press on the footer arrives relayed, with no press in this frame, so this page
could never reach the clipboard or open a window from it. The HOST does the copy
or the open in the person's click and then sends the press with `carried`; the
page only says "Copied 3". A press that arrives without `carried` (the clipboard
refused the host) is answered "not taken" with a sentence pointing at Cmd+C in
the list, which always works. `[]` is declared
while no list is on screen.

### Faces

The assignee and reviewer markers draw people as tiny round avatars (16px),
overlapping by 4px, at most three and then `+N` (`src/view/faces.tsx`). The
pictures come from the host's reading (protocol 2.10.0 `people`, a map from
each login a row names to `{ name?, avatarUrl? }`); a person with no picture,
or whose picture fails to load, is their initials on a plain disc. Every
`<img>` has the person's name as its `alt`, `referrerpolicy="no-referrer"` and
`loading="lazy"`; the marker's `aria-label` and tooltip name everybody, not
only the three drawn. A reviewer's state is a badge shape on their face, so it
is never colour alone.

A picture is loaded only from the forge's own avatar hosts (`src/live/faces.ts`):

- GitHub: `avatars.githubusercontent.com`, nothing else.
- GitLab: the row's own GitLab host (its `/uploads/…` pictures) and
  `secure.gravatar.com`, which GitLab hands out for a person with no upload —
  on a GitLab row only.

Anything else (another host, `http:`, credentials in the URL) is refused in
`collect` and drawn as initials. The page's Content Security Policy says the
same: the first reading that names a source pins `img-src 'self'` plus exactly
those hosts as a `<meta http-equiv="Content-Security-Policy">`
(`pinImagePolicy`), and no picture is asked for before then or from a host it
does not name. It is pinned at run time because which GitLab a project reads
is known only from its reading, and once because a policy can be narrowed but
never widened: a later reading on a GitLab host the pinned policy does not name
shows initials until the page is loaded again.

The scope never narrows to nothing it has not read. No epic open, or a host that
refuses both questions, leaves the whole project on screen and the option says
`This epic (not read)`. An epic that names nothing in the reading draws its own
panel rather than "nothing matches what you asked for", because nobody asked.

Since 3.1.0 the scope follows the epic while it is open (issue #7), which is
`reacts: ['content']`. `context.content` says whose material changed and for
which epic; when any entry moves for
the open epic, whoever keeps the material — `contentStamp` — the page asks `steps.list` and `epic.get`
again, and only those. The list is re-scoped where it stands: the answer
replaces the epic's refs and nothing else, so the filters, the selection and
where the reader had scrolled to are as they were. A burst of changes while a
question is out is one more question after it, and a re-ask that fails leaves
the scope as it was. It needs a host that sends `context.content`
(Jalez/kehikko#40); under an older one the scope is read when the epic is
opened and on refresh, as before.

### The heading: how much, of what, and how old

`37 of 412 shown · this epic · read 6 d ago · 2 unread`. The age is the shared
reading's own `at` — when the host's reading last changed — never the moment the
page asked, and it is what `kehikot.refreshable` announces too. `unread` counts
the refs the reading names and has no row for (`missing[]`: not read yet, not
found, on no tracker this project reads, or its tracker failed), and the tooltip
lists each with why — a ref the epic names that is on no row would otherwise be
simply absent.

Under the heading, a source whose last read failed is named with its host and
repository, the host's error, and the age of the rows it gave before. The rows
stay. That is the state the old cache existed to draw — rows AND a sentence —
kept by the host now, per source, because "gitlab.example.org could not be
reached" is more use than "something failed" in a project that reads two.

### Focused on parts of the epic

An epic may be divided into parts, and a person may pick some of them out in
the host's bar. `context.parts` (protocol 0.29.0) lists every part of the open
epic with the refs the host says belong to it, and flags the picked ones; this
module says `reacts: ['parts']`.

- **Nothing picked** — an epic with no parts, no epic, a host that has never
  heard of parts — and the list is exactly what it was.
- **While any part is picked**, only the rows a picked part lists are drawn
  (`refInFocus`, the protocol's rule). A reference no part lists is outside
  every focus: counted, not shown. The scope, the toggles and the query narrow
  as before, on top.
- **Nothing announces it** while there is a row to draw: no second heading
  line, no count of what is outside. The host's bar shows the pick and the
  rows are the message. (`focusOf` in `src/live/sift.ts` still counts what the
  focus alone is hiding, only to tell an emptied list from an empty one.)
- **A focus that leaves no row** says one sentence where the rows would be —
  *Nothing in the picked part is in this list.* — and nothing else: no count,
  no names, no button.
- **`view.goto` to a row outside the focus** is answered `found: false` with
  that reason, and no filter is moved for it, because clearing the filters
  would not put the row on screen.

The focus is not a filter group. This module does not offer it, `filters.set`
does not move it, and "Show everything" does not clear it — which is why it is
counted on its own line rather than folded into `37 of 412 shown`.

### What did not change, deliberately

**A ref is still the string `gh#105`** — spelled the way the reading spells it
(`spellTrackerRef`), which is how Kehikot already wrote them. It goes out on
`selection.set` and other modules look things up by it.

**The selection round trip, the filters and the kept order are untouched.** A
click asks; the host answers by sending a context; the tick appears when that
comes back.

## Capabilities

`selection:set`, `filters:set`, `state:keep`, `epics:read`, `steps:read`,
`trackers:read`, `trackers:refresh` and `view:navigate`.

`filters:set` is there because two promises on this page need to ask for the
choice BACK: `view.goto`, which answers "go to `gh#105`" by clearing whatever is
hiding that row, and the one press that puts everything back. It is a request
rather than a permission: a host may decline, and the page draws the host's own
sentence when it does.

`trackers:refresh` is declared apart from reading because it SPENDS something:
the person's rate limit, on behalf of every module on the canvas.

`reacts` names `selection`, `containers`, `dispositions`, `tracker`, `content`
and `parts` — the kehikko pick, the picked-out containers the scope follows,
the marks people put on why a reference closed (which decide its `closed:*`
facet below), the shared reading moving, the open epic being edited, and the
parts of the epic picked out in the host's bar.

`storage: true` stays, though the door it protected is gone; `manifest.ts` and
`vite.config.ts` say why. The check is still one line:

```
curl -sI -H 'Origin: https://evil.example' http://127.0.0.1:7820/ | grep -i access-control
```

It must print nothing.

## When the reading is asked for

On the project **changing**, on `context.tracker.at` **moving**, and after a
**refresh**. Not on any other context, not on a timer of this module's own, and
never on a render.

Context carries the canvas's selection, so the host sends one after every
`selection.set`, including ours. Asking for four hundred rows on each would
rebuild the list per tick of a checkbox. So the question is keyed to the two
things that change its answer: which project, and when the host's reading last
changed.

The refresh control is the host's, and it arrives in two ways this module cannot
tell apart: a press, or an interval somebody set on that container. Both mean
`tracker.refresh`. A refresh that did not read everything — `failed`,
`declined`, or refused — puts the host's sentence above the list.

### The container stays usable while a read is in flight

`busy` is held beside `sight` rather than inside it. A read over rows already on
screen leaves them there, and only the host's refresh icon says something is
happening. `busy` is this page's question, a refresh it asked for, or the host
reading on its own account (`context.tracker.refreshing`).

The whole-container wait exists for exactly two cases: the question is out and
nothing is drawn, or the host answered with a reading that has never been read
(`at: null`) while a read is under way.

## The absences

The whole argument of this surface. There are many ways to have no rows and they
are not the same fact:

| | what it means |
|---|---|
| **Waiting for Kehikot…** | The page loaded under a second ago. A greeting may still come. |
| **Nothing is framing this page — open Issues & PRs in Kehikot.** | Nothing greeted it. There is no project, no reading, and nothing to list — which is not an empty list. |
| **No project is open — open one in Kehikot.** | Framed, and `projectPath` was null. Not a fault. |
| **Issues & PRs’ own server is not answering.** + Try again | The process that serves this page has stopped. The rows are the host’s, but a page whose server is gone cannot be reloaded or updated, so it says so. |
| **This page is older than its server — reloading…** | The server restarted since the page loaded. It reloads itself, once. |
| **Reading the trackers for \<project\>.** | The question is out, or the host is reading for the first time. The one honest whole-container wait. |
| **The host reads no tracker for this project.** | The reading has no sources. Not an empty tracker: nothing was read. |
| **This project's tracker has nothing in it.** | A reading of named sources, containing nothing. The one genuinely empty list — and if a source failed, it says so rather than claiming there is no work. |

And one the reader caused: **Nothing here matches what you asked for**, which
names how many exist and hands them all back with one press.

And one the host's bar caused: **Nothing in the picked part is in this list**,
when parts of the epic are picked out and every row is outside them. One
sentence, and the only thing this page says about the picked parts.

### And the failures, which are three sentences now

A tracker that could not be read is the host's to describe, per source, beside
the rows it gave before. What is left for this page to fail at is the
conversation with the host:

| | heading | offers to ask again |
|---|---|---|
| `unknown-method` | This host has no shared tracker reading. | no — asking twice will not teach it |
| `refused` | The host would not hand over its tracker reading. | yes, and shows the host's words |
| `unreadable` | The host's tracker reading could not be read. | yes |

A failure asking again over rows already on screen keeps the rows and says so
above them.

## No windowing, and the measurement behind that

`bun run dev/measure.tsx`, on this machine:

```
   50  rows  collect    0.3ms  sift    0.0ms  render    44.4ms    1001 DOM nodes (20.0 per row)
  400  rows  collect    0.4ms  sift    0.1ms  render   152.3ms    8001 DOM nodes (20.0 per row)
 1000  rows  collect    0.5ms  sift    0.2ms  render   301.5ms   20001 DOM nodes (20.0 per row)
 4000  rows  collect    1.6ms  sift    0.8ms  render  1150.4ms   80001 DOM nodes (20.0 per row)
```

Re-measured rather than carried forward: the table here read eleven elements per
row and forty milliseconds at four hundred, and that was true before the row grew
a checkbox and a tracker link. Twenty elements and a hundred and fifty
milliseconds is what it costs now, and saying so is cheaper than leaving a number
somebody would plan against.

Four hundred rows is twenty elements each, a sixth of a second of work under this
program's control, and a document of eight thousand nodes. None of those numbers
is where a browser struggles. The number that would have been —
paint and layout for four hundred rows nobody can see — is handed back to the
browser by `content-visibility: auto` with `contain-intrinsic-size` on each row:
it skips the work for rows far from the viewport, reserves their height so the
scrollbar does not lie, and **leaves every row in the document**.

That last clause is why a windowing library was not used. Windowing buys the
same saving by taking rows OUT of the document, and on this surface that breaks
the one promise it makes: a reference that is in the reading but not in the DOM
cannot be reached by the browser's own find, by a screen reader walking the
list, or by Ctrl+F — and a reader who searches for their issue, finds nothing,
and concludes it was never filed has been misled by the page. The measurement
says windowing is not needed at the four hundred this app asks for. The promise
says it would not be worth it if it were.

Caveat, stated because it matters: those numbers come from happy-dom, which does
not paint. They measure the work this program does, not the frame rate. What
they settle is that nothing here is doing anything expensive at four hundred
rows; the paint argument is settled by `content-visibility` rather than by them.

Four hundred is also what the host lists per source — the 400 most recent
issues and changes — so a project reading two sources can hand over somewhat
more, and the numbers above say that is still nothing expensive.

## One layout, and what a narrow column loses

Every row of a list is drawn on the same columns at the same x, whatever the
reading holds for it (`live/columns.ts`):

    checkbox · identifier · title · activity · labels · date · role · people · relation · markers · copy

The layout is worked out once per list, from the list's own width (a
`ResizeObserver` on the list, never the window) and from what its rows need
between them, and handed to every row. A row measures nothing about itself.
Until 3.33.2 it did: its middle was a `@container`, and a row with a relation
("Closed by gh#244") had a narrower middle than one without, so at one list
width the first kept its title while the second crossed the 28rem threshold,
put its identifier in a fixed column 45 to 85 pixels further right, and gave
the title's room to its last activity. (The relation's own fixed width was
undone by `not-sr-only`, which sets `width: auto`.)

- **The title wins the width.** It takes what is left; every other column is a
  fixed width. A text column is drawn only while the title keeps 208 pixels and
  30% of the list beside it.
- **Given up in order as the list narrows:** labels, date, role, activity,
  people, relation. By width alone, for the whole list. Everything is still in
  the row's `title`, in the order the wide layout would have drawn it, and the
  relation is still read aloud.
- **A column no row has anything for takes no room**, and one some row needs
  takes the same on every row: a mark a row has not got is an empty slot. The
  bell's is kept while any row's last activity is somebody else's, so pressing
  a bell moves nothing.
- **The identifier's column** is as wide as the longest in the list, in its own
  font's `ch`, right-aligned so the digits line up; up to 16 characters (9 in a
  narrow list), past which an identifier loses its repository, never its number.
- **Never dropped:** the identifier and the state. The identifier is what
  somebody is looking for, the state is what they came to check. From 24rem of
  the list the title (truncated) and the markers are drawn too; the markers say
  whether somebody already holds it.
- **Under 24rem, the identifier and the state on one line.** A container one or
  two canvas columns wide is a tall, thin list scanned for a number and whether
  it is done. Every row is the checkbox, the identifier and the state's glyph
  (its words are its label and tooltip), with a change's CI mark beside it: no
  title on screen, no text column, no faces, stack or bell, never two lines. The
  title leaves the screen through a container query on the list itself
  (`@container/list`, `TITLE_HIDDEN_UNDER` in `live/columns.ts`, never the
  window) and stays the row button's accessible name; pointing at or focusing
  the button shows the whole title in a tooltip, and the row's own `title` still
  says everything. A fresh row's identifier is bold, standing for the bold title
  it would have. The same 24rem `TITLE_FROM` draws the rest of the line, for
  what a stylesheet cannot reach: the columns, the marks, the line count and
  the tooltip, which is drawn outside the list.
- **A title the reading has not got** is said by the reference (`Pull request
  gh#230, title not read`), never by the last activity, and the host is asked
  to read it (`tracker.refresh` by ref), once while the page stands in its
  project.

### Compact rows: the slack goes

The fit starts from the list's width:

| List width | Fit starts at | What gives way |
| --- | --- | --- |
| under 240px | `tight` | The identifier and the state only; gaps and padding inside the row; the state in a 20px box, the CI mark's box under it |
| 240–319px | `narrow` | The same |
| 320–383px | `snug` | The identifier and the state only; the row's gaps; 24px marks |
| 384px and up | `wide` | Nothing; the title, the markers and the copy button are drawn |

From 384px, where the title is drawn, the fit folds further — `snug`, `narrow`,
`tight`: three faces per marker, then two, then **one** and `+N`, overlapping
further, marks in 20px boxes edge to edge — until the title has 144 pixels.
The `+N` always says how many more, and each marker's label names everybody.

From 384px a row is one line, 36 pixels, wherever that leaves the title 96. Where the
list's markers would not (a narrow list of stacked, reviewed changes), **every**
row of the list is two lines: the identifier and the title on the first, the
relation and the markers on the second. It used to be each row for itself, so a
list was a mix of heights.

The rows share widths rather than a `subgrid`, because each row is
`content-visibility: auto`, and a contained box's `subgrid` is ignored.

### Every filter is in the container's header, and the toolbar is gone

They used to be seven buttons and a text box in this app's own bar — `All ·
Issues · Changes`, `Any · Open · Merged · Closed`, and a query input — with a
whole essay about fitting them into 220 pixels and a `ResizeObserver` collapsing
them behind one labelled trigger below 21rem. Every one is a `kehikot.filters`
group now, drawn in the container's own header beside every other module's:
**Scope** (above); **Show only**, a set of switches — what is picked on the
canvas (`Picked here`), my role and how recently it moved (see *Show only*
below); **hide**; and the query — four, which is `LIMITS.FILTER_GROUPS`.

**`hide` is the shared ref facets**, one `toggles` group from
`kehikot-module-protocol/facets` where there used to be two single choices for
kind and state. A pair of single choices can only say a cell of their product,
and what people wanted was "hide closed MRs/PRs, keep closed issues": a closed
issue is usually finished work and a closed change usually abandoned. So each of
`open issues`, `closed issues`, `open MRs/PRs`, `closed MRs/PRs` and `merged
MRs/PRs` is its own toggle, and so is each reason a closed ref closed — `done`,
`won’t do`, `duplicates`, `superseded`, `closed, reason unknown`. The vocabulary
and the group id are the protocol's, so any module that offers the same toggles does so under
the same id and a choice means the same thing in every container.

The reason a ref closed comes from a person's mark when there is one
(`context.dispositions`), and otherwise from the tracker: GitHub's `stateReason`
on the row, and for a GitLab issue the row's `closedByMerge` — or a `closed-by`
link to a change the same reading has as merged. A change that is only part of
the issue never counts there. A closed ref with neither is "reason unknown" — a state
to settle, never counted as done. A row whose state nobody could read has no
facets and no toggle ever hides it.

The counts ride in the labels because the protocol has no count field —
`closed issues (12)` — and are of the whole reading, not of the scope. A facet
nothing has is not offered unless it is switched on. A choice a container stored
under the old `kind` and `state` groups narrows nothing; the host prunes it once
the new offer lands.

**The query is a `text` group**, which the protocol grew for this module. It had
refused free text twice, on the grounds that a text box in a container header
needs room a 220-pixel header does not have, needs focus and needs a keyboard.
Every clause of that is true of the header STRIP and none of it is true of the
control, which is a twenty-four-pixel button that opens a MENU — a floating layer
with its own width and its own focus scope. The refusal was right about the strip
and wrong about the feature. The label doubles as the input's placeholder and its
accessible name, so it says what this search looks at: `Number, title, label,
person or updated:2h`.

Two behaviours had to keep working across the move, and both did, because the
protocol also grew `filters.set` — a module asking for a WHOLE choice, where
`{ scope: 'all' }` is "clear the narrowing" (`{}` would leave the default scope
on):

- **`goto` still clears what is hiding its target**, and only when something is:
  a walk to a ref the epic names leaves the scope alone. There is nothing left
  here to clear locally, so all of it is asked for. It then reads what the host
  *settled* on, which is deliberately not what was asked for, and only answers
  `found: true` about a row that survives it.
- **One press still puts everything back.** It reaches every group, including
  the query — an empty string is how a text group says it is at rest.
  The host's own "Show everything" makes the same call; so does the button on the
  panel this app draws when the narrowing has hidden every row.

A host may decline — the container is pinned, or is not on the kehikko that is
open — and neither promise is allowed to be partly true. A declined clear draws
the host's own sentence above the list; a declined `goto` answers `found: false`
with it, so the reader gets the fallback link instead of a page where their
reference is not drawn.

**And this is the move that bought the room.** Moving the kind and the state
alone bought nothing at 220 pixels, which the previous version of this section
said plainly: the bar was two lines with the seven collapsed behind one trigger,
and two lines afterwards with the query, the order trigger, the count and Clear.
Moving the query is what let the bar go, and the header went with it. The reason
the owner gave was consistency, twice; the hundred pixels came as a consequence.

What went with the bar is the `ResizeObserver` and the two forms it chose
between. Nothing measures itself any more, and the CSS-only version's hazard —
two buttons called `Closed`, one of them unpressable, both reachable by the
browser's own find — is not a thing this module can have.

### Show only: what moved lately, among what is mine

"What moved since I last looked, among the ones that are mine to act on?"
(Jalez/kehikko#783). The `kehikko` group, which was a two-option choice for the
canvas pick, is a `toggles` group called **Show only** (`src/live/only.ts`):

- `Picked here` — what is picked on the kehikko, as before.
- `I’m assignee`, `I’m reviewer` — the host's `myRoles`; reviewer is asked or
  done, because somebody who reviewed still has new commits to look at. Both on
  is either role. Offered only while the reading says who you are.
- `Updated in 30 min`, `1 h`, `6 h`, `today` — the row's latest activity:
  the newest of `updatedAt` (which a tracker moves on a comment, a label, an
  edit or a state change), the host's `lastActivity`, the last push, the merge
  or the close. Two spans on is the wider one. A row the reading gives no time
  for is never counted as recent. A **custom span** is typed into the query:
  `updated:90m`, `updated:2h`, `updated:3d`, `updated:1w`, `updated:today`
  (`<` after the colon is read too); it is not a word to match, and narrows on
  top of the switches.

The kinds combine with each other and with every other group: Scope on "This
epic", `I’m reviewer` and `Updated in 6 h` is the epic's changes I review that
moved in the last six hours. The heading and the footer say the switches after
the scope — `2 of 40 shown · this epic · reviewer · updated in 6 h` — and the
host keeps the choice per container, so it survives a reload like every other
filter here.

Why one group and not two: `LIMITS.FILTER_GROUPS` is four and all four were
spent, and raising it would make every released host refuse this module's
offer. A role in Scope could not combine with "This epic", and `hide` is the
protocol's facets. The pick was a switch spelled as a choice; as a set of
switches it has room for the rest. Its id stayed `kehikko`; a pick stored
before is a string the host now reads as nothing on, so it is pressed once
more.

Nothing new is asked of a tracker and nothing ticks: "now" is taken when the
choice or the reading changes, so a row leaving a 30-minute window goes at the
next reading, and the counts in the labels are as of then.

### The order is the View menu's "Sort by"

Five orders — `Recent`, `Oldest`, `Number`, `State`, `Kind` — declared as one
`kehikot.header` switch (`orderItem` in `src/live/order.ts`), which the host draws
in the container's View menu beside the filters. It was five buttons on column
headings (issue #18: "Wasting space with the sort by column"), and the row they
needed cost its height and a set of spacer cells at every width.

It is a header switch rather than a filter group, and the old reasoning still
holds: **a filter hides rows and an order does not**, so the order is not offered
as a `kehikot.filters` group, which is where a reader looks when a list seems
short. The module owns the state, declares the header again after every press,
and still remembers the chosen order through `state.set`. An agent may press it
(`agents: true`); it is only a view choice. Every order is reachable at any
width through the host's own menu, by keyboard.

### What is left, at 220 pixels

The table, and one heading row of about twenty pixels carrying only the count. Where there were two rows of chrome and a header — about
a hundred pixels over a list that had three hundred to divide — there is now one
line, and it is the table's heading rather than a strip of controls above it.

The count could not move and did not: `37 of 412 shown` is drawn by this module,
from numbers only this module can count, because the host sees rows it does not
render in a document it cannot read. A host can say THAT something is narrowed —
it fills in its funnel icon — and it cannot say how much. Hiding rows without
saying how many is the exact thing `live/sift.ts` exists to prevent, so the count
sits in the title column, the one cell no width drops, and shortens to `37/412`
below 24rem rather than disappearing.

### The header is gone, and the freshness line went with it

A project name, a freshness line and a Refresh button used to wrap across a row
of their own here, because none of the three shortens. All three moved.

The refresh and the freshness are `kehikot.refreshable` now: this module says it
can be read again and **when its reading was taken** — the shared reading's own
`at` — and the host draws the button, the sentence and an auto-refresh interval
it stores per container. A press is `tracker.refresh`; see above.

The project name is a prefix on the count in the table's heading, shown from
24rem up, with the full path on the heading's own `title` at every width. That is
the rule every row already keeps: what a narrow container takes away is still on
the tooltip. The full path is never dropped from a failure panel, because a fix
for one of those happens in a terminal.

### The order survives a reload, and it is the only thing this module keeps

The format lives entirely in `src/live/keep.ts` and is read as defensively as
anything else off the wire — a version that no longer matches, a field naming an
order that no longer exists, or a string that is not JSON all read as "nothing
kept" rather than half-applying.

The kind, the state and the query are *not* in it, and the version has gone up
twice for that: to 2 when the kind and the state moved, to 3 when the query did.
The host holds all three per container now, so a copy in this string would be two
memories of one setting, written at different moments by different programs. A
string in an older shape is dropped whole rather than read in part — a remembered
narrowing partly applied is a page in a state nobody chose, and it looks exactly
like a page that is working.

The selection is *not* in it either, for the same family of reason, and neither
is the auto-refresh interval. Both are facts about a container or a canvas rather
than about this module. What is left is the order, which is not a filter, hides
nothing, and is therefore nothing the host draws or remembers.

### The absences scroll too

Every panel in `absence.tsx` is the whole of a container when it is drawn, and one of
them is three paragraphs long. At 220×340 the last of those paragraphs — the one
that says what to do about the situation — was below the bottom edge with nothing
to scroll. Each panel is now its own scroller inside the frame, which is the
shape the list already had; see the note about `h-full` in `main.tsx`.

Measured in Chromium at 220, 280, 320, 400 and 1200 pixels, in both themes,
against the real tracker of `~/Projects/kehikko` — 83 issues and 63 pull
requests, 146 rows: no page scrolls sideways at any width, every row is in the
document, and each failure state draws its own heading in both themes.

## Picking references out

A plain click on a row **selects it**; the checkbox beside it adds and removes.
Clicking the one selected row again clears the selection, which is why there is
no clear button — an empty `refs` is a real call, and it is the only way to say
"nothing is selected".

The selection this page draws is the one the host stated, never the one it asked
for. `selection.set` goes out, the host relays it into the `kehikot.context` every
framed module receives, and the tick appears when that comes back. Measured
against the real host: one request per click, the context 45ms later, the tick
25ms after that, and `data-selected` still `false` at the instant the context
landed. An optimistic tick would be this page asserting a canvas-wide fact on its
own authority, and it would disagree with the host in exactly the cases that
matter — a refusal, a clamp, a second module changing it in the same breath.

The call carries **refs and nothing else**. This page knows `gh#105` is a pull
request, because the reading's row says `kind: 'change'`; the protocol forbids
sending that, because a host can vouch that these
are the refs somebody picked and cannot vouch for what they are.

Opening the tracker was the whole-row click and is now an external-link icon at
the end of every row, named in its tooltip. The cheap, repeated, in-place act got
the click area; the rare, one-way one got a visible affordance. A row whose
reading carried no link draws the icon dimmed and inert with a tooltip saying so,
rather than leaving a gap that reads as a rendering failure.

### Changes are visible and say they are changes

GitLab spells the difference into the identifier — `#41` against `!41` — and
GitHub numbers issues and pull requests in one sequence and spells them both
`gh#`. So a change carries a mark and an issue does not — a glyph on a handful of
rows is those rows standing out, where a glyph on all of them is a column of
noise — and the row's tooltip names it in the tracker's own word, "pull request"
or "merge request", rather than in the filter's word. Nobody has ever gone
looking for "a change".

The row's `kind` is the only thing that says which it is. Parsing `gh#41` to
decide would be this app guessing at a fact the tracker handed it.

## Layout of the program

```
manifest.ts             what this app says about itself; parsed at load
doors.ts                what this app answers, for one request; holds no socket
vite.config.ts          the protocol's doors() — page, manifest, health check — on one origin
run.sh                  how a host starts it, and how a person does
src/wire/use-kehikot.ts the protocol's useHost, plus what is this app's: the states of knowing, and when a question is asked
src/live/ask.ts         tracker.get and tracker.refresh, and every way their answers can disappoint
src/live/collect.ts     the shared reading's rows -> rows, and the promise that none is dropped
src/live/sift.ts        the only place a row may be hidden, all three groups offered to the header, and why
src/live/order.ts       five orders, and where a value the reading lacks belongs
src/live/keep.ts        the one setting this module still owns, and how it is distrusted
src/live/markers.ts     the stack, who holds it, and activity by somebody else: every marker's sentence
src/live/one-up.ts      when one card at a time, its order, and what each kehikko has seen
src/live/item-menu.ts   what the right-click menu copies
src/live/faces.ts       people's faces: which avatar hosts are allowed, the image policy, initials, column widths
src/live/sight.ts       the states of knowing
src/view/               the row and its markers, the list, the table’s heading, failing sources, and the words for absence
dev/stub-host.ts        a host that is not one, for looking at all of the above
dev/measure.tsx         the numbers in this file
```

## Tests

`bun test` — 314 of them, and none needs a host, a login, or a network. The
host is a function in `test/ask.test.ts` and a stand-in on the real bridge in
`test/app.test.tsx`; the readings it answers with are built in
`test/fixtures.ts` and checked against the protocol's own schemas. The host side
of the shared reading is Jalez/kehikko#25.

- `test/collect.test.ts` holds the promise: every row of the reading that names
  a ref becomes a row, a row the schema refuses is drawn as unreadable rather
  than dropped, GitHub and GitLab list together, and a row is a `Sighting` with
  nothing translated.
- `test/ask.test.ts` holds that both questions are ones the protocol accepts —
  `{ project: true }`, and `within: TRACKER_REFRESH_WITHIN_MS` on a refresh —
  and throws every refusal and malformed answer at the page's half.
- `test/doors.test.ts` holds that the server answers the health check and that
  no door reading a tracker has come back.
- `test/absence.test.tsx` holds the words, word for word, and holds that every
  failure kind has a heading and a "what this is not" that no other kind shares.
- `test/app.test.tsx` drives the whole composition through the real bridge: the
  greeting, the read, the selection round trip — the request goes, nothing is
  ticked, the context comes back, and only then is the row selected — that a
  context which changes only the selection asks nothing, that a context naming
  a different epic asks nothing either, that `context.tracker.at` moving does
  ask, that nothing is asked on a timer, that a refresh is `tracker.refresh`
  followed by the reading, and that the rows stay on screen while a refresh is
  in flight. It also holds both round trips with the host: that
  nothing is offered before there is a reading, that the counts are in the
  labels and the third group is the typed query, that one press asks for all
  three back, that a `goto` over a row the header is hiding asks — and answers
  `found: false` with the host's own sentence when the host says no — and that
  the reading's own `at` is ANNOUNCED rather than left for the host to guess
  from when it last asked.
- `test/order.test.ts` holds every order to being a permutation and holds the two
  judgement calls. `test/keep.test.ts` throws nine kinds of rubbish at what the
  host hands back. `test/narrow.test.tsx` holds which pieces of a row are allowed
  to carry a hiding rule at all — never the identifier or the state; the title
  only under 24rem of the list, through the list's container query, and then in
  the accessible name and a tooltip on focus — that the row is one line, and
  that no threshold is a viewport one. `test/columns.test.tsx` holds the narrow
  line itself (the identifier, the state and CI, nothing else, one line) and
  that the query and `TITLE_FROM` are one boundary; `visual/shoot.mjs` holds it
  in a real browser at 380, 280 and 200 px (no row taller than one line, no
  title on screen, the tooltip on focus) and photographs it. Its
  second half is the table's heading: that the count always names both numbers,
  that the whole of it is on the heading's own `title`, and that every order —
  including the two whose column a narrow row drops — stays reachable.
- `test/markers.test.tsx` holds the stack order (bottom first whatever order the
  reading gave, a fork after the change it shares, a missing change ending the
  walk), that pressing an entry of the stack selects it, the review word and the
  assigned sentence, and the activity marker: somebody else draws it, the person
  themselves does not, and a host that does not know who the person is draws
  nothing.
- `test/faces.test.tsx` holds the faces: the avatar shown (16px, lazy, no
  referrer, `alt` the name), initials when there is no picture or it fails to
  load, a picture on a disallowed host refused, nothing loaded before the image
  policy is pinned or from a host it does not name, the policy itself (exactly
  the avatar hosts, pinned once), overlap and `+N`, every reviewer's state badge
  a different shape, and the faces columns as wide as the list needs.
- The parts focus is held in three places: `test/sift.test.ts` (what narrows,
  that a ref in no part is outside, that the count is of what the rest of the
  narrowing would draw), `test/narrow.test.tsx` (the heading draws nothing
  about picked parts), and
  `test/app.test.tsx` (that `context.parts` reaches the rows through the real
  bridge, that a later context re-draws them, and that a `goto` outside the
  focus is refused without moving a filter). None of it has been run in a real
  host.

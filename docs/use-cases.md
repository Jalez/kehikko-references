# Issues & PRs use cases

Run `bun test behaviour` to check the index and execute every scenario. Run
`TZ=Europe/Helsinki bun test behaviour/recap.test.tsx` to exercise local
midnight after the spring clock change in a zone ahead of UTC.

Each UC identifies one scenario or outline. Put its tag (for example,
`@UC-001`) directly above the declaration so Use Cases can find it.
The title starts with the same ID (`UC-001`). Each example runs separately
with the same UC and a fresh setup. Keep the ID when editing a scenario
and update its title here. The feature links give the exact steps.

## Let an agent select references I can inspect and change

[Steps](../behaviour/agent-selection.test.tsx)

| UC | Scenario |
| --- | --- |
| [UC-001](../behaviour/agent-selection.feature) | The agent's references replace what was selected |
| [UC-002](../behaviour/agent-selection.feature) | The agent is told which it could not select, and why |
| [UC-003](../behaviour/agent-selection.feature) | Nothing it names is in the project, so the selection stays |
| [UC-004](../behaviour/agent-selection.feature) | More than 32 references are refused whole |
| [UC-005](../behaviour/agent-selection.feature) | An empty list clears the selection |
| [UC-006](../behaviour/agent-selection.feature) | The person changes the agent's selection with a tick, as any other |
| [UC-007](../behaviour/agent-selection.feature) | The person clears it with the usual Clear selection |
| [UC-008](../behaviour/agent-selection.feature) | The person copies it as usual |
| [UC-009](../behaviour/agent-selection.feature) | With no list open, the agent is told so |

## Choose what to copy and how to format it

[Steps](../behaviour/copy.test.tsx)

| UC | Scenario |
| --- | --- |
| [UC-010](../behaviour/copy.feature) | The ⋯ menu holds the checklist and one Copy |
| [UC-011](../behaviour/copy.feature) | Copy, as it was: the selected references with links and titles |
| [UC-012](../behaviour/copy.feature) | Copy ids, as it was: untick "Titles and links" |
| [UC-013](../behaviour/copy.feature) | Copy with stack, as it was: tick "Stack tree" |
| [UC-014](../behaviour/copy.feature) | Copy ids with stack, as it was: untick "Titles and links", tick "Stack tree" |
| [UC-015](../behaviour/copy.feature) | Copy list, as it was: the selection by space |
| [UC-016](../behaviour/copy.feature) | Copy list of everything shown, as it was: untick "Only the selected", tick "By space" |
| [UC-017](../behaviour/copy.feature) | Copy ready for review, as it was: ready only, by space, with reviewers |
| [UC-018](../behaviour/copy.feature) | With nothing selected there is no "Only the selected", and Copy takes what is shown |
| [UC-019](../behaviour/copy.feature) | The ticks are kept for the container |
| [UC-020](../behaviour/copy.feature) | Where the page draws its own bar, the same checklist is one keyboard menu |
| [UC-021](../behaviour/copy.feature) | The checklist and Copy are in the footer's ⋯ at &lt;width&gt; pixels |
| [UC-022](../behaviour/copy.feature) | A host before the ⋯ mark puts the checklist and Copy in its row at 380 pixels |
| [UC-023](../behaviour/copy.feature) | An agent's list for review is the same copy |

## Find and group references by their place in the project

[Steps](../behaviour/spaces.test.tsx)

| UC | Scenario |
| --- | --- |
| [UC-024](../behaviour/spaces.feature) | The Space column shows the whole path, at any depth |
| [UC-025](../behaviour/spaces.feature) | Sort by Space puts the list in the tree's order, with no space last |
| [UC-026](../behaviour/spaces.feature) | Group by space rolls descendants into each child, with no space last |
| [UC-027](../behaviour/spaces.feature) | Where the Space column drops, the headings still say the space |
| [UC-028](../behaviour/spaces.feature) | The choice is kept for the container |
| [UC-029](../behaviour/spaces.feature) | The copy by space has the same headings as the list |

## Check daily merges and whether the history supports a comparison

[Steps](../behaviour/recap.test.tsx)

| UC | Scenario |
| --- | --- |
| [UC-030](../behaviour/recap.feature) | Verified empty history shows zero |
| [UC-031](../behaviour/recap.feature) | Incomplete history leaves empty days unknown |
| [UC-032](../behaviour/recap.feature) | Known merges in incomplete history are a lower bound |
| [UC-033](../behaviour/recap.feature) | Local midnight separates yesterday's merges from today's |

## Review lists

| UC | Scenario |
| --- | --- |
| [UC-034](../behaviour/copy.feature) | Select ready changes and see why the rest wait |
| [UC-035](../behaviour/copy.feature) | Select a reviewer's outstanding changes by part of a name |
| [UC-036](../behaviour/copy.feature) | An earlier comment in partial history cannot establish a re-review |
| [UC-037](../behaviour/review-again.feature) | Explain a push after review independently of CI |

import { events, publish } from 'kehikot-module-protocol/serve'

import { PICKS_PATH, picksTopic, type AgentPick } from '../src/live/agent-pick.ts'

/**
 * The stream an open page follows to hear an agent's pick (Jalez/kehikko#1107), one topic per
 * project. It sends nothing as it opens: a pick is an act made once, at the moment it is made, so a
 * page that reconnects, or opens later, does not select it again over whatever the person picked
 * since. `select_references` publishes to it and is told how many pages heard.
 */
export const PICKS_STREAM = events((path, query) => {
  const project = query.get('project')
  return path === PICKS_PATH && project ? { topic: picksTopic(project) } : null
})

/** Send a pick to every page open on the project; how many it reached. */
export const publishPick = (project: string, pick: AgentPick): number => publish(picksTopic(project), pick)

import { subscribe } from 'kehikot-module-protocol/client'

import { PICKS_PATH, pickOf, type AgentPick } from '@/live/agent-pick.ts'

/**
 * Follow the agent picks published for a project (`server/picks.ts`, Jalez/kehikko#1107). Kept open
 * while the page is hidden: a container in a window behind another is still on the kehikko, and
 * a pick made then is meant for it. Returns the function that stops following.
 */
export const PICKS: { EventSource?: typeof EventSource } = {}

export function followPicks(project: string, onPick: (pick: AgentPick) => void): () => void {
  return subscribe(
    `.${PICKS_PATH}?project=${encodeURIComponent(project)}`,
    (data: unknown) => {
      const pick = pickOf(data)
      if (pick) onPick(pick)
    },
    { whileHidden: true, ...(PICKS.EventSource ? { EventSource: PICKS.EventSource } : {}) },
  )
}

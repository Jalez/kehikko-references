import { LIVE_MOST, livesIn, type LiveReader } from '@/live/live-check.ts'

/**
 * The page's question to its own server for whether changes merge right now (#89, `server/live.ts`).
 * Same origin. On any failure nothing is answered, and each change is then said as not checked.
 */
export function liveReader(project: string | null, fetcher: typeof fetch = fetch): LiveReader {
  return async (asks) => {
    if (!project || !asks.length) return new Map()
    try {
      const response = await fetcher('/api/live', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ project, changes: asks.slice(0, LIVE_MOST) }),
      })
      return response.ok ? livesIn(((await response.json()) as { live?: unknown }).live) : new Map()
    } catch {
      return new Map()
    }
  }
}

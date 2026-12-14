import type { Readers } from '@/live/enrich.ts'

/**
 * The page's question to its own server for the third and fourth reviewer rules (Jalez/kehikko#880):
 * who owns, and who committed most to, a change's files, read in the project's folder
 * (`server/owners.ts`). Same origin; the server reads only a project the host holds. Null on any
 * failure: the reviewer is then said as nobody, never guessed.
 */
export function ownersReader(project: string | null, fetcher: typeof fetch = fetch): Readers['owners'] {
  return async (files, author) => {
    if (!project) return null
    try {
      const response = await fetcher('/api/owners', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ project, files, author }),
      })
      if (!response.ok) return null
      const body = (await response.json()) as { owners?: unknown; committers?: unknown }
      return {
        owners: Array.isArray(body.owners) ? (body.owners as { login: string; path: string }[]) : [],
        committers: Array.isArray(body.committers) ? (body.committers as { login: string; count: number }[]) : [],
      }
    } catch {
      return null
    }
  }
}

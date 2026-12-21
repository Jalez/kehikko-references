import { useEffect, useMemo, useRef, useState } from 'react'
import { isWebAddress } from 'kehikot-module-protocol'
import { ranges, recap, repository, type RangeDays } from '@/live/recap.ts'
import type { Held } from '@/live/sight.ts'

const label = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
const dates = (days: { date: Date }[]) =>
  days[0]!.date.toLocaleDateString() + ' – ' + days.at(-1)!.date.toLocaleDateString()

interface Props {
  project: string
  held: Held
  load: (now: Date) => Promise<Held | null>
  close: () => void
}

function useMergeHistory(load: Props['load'], fallback: Held) {
  const [now] = useState(() => new Date())
  const [result, setResult] = useState<Held | null>()
  useEffect(() => {
    let active = true
    void Promise.resolve().then(async () => {
      if (!active) return
      const answer = await load(now)
      if (active) setResult(answer)
    })
    return () => { active = false }
  }, [load, now])
  const held = result ?? fallback
  const omitted = result ? fallback.sources.filter(s => !result.sources.some(r =>
    r.tracker === s.tracker && repository(r).toLowerCase() === repository(s).toLowerCase())) : []
  const verified = !!result && !omitted.length
  return { now, held, result, omitted, verified }
}

function useRecapDialog(range: RangeDays) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current!
    const before = document.activeElement
    element.showModal()
    return () => {
      element.close()
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true })
    }
  }, [])

  useEffect(() => {
    dialog.current?.querySelector('[aria-controls="recap-changes"][aria-pressed="true"]')
      ?.scrollIntoView?.({ block: 'nearest' })
  }, [range])

  return dialog
}

export function Recap({ project, held: fallback, load, close }: Props) {
  const { now, held, result, omitted, verified } = useMergeHistory(load, fallback)
  const [range, setRange] = useState<RangeDays>(7)
  const dialog = useRecapDialog(range)
  const [picked, pick] = useState('')
  const { current, previous, repos, complete, uncertain } = useMemo(() => recap(held, now, range, verified), [held, now, range, verified])
  const day = current.days.find(d => d.key === picked) ?? current.days.at(-1)!
  const peak = Math.max(1, ...current.days.map(d => d.rows.length))
  const count = (n: number) => complete ? String(n) : n ? n + '+' : '—'
  const difference = current.total - previous.total

  return <dialog ref={dialog} aria-labelledby="recap-heading" onCancel={close}
    className="m-auto w-[min(96vw,64rem)] max-w-full max-h-[94dvh] rounded-xl border bg-background text-foreground shadow-xl backdrop:bg-black/50">
    <div className="@container p-4 text-sm">
      <header className="flex items-center justify-between gap-2">
        <h2 id="recap-heading" className="text-xl font-semibold">Merge recap</h2>
        <button className="rounded border px-3 py-1 hover:bg-muted" onClick={close}>Close</button>
      </header>
      <p className="mt-2 break-all font-medium">{project}</p>
      <p className="break-words text-muted-foreground">{repos.join(' · ') || 'No repositories reported'}</p>
      <p className="my-2 text-xs text-muted-foreground">Local dates · {Intl.DateTimeFormat().resolvedOptions().timeZone}
        {held.at && ' · Read ' + new Date(held.at).toLocaleString()}</p>
      <div role="group" aria-label="Period ending today" className="flex flex-wrap gap-1">
        {ranges.map(n => <button key={n} aria-pressed={range === n} onClick={() => setRange(n)}
          className="rounded border px-3 py-1 aria-pressed:bg-primary aria-pressed:text-primary-foreground">{n} days</button>)}
      </div>
      <div aria-live="polite" className="my-3 flex flex-wrap items-baseline gap-x-6 tabular-nums">
        <p><strong className="text-2xl">{count(current.total)}</strong> merged · {dates(current.days)}</p>
        <p>Previous {dates(previous.days)} · {count(previous.total)}
          {complete && ' (' + (difference > 0 ? '+' : '') + difference + ' this period)'}</p>
      </div>
      {!complete && <div role="status" className="mb-3 rounded bg-muted p-2">
        {result === undefined ? 'Checking merge history… ' : result === null ? 'Using the project reading. ' : ''}
        Incomplete history. + means at least this many merges. — means unknown. The project reading may omit changes, so the periods cannot be compared reliably.
        {omitted.map(s => <p key={repository(s)}>{repository(s)} · Missing from merge history</p>)}
        {uncertain && ' Some records lack a usable merge date or conflict.'}
        {held.sources.filter(s => s.error || !s.at || !s.listed).map(s =>
          <p key={repository(s)}>{repository(s)} · {s.error || (!s.at ? 'Never read' : 'Named items only')}</p>)}
      </div>}
      <div className="grid gap-4 @2xl:grid-cols-2">
        <div role="group" aria-label="Daily merges" className="max-h-[48dvh] overflow-auto p-1">
          {current.days.map(d => <button key={d.key} aria-pressed={d === day} aria-controls="recap-changes"
            aria-label={d.key + ', ' + (complete ? d.rows.length : d.rows.length ? 'at least ' + d.rows.length : 'unknown') + (d.rows.length === 1 ? ' merge' : ' merges')}
            className="flex w-full items-center gap-2 rounded border border-transparent p-2 text-left hover:bg-muted aria-pressed:border-foreground aria-pressed:bg-muted"
            onClick={() => pick(d.key)}>
            <time className="w-28" dateTime={d.key}>{label.format(d.date)}</time>
            <span className="flex-1"><span className="block h-3 rounded-r bg-primary" style={{ width: d.rows.length / peak * 100 + '%' }} /></span>
            <strong className="min-w-8 text-right tabular-nums">{count(d.rows.length)}</strong>
          </button>)}
        </div>
        <section id="recap-changes" aria-live="polite" className="max-h-[48dvh] min-w-0 overflow-auto border-t p-1 pt-2">
          <h3 className="font-semibold">{label.format(day.date)} · {count(day.rows.length)} merged</h3>
          {!day.rows.length && <p>{complete ? 'No merges.' : 'No merges recorded. History is incomplete.'}</p>}
          <ul className="divide-y">{day.rows.map(row => <li key={row.tracker + repository(row) + '#' + row.number} className="break-words py-2">
            <p className="text-xs text-muted-foreground">{repository(row)} · {row.tracker === 'github' ? 'PR #' : 'MR !'}{row.number}</p>
            {row.url && isWebAddress(row.url)
              ? <a href={row.url} target="_blank" rel="noopener noreferrer" className="underline">{row.title || row.ref}</a>
              : row.title || row.ref}
          </li>)}</ul>
        </section>
      </div>
    </div>
  </dialog>
}

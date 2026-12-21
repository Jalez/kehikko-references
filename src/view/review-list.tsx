import { useEffect, useRef, useState } from 'react'
import { allShown } from '../live/select-all.ts'
import { reviewList, type ReviewList } from '../live/review-list.ts'
import type { Reference } from '../live/reference.ts'
import type { CopyAsks } from '../live/copy-choice.ts'

interface Props {
  rows: readonly Reference[]
  asks: CopyAsks
  select: (refs: string[]) => void
  close: () => void
}

export function ReviewDialog({ rows, asks, select, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState('')
  const [label, setLabel] = useState('')
  const [answer, setAnswer] = useState<ReviewList>()
  const [busy, setBusy] = useState(false)
  const generation = useRef(0)
  useEffect(() => { dialog.current?.showModal() }, [])
  useEffect(() => {
    generation.current++
    setBusy(false)
    setAnswer(undefined)
  }, [rows, name, label])
  async function check(reviewer?: string) {
    const token = ++generation.current
    setBusy(true)
    setAnswer(undefined)
    const result = await reviewList(rows, reviewer, label, asks)
    if (token !== generation.current) return
    setBusy(false)
    setAnswer(result)
  }
  const pick = answer && allShown([], answer.rows)
  const held = answer && [...answer.blocked, ...answer.unsure]
  const labels = [...new Set(rows.flatMap(row => row.labels))].sort()
  return (
    <dialog ref={dialog} onClose={close} aria-label="Review lists" className="m-auto max-h-[90vh] w-[95%] max-w-lg overflow-auto rounded-md border bg-background p-3 text-sm text-foreground backdrop:bg-black/30">
      <div className="flex flex-col gap-2">
        <div className="flex justify-between"><strong>Review shown changes</strong><button onClick={close}>Close</button></div>
        <label>Label <select className="max-w-full border" value={label} onChange={e => setLabel(e.target.value)}>
          <option value="">All labels</option>
          {labels.map(one => <option key={one}>{one}</option>)}
        </select></label>
        <button className="rounded border p-1" disabled={busy} onClick={() => check()}>Ready for review</button>
        <form className="flex flex-wrap gap-1" onSubmit={e => { e.preventDefault(); if (name.trim()) void check(name) }}>
          <input className="min-w-0 flex-1 border p-1" aria-label="Reviewer" placeholder="Name or @login" value={name} onChange={e => setName(e.target.value)} />
          <button className="rounded border p-1" disabled={busy || !name.trim()}>Needs a re-review</button>
        </form>
        {busy && <p role="status">Checking changes…</p>}
        {answer?.message && <strong>{answer.message}</strong>}
        {answer?.choices?.map(choice => <button className="rounded border p-1" key={choice.id} onClick={() => check(choice.id)}>{choice.label}</button>)}
        {answer && !answer.choices && <>
          <strong>{answer.rows.length} matches</strong>
          {answer.rows.map(row => <p key={row.key}>{row.ref} {row.title} {answer.reasons.get(row.ref)}</p>)}
          {pick && (pick.refused ? <p>{pick.refused}</p> :
            <button className="rounded border p-1" onClick={() => { select(pick.refs); close() }}>Replace selection with matches</button>)}
          {!!held?.length && <strong>Held back</strong>}
          {held?.map(one => <p key={one.ref}>{one.ref} · {one.why}</p>)}
        </>}
      </div>
    </dialog>
  )
}

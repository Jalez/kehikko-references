import { PIPELINE_WORD } from '../live/pipeline.ts'
import type { Reference } from '../live/reference.ts'

const commit = (value?: string) => value && /^[a-f0-9]{7,64}$/i.test(value) ? value : undefined

function diff(row: Reference, reviewed?: string, head?: string) {
  const url = row.url
  if (!head) reviewed = undefined
  if (!url || !/^https?:\/\/[^?#]+$/.test(url)) return null
  if (row.origin === 'gitlab' && /\/-\/merge_requests\/\d+$/.test(url))
    return url + '/diffs' + (reviewed ? '?start_sha=' + reviewed : '')
  if (row.origin !== 'github' || !/\/pull\/\d+$/.test(url)) return null
  // A force push may have removed the reviewed commit from the PR.
  return reviewed && head ? url.replace(/\/pull\/\d+$/, '/compare/') + reviewed + '..' + head : url + '/files'
}

export function ReviewAgain({ row }: { row: Reference }) {
  if (row.kind !== 'change' || row.state !== 'open' || !row.lastPushAt) return null
  const pushed = Date.parse(row.lastPushAt)
  const head = commit(row.headSha)
  const notices = row.reviewers?.map(person => {
    if (!person.reviewedAt || !(pushed > Date.parse(person.reviewedAt))) return null
    const reviewed = commit(person.reviewedSha)
    if (reviewed && reviewed.toLowerCase() === head?.toLowerCase()) return null
    const action = person.state === 'approved' ? 'approved' : person.state === 'changes' ? 'asked for changes' : 'reviewed'
    const href = diff(row, reviewed, head)
    const range = reviewed && head
    return <div key={person.login}>
      {!person.historyComplete && "Review history incomplete · "}
      New commits since @{person.login} {action} · Reviewed {reviewed?.slice(0, 10) ?? 'an unknown commit'},
      {' '}head now {head?.slice(0, 10) ?? 'an unknown commit'} · CI {row.pipeline && head && row.pipelineSha === head ? PIPELINE_WORD[row.pipeline.state] : 'unknown'}
      {href && <> · <a className="underline" href={href} target="_blank" rel="noopener noreferrer">{range ? 'Changes since review' : 'All changes'}</a></>}
    </div>
  }).filter(Boolean)
  return notices?.length ? <div role="cell" className="col-span-full min-w-0 px-2 pb-2 text-xs break-words">{notices}</div> : null
}

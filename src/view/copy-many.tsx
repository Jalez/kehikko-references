import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'

import type { Copied } from '@/live/copy.ts'

/**
 * What copying several references at once shares: whether the row's own copy takes its
 * stack, every row's address, when ⌘C is this page's, and what a copy said.
 *
 * Drawn in the page, never as a header item: a header press reaches this page as
 * a message, and a clipboard write needs the person's own press in this frame.
 */

/**
 * Whether a copy takes the stacks along: the person's choice, kept per space (`live/keep.ts`)
 * and put beside the copy acts (the selection menu, the footer's toggle, the item menu). The row's
 * own copy button reads it from here. Off unless turned on.
 */
export const StackChoice = createContext(false)
export const useStackChoice = () => useContext(StackChoice)

/**
 * Every row of the reading's web URL, by ref (`urlsOf`): what a copy with its stack links
 * the members from, so a change that was not copied is still a link. The page provides it.
 */
export const ReadingUrls = createContext<ReadonlyMap<string, string>>(new Map())
export const useReadingUrls = () => useContext(ReadingUrls)

/** The parts of a keydown this rule reads; a real `KeyboardEvent` is one. */
export interface CopyKey {
  key: string
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
  defaultPrevented: boolean
  target: EventTarget | null
}

/**
 * Whether Cmd+C (Ctrl+C) copies the selected rows instead of doing what it would.
 *
 * Only when nothing else wants the key: no text is selected (then the person is
 * copying that text), focus is not in a field, and focus is in the list or on
 * nothing in particular (the page's body: WebKit does not focus a button on a
 * mouse click, so after clicking a row focus is the body).
 */
export function takesCopyKey(event: CopyKey, list: Element | null, textSelected: boolean): boolean {
  if (event.defaultPrevented || textSelected) return false
  if (event.key.toLowerCase() !== 'c' || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return false
  const target = event.target
  if (!target || typeof (target as Element).closest !== 'function') return false
  const element = target as Element
  if (element.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return false
  return element === element.ownerDocument.body || (list !== null && list.contains(element))
}

/**
 * What a copy said a moment ago: `copied` is what was copied — how many, how many stacks came along, the
 * text, and what was left out — for a few seconds after, or null. One place, so the bar, the footer and ⌘C
 * say the same. The copy itself is `buildCopy`'s (`live/copy-choice.ts`); this only says it.
 */
export function useCopied() {
  const [copied, setCopied] = useState<Copied | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), [])
  const say = useCallback((what: Copied) => {
    setCopied(what)
    if (timer.current) clearTimeout(timer.current)
    /* Long enough to read what came along or was left out, short enough not to linger over the next selection. */
    timer.current = setTimeout(() => setCopied(null), what.stacks > 0 || what.left ? 4000 : 1500)
  }, [])
  return { copied, say }
}

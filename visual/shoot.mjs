// Photographs the Issues & PRs fixture (visual/fixture.tsx, built into visual/out/) at the widths a container is drawn
// at, 380, 280 and 200 px, and at full width, light and dark: the list, and under 24rem the list with a row focused
// and its title's tooltip open (`CASES`). Writes PNGs to visual/shots/ and fails when, in a real browser:
//   - the page threw, or anything on it is wider than the window;
//   - a row wraps: every row must be one line (36 px and its 1 px border) at the narrow widths, and at full width with
//     this reading;
//   - under 24rem a title is on screen, or an identifier or a state is not; from 24rem a title is not drawn;
//   - under 24rem focusing a row does not show its whole title in a tooltip;
//   - narrowed to "I'm reviewer" and "Updated in 6 h", it draws any row but the two that are;
//   - "Select all" is not drawn, or the selection menu does not open with "Copy as a list" inside the window.
//
//   node visual/shoot.mjs        (after `bunx vite build --config visual/vite.config.ts`; see .github/workflows/visual.yml)
//
// The built page is answered from visual/out/ by Playwright itself (`context.route`) under a made-up address: no
// server is started and no port is taken, and Chromium runs the module script it would refuse from a file:// address.

import { existsSync, statSync } from 'node:fs'
import { dirname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

import { chromium } from 'playwright'

const here = dirname(fileURLToPath(import.meta.url))
const out = join(here, 'out')
const shots = join(here, 'shots')
const origin = 'http://fixture.invalid/'
/* Where the build puts the page: under the path of visual/index.html in the module (visual/vite.config.ts). */
const page = `${origin}visual/index.html`

/** A request for the made-up address, answered from the build; anything outside it is refused. */
async function answer(route) {
  const path = normalize(join(out, decodeURIComponent(new URL(route.request().url()).pathname)))
  const file = path.endsWith(sep) ? join(path, 'index.html') : path
  if (!file.startsWith(out + sep) || !existsSync(file) || !statSync(file).isFile()) return route.fulfill({ status: 404 })
  return route.fulfill({ path: file })
}

/* The three widths a container is checked at, and a wide one: at full width the list looks as it did. */
const WIDTHS = [380, 280, 200, 1100]
const THEMES = ['light', 'dark']
/* `TITLE_FROM` in src/live/columns.ts: narrower, a row is its identifier and its state. */
const TITLE_FROM = 384
/* One line: `h-9` and the row's bottom border. */
const ONE_LINE = 37
const CASES = [
  { name: 'list', narrowOnly: false },
  /* "Show only": I'm reviewer, updated in 6 h (Jalez/kehikko#783), with the heading that says so. */
  { name: 'narrowed', narrowOnly: false, query: '&case=narrowed', expect: ['gh#1401', 'gh#1408'] },
  /* Select all shown, and the selection menu open on "Copy as a list, by space" (Jalez/kehikko#792). */
  { name: 'select-all', narrowOnly: false, query: '&case=select-all', expect: ['gh#1401', 'gh#1408'], shows: '[data-copy-shown]' },
  { name: 'shown-menu', narrowOnly: false, query: '&case=select-all', expect: ['gh#1401', 'gh#1408'], open: '[data-shown-menu]', shows: '[data-move-to="pages/permissions"]' },
  { name: 'selected-menu', narrowOnly: false, query: '&case=selected-menu', expect: ['gh#1401', 'gh#1408'], open: '[data-selection-menu] button', shows: '[data-item="list"]' },
  /* "Show only: Ready for review" with the Space and Suggested reviewer columns (Jalez/kehikko#880): drawn at full
     width, folded away (into the row's tooltip) at 380, 280 and 200. */
  { name: 'review', narrowOnly: false, query: '&case=review', expect: ['gh#1401', 'gh#1412', 'gh#1420'], wide: ['[data-cell="space"]', '[data-cell="reviewer"]'] },
  { name: 'tooltip', narrowOnly: true, focus: 'li[data-ref] button:not([role="checkbox"])' },
]

/**
 * Whether anything is wider than the window, and what: the outermost elements whose right edge is past it. What only a
 * screen reader gets is clipped to a pixel and drawn nowhere — `sr-only` (the table's column names) and Radix's copy of
 * a tooltip's words (an inline `clip`) — so its boxes are not counted.
 */
async function overflow(tab) {
  return tab.evaluate(() => {
    const root = document.documentElement
    const edge = root.clientWidth
    const spoken = (one) => one.closest('.sr-only, [style*="clip"]') !== null
    const past = [...document.body.querySelectorAll('*')].filter((one) => !spoken(one) && one.getBoundingClientRect().right > edge + 0.5)
    const outermost = past.filter((one) => !past.includes(one.parentElement))
    const said = outermost.slice(0, 8).map((one) => {
      const box = one.getBoundingClientRect()
      const text = (one.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)
      return `<${one.tagName.toLowerCase()} class="${one.getAttribute('class') ?? ''}"> ${Math.round(box.width)}px wide, ends at ${Math.round(box.right)}px: "${text}"`
    })
    return { scroll: root.scrollWidth, client: edge, said }
  })
}

/** Every row as the browser laid it out: its height, and how wide its identifier, title and state are drawn. */
async function rows(tab) {
  return tab.evaluate(() =>
    [...document.querySelectorAll('li[data-ref]')].map((li) => {
      const wide = (selector) => li.querySelector(selector)?.getBoundingClientRect().width ?? 0
      return {
        ref: li.getAttribute('data-ref'),
        height: li.getBoundingClientRect().height,
        id: wide('[data-ref-text]'),
        title: wide('[data-title]'),
        state: wide('[data-marker^="state-"]'),
        stateLabel: li.querySelector('[data-marker^="state-"]')?.getAttribute('aria-label') ?? '',
        name: li.querySelector('button:not([role="checkbox"])')?.textContent ?? '',
      }
    }),
  )
}

const browser = await chromium.launch()
const wrong = []
try {
  for (const theme of THEMES) {
    for (const width of WIDTHS) {
      const narrow = width < TITLE_FROM
      for (const shot of CASES) {
        if (shot.narrowOnly && !narrow) continue
        const context = await browser.newContext({ viewport: { width, height: 560 }, deviceScaleFactor: 2, colorScheme: theme })
        await context.route(`${origin}**`, answer)
        const tab = await context.newPage()
        const errors = []
        tab.on('pageerror', (error) => errors.push(String(error)))
        await tab.goto(`${page}?theme=${theme}${shot.query ?? ''}`)
        await tab.waitForSelector('li[data-ref]')
        const where = `${shot.name} at ${width}px ${theme}`
        if (shot.open) {
          /* By keyboard, as a person can: focus the trigger and press Enter. */
          await tab.locator(shot.open).first().focus()
          await tab.keyboard.press('Enter')
          await tab.locator('[role="menu"]').waitFor({ timeout: 3000 }).catch(() => wrong.push(`${where}: the menu did not open`))
        }
        if (shot.shows) {
          const box = await tab.locator(shot.shows).first().boundingBox()
          if (!box || box.width < 8) wrong.push(`${where}: ${shot.shows} is not drawn`)
          else if (box.x < 0 || box.x + box.width > width + 0.5) wrong.push(`${where}: ${shot.shows} is not inside the window`)
        }
        /* Columns that are drawn at full width and fold away in a narrow container. */
        for (const cell of shot.wide ?? []) {
          /* Counted first: a column folded away is not in the page at all, and a bounding box would wait for it. */
          const box = (await tab.locator(cell).count()) ? await tab.locator(cell).first().boundingBox() : null
          const drawn = Boolean(box && box.width >= 8)
          if (!narrow && width >= 1000 && !drawn) wrong.push(`${where}: ${cell} is not drawn at full width`)
          if (narrow && drawn) wrong.push(`${where}: ${cell} is drawn in a narrow container`)
          if (drawn && box && (box.x < 0 || box.x + box.width > width + 0.5)) wrong.push(`${where}: ${cell} is not inside the window`)
        }
        if (shot.focus) {
          const button = tab.locator(shot.focus).first()
          await button.focus()
          const tip = tab.locator('[data-slot="tooltip-content"]')
          await tip.waitFor({ timeout: 3000 }).catch(() => wrong.push(`${where}: focusing a row showed no tooltip`))
          /* Radix keeps the tooltip's words once more, for a screen reader, under role="tooltip": the words alone. */
          const spoken = tab.locator('[role="tooltip"]')
          const said = (await spoken.count()) ? ((await spoken.first().textContent()) ?? '') : ''
          const name = await button.textContent()
          if (!said || !name?.endsWith(said)) wrong.push(`${where}: the tooltip says "${said}", not the row's title (${name})`)
        }
        await tab.waitForTimeout(200)
        if (errors.length) wrong.push(`${where}: ${errors.join('; ')}`)
        const seen = await overflow(tab)
        if (seen.scroll > seen.client || seen.said.length) {
          wrong.push(`${where}: scrollWidth ${seen.scroll} > clientWidth ${seen.client}\n  ${seen.said.join('\n  ')}`)
        }
        const drawn = await rows(tab)
        if (shot.expect && drawn.map((one) => one.ref).sort().join(' ') !== [...shot.expect].sort().join(' ')) {
          wrong.push(`${where}: drew ${drawn.map((one) => one.ref).join(', ')}, not ${shot.expect.join(', ')}`)
        }
        for (const one of drawn) {
          if (one.height > ONE_LINE + 0.5) wrong.push(`${where}: ${one.ref} wraps, ${one.height}px tall`)
          if (one.id < 8) wrong.push(`${where}: ${one.ref}'s identifier is not drawn (${one.id}px)`)
          if (one.state < 8 || !one.stateLabel) wrong.push(`${where}: ${one.ref}'s state is not drawn or not named`)
          if (narrow && one.title > 1) wrong.push(`${where}: ${one.ref}'s title is on screen (${one.title}px) under 24rem`)
          if (!narrow && one.title < 40) wrong.push(`${where}: ${one.ref}'s title is not drawn (${one.title}px)`)
          if (!one.name.startsWith(`${one.ref} `)) wrong.push(`${where}: ${one.ref}'s accessible name is "${one.name}"`)
        }
        const file = join(shots, `references-${shot.name}-${width}-${theme}.png`)
        await tab.screenshot({ path: file, fullPage: true })
        console.log(file)
        await context.close()
      }
    }
  }
} finally {
  await browser.close()
}
if (wrong.length) {
  console.error(`Not right:\n${wrong.join('\n')}`)
  process.exit(1)
}

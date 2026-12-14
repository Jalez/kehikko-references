import { describe, expect, test } from 'bun:test'
import { HELP_LIMITS, MODULE_FOLDERS, PROTOCOL, helpOf, manifestSchema, moduleFolder, serviceDescriptor, showsProject, speaks } from 'kehikot-module-protocol'

import { HELP, ID, MANIFEST } from '../manifest.ts'

/**
 * The manifest is the only half of this program a host reads before deciding
 * whether to frame it, and what it says about the selection is the only way a
 * registry can name this module as one end of a relationship. Each word here
 * is a claim about what the program does, and these tests hold the words to
 * the program.
 */
describe('the manifest a host reads', () => {
  test('parses under the protocol package that is installed, and admits it', () => {
    expect(() => manifestSchema.parse(MANIFEST)).not.toThrow()
    expect(MANIFEST.protocol).toBe(PROTOCOL)
    expect(speaks(MANIFEST.declares.protocol, PROTOCOL)).toBe(true)
    expect(MANIFEST.id).toBe(ID)
  })

  /**
   * Both ends of the selection. `selection:set` is sent when a row is picked;
   * `reacts: ['selection']` is the fourth filter group narrowing the list to
   * the canvas selection while it is on. The second is only honest because the
   * list actually narrows — a tick drawn from the selection is display, not a
   * reaction, and would not have earned the word.
   */
  test('can show a whole project: "All epics" rests the scope on Everything (protocol 2.9.0)', () => {
    expect(MANIFEST.declares.scopes).toEqual(['epic', 'project'])
    expect(showsProject(MANIFEST)).toBe(true)
    /* Protocol 2.29.0: Epic by default, Project for a person to pick, each saying what it shows. */
    expect(MANIFEST.modes.map((mode) => mode.scope)).toEqual(['epic', 'project'])
    for (const mode of MANIFEST.modes) expect((mode.scopeSays ?? '').length).toBeGreaterThan(0)
  })

  test('says it both sets the selection and narrows when it changes', () => {
    expect(MANIFEST.declares.uses).toContain('selection:set')
    expect(MANIFEST.declares.uses).toContain('filters:set')
    expect(MANIFEST.reacts).toEqual(['selection', 'containers', 'dispositions', 'tracker', 'content', 'parts'])
  })

  /**
   * `reacts: ['parts']` is the list narrowing to the refs of the parts of the
   * epic picked out in the host's bar, and saying how many rows that left out.
   * There is no capability beside it: picking a part is the host's own
   * control, and nothing here asks for it.
   */
  test('says it narrows when the picked parts of the epic change, and asks for nothing to do it', () => {
    expect(MANIFEST.reacts).toContain('parts')
    expect(MANIFEST.declares.uses.some((use) => use.includes('part'))).toBe(false)
  })

  /**
   * The rows are the host's shared tracker reading (issue #4): read under
   * `trackers:read`, read again under `trackers:refresh`, and re-asked when
   * `context.tracker.at` moves — which is what `reacts: ['tracker']` says.
   */
  test('says it reads the shared tracker reading, asks for it to be read again, and reacts when it moves', () => {
    expect(MANIFEST.declares.uses).toContain('trackers:read')
    expect(MANIFEST.declares.uses).toContain('trackers:refresh')
    expect(MANIFEST.reacts).toContain('tracker')
  })

  /**
   * The scope (issue #1) narrows to what the open epic names, asked of the
   * host: the steps' refs under `steps:read`, the umbrella under `epics:read`.
   */
  test('says it reads the open epic’s steps and umbrella', () => {
    expect(MANIFEST.declares.uses).toContain('steps:read')
    expect(MANIFEST.declares.uses).toContain('epics:read')
  })

  test('says it goes to an epic a person picks in the selection menu', () => {
    expect(MANIFEST.declares.uses).toContain('view:navigate')
  })

  /**
   * And asks both again when the epic's material changes while it is open
   * (issue #7), which is what `reacts: ['content']` says. This app only reads,
   * so it reports nothing: `content:report` is for a module saying its OWN
   * material changed.
   */
  test('says it reacts when the open epic’s content changes, and reports none of its own', () => {
    expect(MANIFEST.reacts).toContain('content')
    expect(MANIFEST.declares.uses).not.toContain('content:report')
  })

  test('asks for no old door to the same reading; its own door is one read-only tool (#880)', () => {
    expect(MANIFEST.declares.uses).not.toContain('live:read')
    expect(MANIFEST.mcp?.url).toBe('/mcp')
    expect(MANIFEST.mcp?.about).toContain('Read-only')
  })
})

describe('How to use (protocol 2.52.0)', () => {
  test('is declared, within the protocol’s bounds, and read back whole as plain one-line text', () => {
    const help = helpOf(MANIFEST)
    expect(help).toEqual(HELP)
    expect(HELP.summary.length).toBeLessThanOrEqual(HELP_LIMITS.SUMMARY)
    expect(HELP.sections.length).toBeLessThanOrEqual(HELP_LIMITS.SECTIONS)
    for (const section of HELP.sections) {
      expect(section.title.length).toBeLessThanOrEqual(HELP_LIMITS.TITLE)
      expect(section.points.length).toBeLessThanOrEqual(HELP_LIMITS.POINTS)
      for (const point of section.points) {
        expect(point.length).toBeLessThanOrEqual(HELP_LIMITS.POINT)
        expect(point).not.toMatch(/[<>]|https?:|\]\(/)
      }
    }
  })

  test('says what it shows, how to use it and what agents can do', () => {
    expect(HELP.sections.map((section) => section.title)).toEqual(expect.arrayContaining(['What it shows', 'How to use it', 'What agents can do']))
  })

  test('declares its own folder under .kehikot/ as a cache rebuilt from the trackers', () => {
    const folders = serviceDescriptor(MODULE_FOLDERS, MANIFEST.services?.[MODULE_FOLDERS])
    expect(folders?.folders.map((one) => [one.folder, one.derived])).toEqual([[moduleFolder(ID), true]])
  })
})

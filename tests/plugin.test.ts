import { test, expect, mock } from 'claude-code/testing'
import type { On } from 'claude-code'
import type { Engine } from 'claude-code/testing'

const raw = (fields: Record<string, unknown> = {}) => ({ id: 'W-101', owner: 'demo-main', question: 'Welche Testfarbe passt?', choices: ['Blau', 'Grün'], where: 'Demo-Chat', created: '2026-01-01T10:00:00Z', deadline: null, state: 'open', ...fields })
const done = (stdout = '', exitCode = 0) => ({ stdout, exitCode, stderr: '', isStdoutTruncated: false, isStderrTruncated: false })
function setup(on: On, owner = 'demo-main') {
  const world = { calls: [] as string[][], items: [raw()], fail: false, identityFails: false, opened: [] as string[], commands: [] as string[] }
  const clock = mock.clock(on, { now: Date.parse('2026-01-01T12:00:00Z') })
  mock.store(on)
  on('env.get', (_$, e) => ({ value: e.name === 'HOME' ? '/demo' : 'p-demo' }))
  on('process.run', (_$, e) => {
    world.calls.push([...e.argv])
    return { value: e.argv[0] === 'herdr' && world.identityFails ? done('', 1) : e.argv[0] === 'herdr' ? done(JSON.stringify({ result: { agents: [{ pane_id: 'p-demo', name: owner }] } })) : world.fail ? done('', 1) : done(JSON.stringify({ items: world.items })) }
  })
  on('command.register', (_$, e) => { world.commands.push(e.name); return { value: { command: e.name } } })
  on('ui.open', (_$, e) => { world.opened.push(e.id); return { value: { isPlaced: true } } })
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('session.end', (_$, e) => ({ sessionId: e.sessionId }))
  on('classic.SessionStart', () => ({ watchPaths: ['/demo/existing'] }))
  on('classic.FileChanged', () => ({}))
  on('ui.render', { component: 'AbovePrompt' }, () => ({ type: 'Text', children: ['other mod band'] }))
  return { world, clock }
}
const start = async ($: Engine, clock: ReturnType<typeof mock.clock>) => {
  await $.session.start({ cwd: '/demo', surface: 'terminal', isInteractive: true })
  await clock.settle()
}
const command = ($: Engine) => $.command.run({ command: 'open-points', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 80 } })
const props = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 4, bodyColumns: 80, scroll: { offset: 0, bodyRows: 20 }, view: {} }
function text(node: unknown): string {
  if (typeof node === 'string') return node
  if (!node || typeof node !== 'object') return ''
  const n = node as { props?: { label?: string }; children?: unknown[] }
  return (n.props?.label ?? '') + (n.children ?? []).map(text).join('\n')
}

test('loads the register, composes the band, opens details and switches scope on both surfaces', async ($, on) => {
  const { world, clock } = setup(on)
  world.items.push(raw({ id: 'W-102', owner: 'demo-other', question: 'Zweite Frage' }))
  await start($, clock)
  expect(world.commands).toEqual(['open-points'])
  for (const surface of ['terminal', 'desktop'] as const) {
    const band = await $.ui.mount({ plugin: 'test', surface, component: 'AbovePrompt', props })
    const bandText = text(await band.drawn())
    expect(bandText).toContain('1 offene Frage')
    expect(bandText).toContain('other mod band')
    await band.unmount()
    await command($)
    const panel = await $.ui.mount({ plugin: 'open-points', surface, component: 'Pane', requestId: 'open-points', props: { title: 'Wartepunkte', isFocused: true, bodyColumns: 32, placement: 'inline' } as never })
    expect(text(await panel.drawn())).toContain('Welche Testfarbe passt?')
    expect(text(await panel.drawn())).not.toContain('Zweite Frage')
    await panel.press({ key: 'point-W-101' })
    await clock.settle()
    const detail = text(await panel.drawn())
    expect(detail).toContain('Blau')
    expect(detail).toContain('Grün')
    expect(detail).toContain('Demo-Chat')
    await panel.press({ key: 'scope' })
    await clock.settle()
    expect(text(await panel.drawn())).toContain('Zweite Frage')
    await panel.press({ key: 'scope' })
    await clock.settle()
    await panel.unmount()
  }
  expect(world.opened).toEqual(['open-points', 'open-points'])
  expect(world.calls.every(argv => ['aos-wait list --json', 'herdr agent list'].includes(argv.join(' ')))).toBe(true)
})

test('chief defaults to all and consecutive read failures mark the last data', async ($, on) => {
  const { world, clock } = setup(on, 'agent-os-chief')
  await start($, clock)
  const band = await $.ui.mount({ plugin: 'test', surface: 'terminal', component: 'AbovePrompt', props })
  expect(text(await band.drawn())).toContain('1 offene Frage')
  world.fail = true
  await command($)
  await clock.settle()
  expect(text(await band.drawn())).toContain('1 offene Frage')
  await command($)
  await clock.settle()
  expect(text(await band.drawn())).toContain('aos-wait nicht erreichbar')
  expect(text(await band.drawn())).not.toContain('1 offene Frage')
  world.fail = false
  world.items = []
  await command($)
  await clock.settle()
  expect(text(await band.drawn())).toBe('other mod band')
  await band.unmount()
})

test('pages stay reachable after refresh shrinks the list, and details retain long content', async ($, on) => {
  const { world, clock } = setup(on)
  const long = 'Ein langer erfundener Fragetext. '.repeat(30)
  world.items = Array.from({ length: 12 }, (_, i) => raw({ id: `W-${101 + i}`, question: i === 11 ? long : `Demo-Frage ${i + 1}` }))
  await start($, clock)
  const pane = await $.ui.mount({ plugin: 'open-points', surface: 'terminal', component: 'Pane', requestId: 'open-points', props: { title: 'Wartepunkte', isFocused: true, bodyColumns: 32, placement: 'inline' } as never })
  expect(text(await pane.drawn())).toContain('Seite 1 von 3')
  await pane.press({ key: 'next' })
  await clock.settle()
  expect(text(await pane.drawn())).toContain('Seite 2 von 3')
  await pane.press({ key: 'next' })
  await clock.settle()
  expect(text(await pane.drawn())).toContain('Seite 3 von 3')
  await pane.press({ key: 'point-W-112' })
  await clock.settle()
  expect(text(await pane.drawn())).toContain(long)
  await pane.press({ key: 'back' })
  await clock.settle()
  world.items = [raw()]
  await command($)
  await clock.settle()
  expect(text(await pane.drawn())).toContain('Welche Testfarbe passt?')
  expect(text(await pane.drawn())).not.toContain('Seite 3 von 3')
  await pane.unmount()
})

test('polls once per interval after a repeated session start and keeps in-progress points out of the count', async ($, on) => {
  const { world, clock } = setup(on)
  world.items = [raw({ in_progress: true })]
  await start($, clock)
  await start($, clock)
  const calls = world.calls.filter(a => a[0] === 'aos-wait').length
  await clock.advance(60000)
  expect(world.calls.filter(a => a[0] === 'aos-wait').length - calls).toBe(1)
  const band = await $.ui.mount({ plugin: 'test', surface: 'terminal', component: 'AbovePrompt', props })
  expect(text(await band.drawn())).toBe('other mod band')
  await band.unmount()
  const pane = await $.ui.mount({ plugin: 'open-points', surface: 'terminal', component: 'Pane', requestId: 'open-points', props: { title: 'Wartepunkte', isFocused: true, bodyColumns: 80, placement: 'inline' } as never })
  expect(text(await pane.drawn())).toContain('In Arbeit')
  const row = await pane.find({ key: 'point-W-101' })
  expect(row?.props.dimColor).toBe(true)
  await pane.unmount()
})

test('all-sessions mode groups interleaved points and keeps running work last', async ($, on) => {
  const { world, clock } = setup(on, 'agent-os-chief')
  world.items = [raw(), raw({ id: 'W-102', owner: 'demo-other' }), raw({ id: 'W-103' }), raw({ id: 'W-104', in_progress: true })]
  await start($, clock)
  const pane = await $.ui.mount({ plugin: 'open-points', surface: 'terminal', component: 'Pane', requestId: 'open-points', props: { title: 'Wartepunkte', isFocused: true, bodyColumns: 40, placement: 'inline' } as never })
  const content = text(await pane.drawn())
  expect(content.indexOf('W-103')).toBeLessThan(content.indexOf('demo-other'))
  expect(content.indexOf('W-102')).toBeLessThan(content.indexOf('In Arbeit'))
  expect(content.indexOf('In Arbeit')).toBeLessThan(content.indexOf('W-104'))
  expect(content).not.toContain('keine Frist')
  await pane.unmount()
})

test('retries an unknown identity without overriding an explicit all-sessions choice', async ($, on) => {
  const { world, clock } = setup(on)
  world.identityFails = true
  await start($, clock)
  const pane = await $.ui.mount({ plugin: 'open-points', surface: 'terminal', component: 'Pane', requestId: 'open-points', props: { title: 'Wartepunkte', isFocused: true, bodyColumns: 40, placement: 'inline' } as never })
  expect(text(await pane.drawn())).toContain('Session wird ermittelt')
  await pane.press({ key: 'scope' })
  await clock.settle()
  world.identityFails = false
  await command($)
  await clock.settle()
  expect(text(await pane.drawn())).toContain('Alle Sessions')
  expect(text(await pane.drawn())).toContain('Welche Testfarbe passt?')
  await pane.press({ key: 'scope' })
  await clock.settle()
  expect(text(await pane.drawn())).toContain('demo-main')
  expect(text(await pane.drawn())).not.toContain('Session wird ermittelt')
  await pane.unmount()
})

test('watches only the register and coalesces atomic replacement events into one read', async ($, on) => {
  const { world, clock } = setup(on)
  const registered = await $.classic.SessionStart({ source: 'startup' })
  expect(registered.watchPaths).toEqual(['/demo/existing', '/demo/.local/state/agent-os/waits/register.json'])
  await start($, clock)
  const before = world.calls.filter(a => a[0] === 'aos-wait').length
  await $.classic.FileChanged({ file_path: '/demo/other.json', event: 'change' })
  await clock.advance(150)
  expect(world.calls.filter(a => a[0] === 'aos-wait').length).toBe(before)
  for (const event of ['unlink', 'add', 'change'] as const) {
    await $.classic.FileChanged({ file_path: '/demo/.local/state/agent-os/waits/register.json', event })
  }
  await clock.advance(149)
  expect(world.calls.filter(a => a[0] === 'aos-wait').length).toBe(before)
  await clock.advance(1)
  expect(world.calls.filter(a => a[0] === 'aos-wait').length).toBe(before + 1)
})

test('clear keeps automatic refresh, explicit refresh and register notifications working', async ($, on) => {
  const { world, clock } = setup(on)
  await start($, clock)
  const pane = await $.ui.mount({ plugin: 'open-points', surface: 'terminal', component: 'Pane', requestId: 'open-points', props: { title: 'Wartepunkte', isFocused: true, bodyColumns: 40, placement: 'inline' } as never })
  await $.session.end({ reason: 'clear', sessionId: 'demo-session', resume: { id: 'demo-session' } })
  world.items = [raw({ question: 'Frage nach clear' })]
  await clock.advance(60000)
  expect(text(await pane.drawn())).toContain('Frage nach clear')
  world.items = [raw({ question: 'Frage nach manuellem Laden' })]
  await command($)
  await clock.settle()
  expect(text(await pane.drawn())).toContain('Frage nach manuellem Laden')
  // No classic.SessionStart replay: a reloaded module still receives the existing watch's events.
  world.items = [raw({ question: 'Frage nach Dateiänderung' })]
  await $.classic.FileChanged({ file_path: '/demo/.local/state/agent-os/waits/register.json', event: 'add' })
  await clock.advance(150)
  expect(text(await pane.drawn())).toContain('Frage nach Dateiänderung')
  await pane.unmount()
})

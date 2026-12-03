import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'
import type { View } from '../types'
import { fetchPoints, sessionOwner } from '../src/data'
import { band, panel, PAGE_SIZE } from '../src/ui'

const ID = 'open-points'
const initial: View = { points: [], problem: null, owner: null, all: false, selected: null, page: 0 }
const state = atom({ plugin: 'open-points', key: 'view' } as const, initial)

const change = ($: EngineInterface, fn: (view: View) => View) => update($, state, fn)

export const register: Register = on => {
  let timer: Timer | null = null
  let generation = 0
  let flight: Promise<void> | null = null
  let registered = false
  let refresh: (() => Promise<void>) | null = null
  on('session.start', async ($, e, next) => {
    timer?.cancel()
    const mine = ++generation
    flight = null
    registered = false
    let owner: string | null = null
    try {
      const pane = await $.env.get('HERDR_PANE_ID')
      if (pane) {
        const agents = await $.process.run(['herdr', 'agent', 'list'], { timeoutMs: 2000 })
        if (agents.exitCode === 0) owner = sessionOwner(agents.stdout, pane)
      }
    } catch { /* Unknown identity stays explicit, never substitute another session. */ }
    await change($, () => ({ ...initial, owner, all: owner === 'agent-os-chief' }))
    try {
      await $.command.register({ name: ID, description: 'Offene Wartepunkte anzeigen' })
      registered = true
    } catch { /* Do not hide a command owned by another plugin. */ }
    refresh = () => {
      if (mine !== generation) return Promise.resolve()
      if (flight) return flight
      timer?.cancel()
      flight = (async () => {
        const result = await fetchPoints((argv, options) => $.process.run(argv, options))
        if (mine !== generation) return
        await change($, view => ({ ...view, ...result }))
      })().finally(() => {
        if (mine !== generation) return
        flight = null
        if (e.isInteractive) timer = $.clock.after(15000, () => { void refresh?.() })
      })
      return flight
    }
    if (e.isInteractive) void refresh()
    return next(e)
  })
  on('session.end', ($, e, next) => {
    timer?.cancel()
    generation += 1
    refresh = null
    return next(e)
  })
  on('command.run', async ($, e, next) => {
    if (!registered || e.command !== ID) return next(e)
    const argument = e.args.trim().toLowerCase()
    if (!['', 'all', 'own'].includes(argument)) return { text: 'Usage: /open-points [all | own]' }
    if (argument) await change($, v => ({ ...v, all: argument === 'all', selected: null, page: 0 }))
    await refresh?.()
    const opened = await $.ui.open({ id: ID, title: 'Wartepunkte', rows: 20, focus: true })
    return { text: opened.isPlaced ? '' : 'Wartepunkte: Panel hier nicht verfügbar.' }
  }).catch(($, e, next) => e.command === ID && registered ? { text: 'Wartepunkte: Panel hier nicht verfügbar.' } : next(e))
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const others = await next(e)
    if (e.props.hasSurvey || (e.surface !== 'terminal' && e.surface !== 'desktop')) return others
    const table = $.ui.resolve(e)
    const mine = band(table, await read($, state), e.props.bodyColumns)
    if (mine === null) return others
    if (others === null || others === undefined) return mine
    const { Box } = table
    return <Box flexDirection="column">{mine}{others}</Box>
  })
  on('ui.render', { component: 'Pane', requestId: ID }, async ($, e, next) => {
    if (e.surface !== 'terminal' && e.surface !== 'desktop') return next(e)
    const view = await read($, state)
    return panel($.ui.resolve(e), view, e.props.bodyColumns, await $.clock.now(), {
      toggle: () => { void change($, v => ({ ...v, all: !v.all, selected: null, page: 0 })) },
      refresh: () => { void refresh?.() },
      select: selected => { void change($, v => ({ ...v, selected })) },
      page: step => { void change($, v => ({ ...v, page: Math.max(0, Math.min(v.page, Math.max(0, Math.ceil(v.points.filter(p => v.all || p.owner === v.owner).length / PAGE_SIZE) - 1)) + step) })) },
    })
  })
}

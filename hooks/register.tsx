import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'
import type { View } from '../types'
import { fetchPoints, sessionOwner } from '../src/data'
import { band, panel, PAGE_SIZE } from '../src/ui'

const ID = 'open-points'
const initial: View = { points: [], problem: null, notice: null, owner: null, all: false, selected: null, page: 0 }
const state = atom({ plugin: 'open-points', key: 'view' } as const, initial)
const change = ($: EngineInterface, fn: (view: View) => View) => update($, state, fn)

async function resolveOwner($: EngineInterface): Promise<string | null> {
  try {
    const pane = await $.env.get('HERDR_PANE_ID')
    if (!pane) return null
    const result = await $.process.run(['herdr', 'agent', 'list'], { timeoutMs: 2000 })
    return result.exitCode === 0 ? sessionOwner(result.stdout, pane) : null
  } catch { return null }
}

async function registerPath($: EngineInterface): Promise<string | null> {
  const homeDirectory = await $.env.get('HOME')
  return homeDirectory ? `${homeDirectory.replace(/\/$/, '')}/.local/state/agent-os/waits/register.json` : null
}

export const register: Register = on => {
  let timer: Timer | null = null
  let fileTimer: Timer | null = null
  let generation = 0
  let flight: Promise<void> | null = null
  let registered = false
  let scopeChosen = false
  let failures = 0
  let pendingFileRefresh = false
  let terminalColumns = 120
  let refresh: (() => Promise<void>) | null = null
  on('classic.SessionStart', async ($, e, next) => {
    const result = await next(e)
    const watchedPath = await registerPath($)
    if (watchedPath === null) return result
    return { ...result, watchPaths: [...new Set([...(result.watchPaths ?? []), watchedPath])] }
  }).catch(($, e, next) => next(e))
  on('classic.FileChanged', async ($, e, next) => {
    const watchedPath = await registerPath($)
    if (watchedPath !== null && e.file_path === watchedPath) {
      fileTimer?.cancel()
      fileTimer = $.clock.after(150, () => {
        if (flight) pendingFileRefresh = true
        else void refresh?.()
      })
    }
    return next(e)
  }).catch(($, e, next) => next(e))
  on('session.start', async ($, e, next) => {
    timer?.cancel()
    fileTimer?.cancel()
    const mine = ++generation
    flight = null
    failures = 0
    pendingFileRefresh = false
    scopeChosen = false
    registered = false
    await change($, () => initial)
    try {
      await $.command.register({ name: ID, description: 'Offene Wartepunkte anzeigen' })
      registered = true
    } catch { /* The engine refuses unavailable command names. */ }
    refresh = () => {
      if (mine !== generation) return Promise.resolve()
      if (flight) return flight
      timer?.cancel()
      flight = (async () => {
        const previous = await read($, state)
        const [owner, result] = await Promise.all([
          previous.owner === null ? resolveOwner($) : Promise.resolve(previous.owner),
          fetchPoints((argv, options) => $.process.run(argv, options)),
        ])
        if (mine !== generation) return
        failures = result.problem === null ? 0 : failures + 1
        await change($, view => ({
          ...view, owner, all: scopeChosen ? view.all : owner === 'agent-os-chief',
          ...(result.problem === null ? result : failures >= 2 || view.points.length === 0 ? {
            problem: `${result.problem}${view.points.length ? ' · letzter gelesener Stand' : ''}`,
          } : {}),
        }))
      })().catch(() => { /* An optional display must never reject a background task. */ }).finally(() => {
        if (mine !== generation) return
        flight = null
        try {
          if (pendingFileRefresh) {
            pendingFileRefresh = false
            fileTimer = $.clock.after(150, () => { void refresh?.() })
          } else if (e.isInteractive) timer = $.clock.after(60000, () => { void refresh?.() })
        } catch { /* The session or module has already ended. */ }
      })
      return flight
    }
    if (e.isInteractive) void refresh()
    return next(e)
  })
  on('session.end', ($, e, next) => {
    if (e.reason === 'clear') return next(e)
    timer?.cancel()
    fileTimer?.cancel()
    generation += 1
    refresh = null
    return next(e)
  })
  on('command.run', async ($, e, next) => {
    if (!registered || e.command !== ID) return next(e)
    const argument = e.args.trim().toLowerCase()
    if (!['', 'all', 'own'].includes(argument)) return { text: 'Usage: /open-points [all | own]' }
    if (argument) {
      scopeChosen = true
      await change($, v => ({ ...v, all: argument === 'all', selected: null, page: 0 }))
    }
    terminalColumns = e.presentation.columns || terminalColumns
    const opened = await $.ui.open({ id: ID, title: 'Wartepunkte', rows: 36, columns: Math.max(72, Math.round(terminalColumns * 0.6)), focus: true })
    void refresh?.()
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
    if (e.surface === 'terminal' && e.viewport) terminalColumns = e.viewport.columns
    const view = await read($, state)
    return panel($.ui.resolve(e), view, e.props.bodyColumns, await $.clock.now(), {
      toggle: () => { scopeChosen = true; void change($, v => ({ ...v, all: !v.all, selected: null, page: 0 })).catch(() => {}) },
      refresh: () => { void refresh?.() },
      select: selected => { void change($, v => ({ ...v, selected })).catch(() => {}) },
      page: step => { void change($, v => ({ ...v, page: Math.max(0, Math.min(v.page, Math.max(0, Math.ceil(v.points.filter(p => v.all || p.owner === v.owner).length / PAGE_SIZE) - 1)) + step) })).catch(() => {}) },
    })
  })
}

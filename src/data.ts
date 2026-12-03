import type { Point } from '../types'

export type Exec = (argv: string[], options: { timeoutMs: number }) => Promise<{
  exitCode: number | null; stdout: string; isStdoutTruncated?: boolean
}>

/** Strip terminal controls before displaying register text. Keep line breaks in details. */
export const clean = (text: string): string => text.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '').replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '')
const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const string = (value: unknown): value is string => typeof value === 'string'
const date = (value: unknown): value is string => string(value) && Number.isFinite(Date.parse(value))

export function parseRegister(text: string): { points: Point[]; skipped: number } {
  const data: unknown = JSON.parse(text)
  if (!object(data) || !Array.isArray(data.items)) throw new Error('format')
  const points: Point[] = []
  const ids = new Set<string>()
  let skipped = 0
  for (const raw of data.items) {
    if (!object(raw)) { skipped++; continue }
    if (raw.state === 'closed') continue
    const running = raw.in_progress === true
    if (raw.state !== 'open') continue
    if (!string(raw.id) || !raw.id || ids.has(raw.id) || !string(raw.owner) || !string(raw.question) ||
        !date(raw.created) || !Array.isArray(raw.choices) || !raw.choices.every(string) || !string(raw.where) ||
        (raw.deadline !== null && raw.deadline !== undefined && !date(raw.deadline))) { skipped++; continue }
    ids.add(raw.id)
    points.push({ id: raw.id, label: clean(string(raw.label) && raw.label ? raw.label : raw.id),
      owner: clean(raw.owner), question: clean(raw.question), choices: raw.choices.map(clean),
      where: clean(raw.where), created: raw.created, deadline: raw.deadline == null ? null : raw.deadline as string,
      inProgress: running })
  }
  return { points: points.sort((a, b) => Number(a.inProgress) - Number(b.inProgress) || Date.parse(a.created) - Date.parse(b.created)), skipped }
}

export const parsePoints = (text: string): Point[] => parseRegister(text).points

export async function fetchPoints(exec: Exec): Promise<{ points: Point[]; problem: string | null; notice: string | null }> {
  const failed = (problem: string) => ({ points: [], problem, notice: null })
  try {
    const result = await exec(['aos-wait', 'list', '--json'], { timeoutMs: 5000 })
    if (result.exitCode !== 0) return failed(result.exitCode === 127 ? 'aos-wait fehlt' : 'aos-wait nicht erreichbar')
    if (result.isStdoutTruncated) return failed('aos-wait: Ausgabe zu groß')
    try {
      const { points, skipped } = parseRegister(result.stdout)
      return { points, problem: null, notice: skipped ? `${skipped} ${skipped === 1 ? 'Punkt unlesbar' : 'Punkte unlesbar'}` : null }
    } catch { return failed('aos-wait: ungültige Daten') }
  } catch (error) {
    return failed(/enoent|not found|cannot start|spawn/i.test(String(error)) ? 'aos-wait fehlt' : 'aos-wait nicht erreichbar')
  }
}

/** Match only the caller's pane, just as the wait hook does. Never infer identity from focus. */
export function sessionOwner(text: string, pane: string | null): string | null {
  if (!pane) return null
  try {
    const data: unknown = JSON.parse(text)
    if (!object(data)) return null
    const result = object(data.result) ? data.result : data
    const agents = result.agents
    if (!Array.isArray(agents)) return null
    const matches = agents.filter((a: unknown) => object(a) && a.pane_id === pane)
    const agent: unknown = matches[0]
    return matches.length === 1 && object(agent) && string(agent.name) && /^[a-z][a-z0-9_-]{0,31}$/.test(agent.name) ? agent.name : null
  } catch { return null }
}

export const visiblePoints = (points: Point[], owner: string | null, all: boolean): Point[] => all ? points : points.filter(p => p.owner === owner)
export const age = (created: string, now: number): string => {
  const minutes = Math.max(0, Math.floor((now - Date.parse(created)) / 60000))
  return minutes < 60 ? `${minutes} Min.` : minutes < 1440 ? `${Math.floor(minutes / 60)} Std.` : `${Math.floor(minutes / 1440)} ${minutes < 2880 ? 'Tag' : 'Tage'}`
}
export const due = (deadline: string | null, now: number): string => {
  if (deadline === null) return ''
  const time = new Date(deadline)
  const label = time.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', ...(time.getFullYear() !== new Date(now).getFullYear() ? { year: 'numeric' } : {}), hour: '2-digit', minute: '2-digit' })
  return `${time.getTime() < now ? 'Überfällig' : 'Frist'}: ${label}`
}

import type { Point } from '../types'

export type Exec = (argv: string[], options: { timeoutMs: number }) => Promise<{
  exitCode: number | null; stdout: string; isStdoutTruncated?: boolean
}>

/** Strip terminal controls before displaying register text. Keep line breaks in details. */
export const clean = (text: string): string => text.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '').replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '')
const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const string = (value: unknown): value is string => typeof value === 'string'
const date = (value: unknown): value is string => string(value) && Number.isFinite(Date.parse(value))

export function parsePoints(text: string): Point[] {
  const data: unknown = JSON.parse(text)
  if (!object(data) || !Array.isArray(data.items)) throw new Error('format')
  const points: Point[] = []
  const ids = new Set<string>()
  for (const raw of data.items) {
    if (!object(raw)) throw new Error('format')
    if (raw.state === 'closed') continue
    const running = raw.in_progress === true || raw.state === 'in_progress'
    if (raw.state !== 'open' && !running) continue
    if (!string(raw.id) || !raw.id || ids.has(raw.id) || !string(raw.owner) || !string(raw.question) ||
        !date(raw.created) || !Array.isArray(raw.choices) || !raw.choices.every(string) || !string(raw.where) ||
        (raw.deadline !== null && raw.deadline !== undefined && !date(raw.deadline))) throw new Error('format')
    ids.add(raw.id)
    points.push({ id: raw.id, label: clean(string(raw.label) && raw.label ? raw.label : raw.id),
      owner: clean(raw.owner), question: clean(raw.question), choices: raw.choices.map(clean),
      where: clean(raw.where), created: raw.created, deadline: raw.deadline == null ? null : raw.deadline as string,
      inProgress: running })
  }
  return points.sort((a, b) => Number(a.inProgress) - Number(b.inProgress) || Date.parse(a.created) - Date.parse(b.created))
}

export async function fetchPoints(exec: Exec): Promise<{ points: Point[]; problem: string | null }> {
  try {
    const result = await exec(['aos-wait', 'list', '--json'], { timeoutMs: 5000 })
    if (result.exitCode !== 0) return { points: [], problem: result.exitCode === 127 ? 'aos-wait fehlt' : 'aos-wait nicht erreichbar' }
    if (result.isStdoutTruncated) return { points: [], problem: 'aos-wait: Ausgabe zu groß' }
    try { return { points: parsePoints(result.stdout), problem: null } }
    catch { return { points: [], problem: 'aos-wait: ungültige Daten' } }
  } catch { return { points: [], problem: 'aos-wait nicht erreichbar' } }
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
  return minutes < 60 ? `${minutes} Min.` : minutes < 1440 ? `${Math.floor(minutes / 60)} Std.` : `${Math.floor(minutes / 1440)} Tage`
}
export const due = (deadline: string | null, now: number): string => deadline === null ? 'keine Frist' : `${Date.parse(deadline) < now ? 'überfällig: ' : 'Frist: '}${deadline.replace('T', ' ')}`

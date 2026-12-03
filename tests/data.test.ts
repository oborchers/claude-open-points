import { describe, test, expect } from 'claude-code/testing'
import { parsePoints, fetchPoints, sessionOwner, visiblePoints, age, due, clean } from '../src/data'

export const point = (fields: Record<string, unknown> = {}) => ({
  id: 'W-101', owner: 'demo-main', question: 'Welche Testfarbe passt?', choices: ['Blau', 'Grün'],
  where: 'In der Demo-Session', created: '2026-01-01T10:00:00Z', deadline: null, state: 'open', ...fields,
})
const payload = (items: unknown[]) => JSON.stringify({ notes: [], items })

describe('register boundary', () => {
  test('labels, fallback, sorting and active work versus answered or closed points', () => {
    const result = parsePoints(payload([
      point({ id: 'W-104', state: 'answered', in_progress: true }),
      point({ id: 'W-103', state: 'answered' }), point({ id: 'W-102', state: 'closed' }),
      point({ id: 'W-101', label: 'demo-main-1', created: '2026-01-01T11:00:00Z' }),
      point({ id: 'W-100' }),
    ]))
    expect(result.map(p => p.id)).toEqual(['W-100', 'W-101', 'W-104'])
    expect(result.map(p => p.label)).toEqual(['W-100', 'demo-main-1', 'W-104'])
    expect(result[2]?.inProgress).toBe(true)
  })
  test('validates the envelope and every visible point instead of presenting partial truth', () => {
    for (const text of ['oops', '[]', '{}', payload([point({ created: 'yesterday' })]), payload([point({ choices: [1] })]), payload([point(), point()])]) {
      expect(() => parsePoints(text)).toThrow()
    }
  })
  test('removes terminal controls without losing multiline question text', () => {
    expect(clean('\x1b[31mHello\x1b[0m\nworld\x07')).toBe('Hello\nworld')
  })
  test('reads only list JSON, bounds the command, and reports failures without raw output', async () => {
    const calls: unknown[] = []
    expect(await fetchPoints(async (argv, options) => { calls.push([argv, options]); return { exitCode: 0, stdout: payload([point()]) } })).toMatchObject({ problem: null })
    expect(calls).toEqual([[['aos-wait', 'list', '--json'], { timeoutMs: 5000 }]])
    expect(await fetchPoints(async () => ({ exitCode: 127, stdout: '' }))).toEqual({ points: [], problem: 'aos-wait fehlt' })
    expect(await fetchPoints(async () => { throw new Error('private diagnostic') })).toEqual({ points: [], problem: 'aos-wait nicht erreichbar' })
    expect(await fetchPoints(async () => ({ exitCode: 0, stdout: '{}', isStdoutTruncated: true }))).toMatchObject({ problem: 'aos-wait: Ausgabe zu groß' })
    expect(await fetchPoints(async () => ({ exitCode: 0, stdout: '{}' }))).toMatchObject({ problem: 'aos-wait: ungültige Daten' })
  })
})

describe('scope and timestamps', () => {
  test('identifies only the caller pane, rejects ambiguity and unavailable identity', () => {
    const agents = [{ pane_id: 'p-demo', name: 'demo-main' }, { pane_id: 'p-other', name: 'demo-other' }]
    expect(sessionOwner(JSON.stringify({ result: { agents } }), 'p-demo')).toBe('demo-main')
    expect(sessionOwner(JSON.stringify({ agents }), 'p-missing')).toBe(null)
    expect(sessionOwner(JSON.stringify({ agents: [...agents, agents[0]] }), 'p-demo')).toBe(null)
    expect(sessionOwner('{}', null)).toBe(null)
    expect(sessionOwner('oops', 'p-demo')).toBe(null)
  })
  test('unknown identity never silently means all', () => {
    const points = parsePoints(payload([point(), point({ id: 'W-102', owner: 'demo-other' })]))
    expect(visiblePoints(points, 'demo-main', false)).toHaveLength(1)
    expect(visiblePoints(points, null, false)).toHaveLength(0)
    expect(visiblePoints(points, null, true)).toHaveLength(2)
  })
  test('shows age and an exact deadline with its timezone', () => {
    const now = Date.parse('2026-01-01T11:00:00Z')
    expect(age('2026-01-01T10:00:00Z', now)).toBe('1 Std.')
    expect(age('2026-01-02T10:00:00Z', now)).toBe('0 Min.')
    expect(due('2026-01-01T10:00:00Z', now)).toBe('überfällig: 2026-01-01 10:00:00Z')
    expect(due(null, now)).toBe('keine Frist')
  })
})

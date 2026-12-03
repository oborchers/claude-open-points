import type { EngineInterface, RenderElement } from 'claude-code'
import type { Point, View } from '../types'
import { age, due, visiblePoints } from './data'

type Table = ReturnType<EngineInterface['ui']['resolve']>
export type Actions = { toggle(): void; refresh(): void; select(id: string | null): void; page(step: number): void }
export const PAGE_SIZE = 5
export const scope = (view: View): string => view.all ? 'Alle Sessions' : view.owner ?? 'Session unbekannt'
const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim()
const short = (text: string, width: number): string => {
  const chars = Array.from(oneLine(text))
  return chars.length <= width ? chars.join('') : `${chars.slice(0, Math.max(0, width - 1)).join('')}…`
}

export function band(table: Table, view: View, columns: number): RenderElement | null {
  const { Text } = table
  if (view.problem) return <Text dimColor>{short(view.problem, columns)}</Text>
  const count = visiblePoints(view.points, view.owner, view.all).filter(p => !p.inProgress).length
  if (count === 0) return null
  return <Text>{short(`${count} offene ${count === 1 ? 'Frage' : 'Fragen'} · /open-points`, columns)}</Text>
}

function pointRow(table: Table, point: Point, columns: number, now: number, onPress: () => void): RenderElement {
  const { Box, Text, Button } = table
  return <Box flexDirection="column">
    <Button plain dimColor={point.inProgress} key={`point-${point.id}`} label={short(point.question, columns)} onPress={onPress} />
    <Text dimColor>{short(`${point.label} · ${point.owner} · ${age(point.created, now)} · ${due(point.deadline, now)}${point.inProgress ? ' · in Arbeit' : ''}`, columns)}</Text>
  </Box>
}

export function panel(table: Table, view: View, columns: number, now: number, actions: Actions): RenderElement {
  const { Box, Text, Button } = table
  const points = visiblePoints(view.points, view.owner, view.all)
  const selected = points.find(p => p.id === view.selected)
  const last = Math.max(0, Math.ceil(points.length / PAGE_SIZE) - 1)
  const page = Math.min(view.page, last)
  return <Box flexDirection="column">
    <Text bold>{scope(view)}</Text>
    <Box flexDirection="row" flexWrap="wrap" columnGap={2}>
      <Button plain key="scope" hotkey="a" label={view.all ? 'Eigene' : 'Alle'} onPress={actions.toggle} />
      <Button plain key="refresh" hotkey="r" label="Neu laden" onPress={actions.refresh} />
      {selected && <Button plain key="back" hotkey="b" label="Zurück" onPress={() => actions.select(null)} />}
    </Box>
    {view.problem ? <Text>{view.problem}. Mit r erneut laden.</Text> : view.owner === null && !view.all ?
      <Text>Session unbekannt. Mit a alle Punkte zeigen.</Text> : selected ? <Box flexDirection="column">
        <Text bold>{selected.label}</Text>
        <Text dimColor>{selected.owner} · {age(selected.created, now)}</Text>
        <Text>{due(selected.deadline, now)}</Text>
        {selected.inProgress && <Text dimColor>In Arbeit</Text>}
        <Text>{selected.question}</Text>
        {selected.choices.length > 0 && <Box flexDirection="column">
          <Text bold>Auswahl</Text>
          {selected.choices.map((choice, index) => <Text key={String(index)}>{`${index + 1}. ${choice}`}</Text>)}
        </Box>}
        <Text bold>Antworten bei</Text>
        <Text>{selected.where || selected.owner}</Text>
      </Box> : <Box flexDirection="column">
        {points.length === 0 && <Text>Keine offenen Fragen.</Text>}
        {points.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(point => pointRow(table, point, columns, now, () => actions.select(point.id)))}
        {last > 0 && <Box flexDirection="row" flexWrap="wrap" columnGap={2}>
          {page > 0 && <Button plain key="previous" hotkey="p" label="Vorherige" onPress={() => actions.page(-1)} />}
          <Text>{page + 1}/{last + 1}</Text>
          {page < last && <Button plain key="next" hotkey="n" label="Weitere" onPress={() => actions.page(1)} />}
        </Box>}
      </Box>}
  </Box>
}

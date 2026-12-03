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

/** Group sessions within each work state, keeping all in-progress points at the end. */
export function ordered(view: View): Point[] {
  const points = visiblePoints(view.points, view.owner, view.all)
  if (!view.all) return points
  return [false, true].flatMap(running => {
    const part = points.filter(p => p.inProgress === running)
    const owners = [...new Set(part.map(p => p.owner))]
    return owners.flatMap(owner => part.filter(p => p.owner === owner))
  })
}

export function band(table: Table, view: View, columns: number): RenderElement | null {
  const { Text } = table
  if (view.problem) return <Text dimColor>{short(view.problem, columns)}</Text>
  const count = visiblePoints(view.points, view.owner, view.all).filter(p => !p.inProgress).length
  if (count === 0 && !view.notice) return null
  return <Text>{short(`${count} offene ${count === 1 ? 'Frage' : 'Fragen'}${view.notice ? ' · teils unlesbar' : ''} · /open-points`, columns)}</Text>
}

function pointRow(table: Table, point: Point, now: number, onPress: () => void, sessionHeading?: string): RenderElement {
  const { Box, Text, Button } = table
  return <Box flexDirection="column" gap={1}>
    <Box flexDirection="row" flexWrap="wrap" columnGap={2}>
      {sessionHeading && <Text bold>{sessionHeading}</Text>}
      <Button plain dimColor key={`point-${point.id}`} label={point.label} onPress={onPress} />
      <Text dimColor>{`seit ${age(point.created, now)}`}</Text>
    </Box>
    <Text dimColor={point.inProgress} wrap="wrap">{point.question}</Text>
    {point.deadline && <Text>{due(point.deadline, now)}</Text>}
  </Box>
}

export function panel(table: Table, view: View, columns: number, now: number, actions: Actions): RenderElement {
  const { Box, Text, Button } = table
  const points = ordered(view)
  const selected = points.find(p => p.id === view.selected)
  const last = Math.max(0, Math.ceil(points.length / PAGE_SIZE) - 1)
  const page = Math.min(view.page, last)
  const shown = points.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)
  return <Box flexDirection="column" paddingX={2} paddingY={1} gap={1}>
    <Text bold>{scope(view)}</Text>
    <Box flexDirection="row" flexWrap="wrap" columnGap={3}>
      <Button plain key="scope" hotkey="a" label={view.all ? 'Eigene Session' : 'Alle Sessions'} onPress={actions.toggle} />
      <Button plain key="refresh" hotkey="r" label="Neu laden" onPress={actions.refresh} />
      {selected && <Button plain key="back" hotkey="b" label="Zurück" onPress={() => actions.select(null)} />}
    </Box>
    {view.problem && <Text>{`${view.problem}. Mit r erneut laden.`}</Text>}
    {view.notice && <Text dimColor>{view.notice}</Text>}
    {view.owner === null && !view.all ? <Text>Session wird ermittelt. Mit a alle Punkte zeigen.</Text> : selected ?
      <Box flexDirection="column" gap={1}>
        <Text bold>{selected.label}</Text>
        <Text dimColor>{`${selected.owner} · seit ${age(selected.created, now)}`}</Text>
        {selected.deadline && <Text>{due(selected.deadline, now)}</Text>}
        {selected.inProgress && <Text dimColor>In Arbeit</Text>}
        <Text wrap="wrap">{selected.question}</Text>
        {selected.choices.length > 0 && <Box flexDirection="column" gap={1}>
          <Text bold>Auswahl</Text>
          {selected.choices.map((choice, index) => <Text key={String(index)} wrap="wrap">{`${index + 1}. ${choice}`}</Text>)}
        </Box>}
        <Box flexDirection="column" gap={1} marginTop={1}>
          <Text bold>Hier antworten</Text>
          <Text wrap="wrap">{selected.where || selected.owner}</Text>
        </Box>
      </Box> : <Box flexDirection="column" gap={2} marginTop={1}>
        {points.length === 0 && !view.problem && <Text>Keine offenen Fragen.</Text>}
        {shown.map((point, index) => {
          const previous = shown[index - 1]
          const startsState = index === 0 || previous?.inProgress !== point.inProgress
          const startsSession = view.all && (startsState || previous?.owner !== point.owner)
          return <Box key={point.id} flexDirection="column" gap={1}>
            {startsState && point.inProgress && <Text dimColor>In Arbeit</Text>}
            {pointRow(table, point, now, () => actions.select(point.id), startsSession ? point.owner : undefined)}
          </Box>
        })}
        {last > 0 && <Box flexDirection="row" flexWrap="wrap" columnGap={3}>
          {page > 0 && <Button plain key="previous" hotkey="p" label="Vorherige" onPress={() => actions.page(-1)} />}
          <Text dimColor>{`Seite ${page + 1} von ${last + 1}`}</Text>
          {page < last && <Button plain key="next" hotkey="n" label="Weitere" onPress={() => actions.page(1)} />}
        </Box>}
      </Box>}
  </Box>
}

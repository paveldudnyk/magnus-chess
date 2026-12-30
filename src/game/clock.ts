import type { Color } from 'chess.js'
import { opposite } from './game'

export interface TimeControl {
  /** Он же подпись: 3+2, 10+0. */
  id: string
  initialMs: number
  incrementMs: number
}

export const NO_CLOCK: TimeControl = { id: 'none', initialMs: 0, incrementMs: 0 }

export const TIME_CONTROLS: TimeControl[] = [
  NO_CLOCK,
  { id: '3+2', initialMs: 3 * 60_000, incrementMs: 2_000 },
  { id: '10+0', initialMs: 10 * 60_000, incrementMs: 0 },
]

export interface ClockState {
  control: TimeControl
  remaining: Record<Color, number>
  /** Чьи часы идут; null, если часы стоят. */
  active: Color | null
  /** Когда запустили активные часы. */
  since: number
  flagged: Color | null
}

export function createClock(control: TimeControl): ClockState {
  const { initialMs } = control
  return { control, remaining: { w: initialMs, b: initialMs }, active: null, since: 0, flagged: null }
}

export const hasClock = (clock: ClockState) => clock.control.initialMs > 0

/** Время считаем по отметке, а не тиками: в фоновой вкладке таймеры замедляются. */
export function timeLeft(clock: ClockState, color: Color, now: number): number {
  const elapsed = clock.active === color ? Math.max(0, now - clock.since) : 0
  return Math.max(0, clock.remaining[color] - elapsed)
}

export function pauseClock(clock: ClockState, now: number): ClockState {
  if (!clock.active) return clock
  const remaining = { ...clock.remaining, [clock.active]: timeLeft(clock, clock.active, now) }
  return { ...clock, remaining, active: null }
}

export function startClock(clock: ClockState, color: Color, now: number): ClockState {
  if (!hasClock(clock) || clock.flagged) return clock
  return { ...pauseClock(clock, now), active: color, since: now }
}

/** Ход сделан. Добавку получает только тот, чьи часы шли: первый ход партии лишь запускает часы. */
export function clockAfterMove(clock: ClockState, mover: Color, now: number): ClockState {
  if (!hasClock(clock) || clock.flagged) return clock
  const paused = pauseClock(clock, now)
  const bonus = clock.active === mover ? clock.control.incrementMs : 0
  const remaining = { ...paused.remaining, [mover]: paused.remaining[mover] + bonus }
  return { ...paused, remaining, active: opposite(mover), since: now }
}

export function checkFlag(clock: ClockState, now: number): ClockState {
  if (!clock.active || timeLeft(clock, clock.active, now) > 0) return clock
  return { ...pauseClock(clock, now), flagged: clock.active }
}

/** 9:58, а в последние 20 секунд 0:19.4 */
export function formatTime(ms: number): string {
  if (ms < 20_000) {
    const tenths = Math.ceil(ms / 100)
    return `0:${String(Math.floor(tenths / 10)).padStart(2, '0')}.${tenths % 10}`
  }
  const seconds = Math.ceil(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

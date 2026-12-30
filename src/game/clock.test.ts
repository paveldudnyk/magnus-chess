import { expect, it } from 'vitest'
import { checkFlag, clockAfterMove, createClock, formatTime, NO_CLOCK, pauseClock, startClock, TIME_CONTROLS, timeLeft } from './clock'

const blitz = TIME_CONTROLS.find((control) => control.id === '3+2')!

it('первый ход запускает часы соперника без добавки, дальше добавка начисляется', () => {
  let clock = clockAfterMove(createClock(blitz), 'w', 1_000)
  expect([clock.active, clock.remaining.w]).toEqual(['b', 180_000])
  clock = clockAfterMove(clock, 'b', 11_000)
  expect([clock.active, clock.remaining.b]).toEqual(['w', 172_000])
  expect(timeLeft(clock, 'w', 16_000)).toBe(175_000)
})

it('пауза сохраняет остаток, запуск продолжает с него', () => {
  let clock = pauseClock(startClock(createClock(blitz), 'w', 0), 5_000)
  expect([clock.active, timeLeft(clock, 'w', 99_000)]).toEqual([null, 175_000])
  clock = startClock(clock, 'w', 100_000)
  expect(timeLeft(clock, 'w', 101_000)).toBe(174_000)
})

it('флаг падает один раз, и после него часы стоят', () => {
  const running = startClock(createClock(blitz), 'b', 0)
  expect(checkFlag(running, 179_999)).toBe(running)
  const flagged = checkFlag(running, 180_000)
  expect([flagged.flagged, flagged.active, flagged.remaining.b]).toEqual(['b', null, 0])
  expect(clockAfterMove(flagged, 'b', 181_000)).toBe(flagged)
})

it('без контроля времени часы не идут', () => {
  const clock = createClock(NO_CLOCK)
  expect(clockAfterMove(clock, 'w', 5)).toBe(clock)
})

it('formatTime', () => {
  expect([600_000, 61_000, 19_400, 0].map(formatTime)).toEqual(['10:00', '1:01', '0:19.4', '0:00.0'])
})

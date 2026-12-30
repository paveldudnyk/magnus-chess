import type { Color } from 'chess.js'
import { useEffect, useRef, useState } from 'react'
import {
  checkFlag,
  clockAfterMove,
  createClock,
  NO_CLOCK,
  pauseClock,
  startClock,
  timeLeft,
  type ClockState,
  type TimeControl,
} from './clock'

export function useClock() {
  const [clock, setClock] = useState<ClockState>(() => createClock(NO_CLOCK))
  const [now, setNow] = useState(0)
  // Обработчикам нужно свежее значение сразу, а не после рендера.
  const latest = useRef(clock)

  const update = (next: ClockState) => {
    latest.current = next
    setClock(next)
    setNow(performance.now())
  }

  const running = clock.active !== null
  useEffect(() => {
    if (!running) return
    const id = setInterval(() => update(checkFlag(latest.current, performance.now())), 100)
    return () => clearInterval(id)
  }, [running])

  return {
    clock,
    left: (color: Color) => timeLeft(clock, color, now),
    /** Проверяет флаг прямо сейчас, не дожидаясь таймера. true — время вышло. */
    expired: () => {
      update(checkFlag(latest.current, performance.now()))
      return latest.current.flagged !== null
    },
    afterMove: (mover: Color) => update(clockAfterMove(latest.current, mover, performance.now())),
    start: (color: Color) => update(startClock(latest.current, color, performance.now())),
    pause: () => update(pauseClock(latest.current, performance.now())),
    reset: (control: TimeControl = latest.current.control) => update(createClock(control)),
  }
}

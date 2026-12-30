import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { stillMotion } from '../board/effects'
import { Piece } from '../board/Piece'
import { useI18n } from '../i18n'
import type { MoveClass } from '../review/classify'
import { MoveBadge } from '../review/MoveBadge'

/**
 * Замкнутый путь коня по доске 3×3: он обходит все клетки, кроме средней. Туда ему
 * не попасть, поэтому там стоит процент готовности.
 */
const ROUTE = [[0, 0], [1, 2], [2, 0], [0, 1], [2, 2], [1, 0], [0, 2], [2, 1]] as const
const MARKS: MoveClass[] = ['book', 'best', 'inaccuracy', 'great', 'excellent', 'mistake', 'brilliant', 'blunder']
const HOP_MS = 620
const LAP_MS = HOP_MS * ROUTE.length
/** Доля прыжка, которую конь стоит на клетке. */
const REST = 0.4
const HINT_MS = 2800

export function ReviewLoader({ progress, done, total }: { progress: number; done: number; total: number }) {
  const { t } = useI18n()
  const knight = useRef<HTMLDivElement>(null)
  const [hint, setHint] = useState(0)

  // Перепроверка может ненадолго снять оценку с соседнего хода. Назад процент не идёт,
  // если только не загрузили другую партию.
  const peak = useRef(0)
  if (progress > peak.current || progress < peak.current - 0.3) peak.current = progress
  const percent = Math.round(peak.current * 100)

  useLayoutEffect(() => {
    if (stillMotion()) return
    const spot = ([x, y]: readonly [number, number], scale = 1, lift = 0) => ({
      transform: `translate(${x * 100}%, ${y * 100 - lift}%) scale(${scale})`,
    })
    const frames = ROUTE.flatMap((from, i) => {
      const to = ROUTE[(i + 1) % ROUTE.length]!
      const at = (part: number) => (i + part) / ROUTE.length
      return [
        { ...spot(from), offset: at(0) },
        { ...spot(from), offset: at(REST), easing: 'ease-in' },
        { ...spot([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], 1.22, 16), offset: at((1 + REST) / 2), easing: 'ease-out' },
      ]
    })
    const lap = knight.current?.animate([...frames, { ...spot(ROUTE[0]), offset: 1 }], {
      duration: LAP_MS,
      iterations: Infinity,
    })
    return () => lap?.cancel()
  }, [])

  useEffect(() => {
    const timer = setInterval(() => setHint((current) => current + 1), HINT_MS)
    return () => clearInterval(timer)
  }, [])

  return (
    <div
      role="progressbar"
      aria-label={t.reviewTitle}
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
      className="loader"
    >
      <div className="loader-body">
        <div className="loader-board">
          {ROUTE.map(([x, y], i) => (
            <div
              key={i}
              className={`loader-square ${(x + y) % 2 ? 'sq-dark' : 'sq-light'}`}
              style={{ left: `${(x * 100) / 3}%`, top: `${(y * 100) / 3}%` }}
            >
              <span className="loader-glow" style={{ animationDuration: `${LAP_MS}ms`, animationDelay: `${i * HOP_MS}ms` }} />
              <span
                className="loader-mark"
                style={{ animationDuration: `${LAP_MS}ms`, animationDelay: `${(i + REST + 0.12) * HOP_MS}ms` }}
              >
                <MoveBadge kind={MARKS[i]!} />
              </span>
            </div>
          ))}
          <div className="loader-centre">
            <svg viewBox="0 0 36 36" aria-hidden>
              <circle cx={18} cy={18} r={15.9155} stroke="var(--color-line)" />
              <circle cx={18} cy={18} r={15.9155} stroke="var(--color-good)" strokeDasharray={`${percent} 100`} />
            </svg>
            <span>{percent}%</span>
          </div>
          <div ref={knight} className="loader-knight">
            <Piece code="wN" />
          </div>
        </div>
        <div className="loader-text">
          <p className="text-base font-semibold text-bright">{t.reviewTitle}</p>
          <p key={hint} className="loader-hint">
            {t.reviewSteps[hint % t.reviewSteps.length]}
          </p>
          <p className="tabular-nums text-dim">{t.reviewing(done, total)}</p>
        </div>
      </div>
    </div>
  )
}

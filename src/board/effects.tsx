import type { Color, Move, Square } from 'chess.js'
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import type { Point } from './geometry'
import { Piece } from './Piece'

/** За это время фигура доезжает до клетки. Взятие, шах и мат показываются сразу после. */
export const SLIDE_MS = 180

export interface Step {
  fen: string
  move: Move
  /** Задержка эффектов: ноль, если фигуру принесли мышью и ехать ей не нужно. */
  delay: number
}

export const stillMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Последний шаг вперёд на один ход. Перемотка и откат эффектов не вызывают: они
 * относятся к сделанному ходу, а не к любой смене позиции.
 */
export function useStep(fen: string, lastMove: Move | undefined, droppedOn: React.RefObject<Square | null>): Step | null {
  const previous = useRef(fen)
  const [step, setStep] = useState<Step | null>(null)
  // До отрисовки: иначе взятая фигура на кадр исчезнет и появится снова.
  useLayoutEffect(() => {
    if (previous.current === fen) return
    const forward = lastMove?.after === fen && lastMove.before === previous.current
    previous.current = fen
    const dropped = lastMove && droppedOn.current === lastMove.to
    setStep(forward && !stillMotion() ? { fen, move: lastMove, delay: dropped ? 0 : SLIDE_MS } : null)
  }, [fen, lastMove, droppedOn])
  return step?.fen === fen ? step : null
}

/** Взятая фигура ждёт, пока до неё доедут, и разлетается вместе с кольцом. */
export function CaptureEffect({ step, place }: { step: Step; place(square: Square): CSSProperties }) {
  const { move } = step
  if (!move.captured) return null
  const square = move.isEnPassant() ? (`${move.to[0]}${move.from[1]}` as Square) : move.to
  const enemy = move.color === 'w' ? 'b' : 'w'
  return (
    <div className="fx" style={{ ...place(square), ...after(step.delay) }} data-fx="capture">
      <div className="fx-taken">
        <Piece code={enemy + move.captured.toUpperCase()} />
      </div>
      <div className="fx-ring" />
    </div>
  )
}

/** Две красные волны от короля. */
export function CheckEffect({ step, style }: { step: Step; style: CSSProperties }) {
  return (
    <div className="fx" style={{ ...style, ...after(step.delay) }} data-fx="check">
      <div className="fx-wave" />
      <div className="fx-wave fx-wave-late" />
    </div>
  )
}

const CONFETTI = ['#f5c542', '#e8604c', '#5b9bd5', '#7fb04f', '#f0ede6', '#b07cc6']
const PIECES = 70

/** Конфетти вылетает от короля победителя и осыпается вниз. */
export function Confetti({ from, delay }: { from: Point; delay: number }) {
  // Разброс считается один раз: иначе при каждом рендере бумажки прыгали бы.
  const [papers] = useState(() =>
    Array.from({ length: PIECES }, (_, i) => ({
      '--dx': `${(Math.random() - 0.5) * 95}cqw`,
      '--up': `${-8 - Math.random() * (12 + from.y * 9)}cqw`,
      '--turn': `${(Math.random() - 0.5) * 1600}deg`,
      '--fall': `${1500 + Math.random() * 1100}ms`,
      background: CONFETTI[i % CONFETTI.length],
      width: `${0.9 + Math.random() * 0.9}cqw`,
      height: `${1.3 + Math.random() * 1.1}cqw`,
    })),
  )
  return (
    <div
      className="fx-confetti"
      style={{ left: `${(from.x + 0.5) * 12.5}%`, top: `${(from.y + 0.5) * 12.5}%`, ...after(delay) }}
      data-fx="confetti"
      aria-hidden
    >
      {papers.map((style, i) => (
        <i key={i} style={style as CSSProperties} />
      ))}
    </div>
  )
}

/** Знак на короле после мата: корона у победителя, решётка у проигравшего. */
export function KingMark({ won, color, ...rest }: { won: boolean; color: Color; style: CSSProperties }) {
  return (
    <div className="king-mark" data-king={color} {...rest}>
      <svg viewBox="0 0 24 24" aria-hidden>
        <circle cx={12} cy={12} r={12} fill={won ? '#629924' : '#c42f2a'} />
        {won ? (
          <path fill="#fff" d="M5 8.2l3.6 3.2L12 5.8l3.4 5.6L19 8.2l-1.4 7.6H6.4zM6.4 17h11.2v1.8H6.4z" />
        ) : (
          <path d="M9.8 6.2L8.4 17.8M15.6 6.2l-1.4 11.6M6.2 9.8h12M5.8 14.2h12" stroke="#fff" strokeWidth={2} strokeLinecap="round" />
        )}
      </svg>
    </div>
  )
}

export const after = (delay: number) => ({ '--delay': `${delay}ms` }) as CSSProperties

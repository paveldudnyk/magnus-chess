import { SQUARES, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { arrowPath, findSlides, piecesFromFen, pointToSquare, squareToPoint, type Point } from './geometry'
import { useI18n } from '../i18n'
import type { MoveClass } from '../review/classify'
import { MoveBadge } from '../review/MoveBadge'
import { after, CaptureEffect, CheckEffect, Confetti, KingMark, SLIDE_MS, stillMotion, useStep } from './effects'
import { Piece } from './Piece'

type Brush = 'green' | 'red' | 'blue'
/** Стрелка; если from и to совпадают — выделенная клетка. */
interface Shape {
  from: Square
  to: Square
  brush: Brush
}

const BRUSHES: Record<Brush, string> = { green: '#15781b', red: '#b3261e', blue: '#1f5fbf' }
const HINT_COLOR = '#2f6fd6'
const DRAG_THRESHOLD_PX = 4
const PROMOTIONS: PieceSymbol[] = ['q', 'n', 'r', 'b']

interface BoardProps {
  fen: string
  orientation: Color
  /** Легальные ходы; пустой список запрещает ходить. */
  legalMoves: Move[]
  lastMove: Move | undefined
  /** Клетка короля под шахом. */
  checkSquare: Square | undefined
  /** Кто поставил мат в показанной позиции. */
  winner: Color | undefined
  /** Лучший ход движка в UCI. */
  hint: string | undefined
  /** Оценка последнего хода: значок в углу клетки, куда он пришёл. */
  badge: MoveClass | undefined
  onMove(from: Square, to: Square, promotion?: PieceSymbol): void
}

interface Drag {
  square: Square
  element: HTMLElement
  start: Point
  moved: boolean
  wasSelected: boolean
}

/** Всё, что нарисовано или выбрано на доске, относится к одной позиции и исчезает со сменой хода. */
interface Marks {
  fen: string
  selected: Square | null
  shapes: Shape[]
  promotion: { from: Square; to: Square } | null
}

/** Верхний угол клетки; у края доски значок сдвигается внутрь, чтобы его не обрезало. */
const cornerOf = ({ x, y }: Point, side: 'left' | 'right' = 'right') => ({
  left: `${side === 'right' ? Math.min((x + 1) * 12.5 - 3.1, 94.6) : Math.max(x * 12.5 - 2.1, 0.3)}%`,
  top: `${Math.max(y * 12.5 - 2.2, 0.3)}%`,
})

const place = ({ x, y }: Point) => ({ left: `${x * 12.5}%`, top: `${y * 12.5}%` })

export function Board({ fen, orientation, legalMoves, lastMove, checkSquare, winner, hint, badge, onMove }: BoardProps) {
  const { t } = useI18n()
  const root = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const droppedOn = useRef<Square | null>(null)
  const [dragging, setDragging] = useState<Square | null>(null)
  const [hover, setHover] = useState<Square | null>(null)
  const [draft, setDraft] = useState<Shape | null>(null)
  const [storedMarks, setMarks] = useState<Marks | null>(null)

  const cleanMarks: Marks = { fen, selected: null, shapes: [], promotion: null }
  const marks = storedMarks?.fen === fen ? storedMarks : cleanMarks
  const { shapes, promotion } = marks
  // Когда ходить нельзя (партия окончена, упал флаг), выбранной фигуры тоже нет.
  const selected = legalMoves.length > 0 ? marks.selected : null

  const pieces = useMemo(() => piecesFromFen(fen), [fen])
  const turn = fen.split(' ')[1] as Color
  const targets = useMemo(
    () => new Set(legalMoves.filter((move) => move.from === selected).map((move) => move.to)),
    [legalMoves, selected],
  )

  const step = useStep(fen, lastMove, droppedOn)
  useSlideAnimation(root, pieces, orientation, droppedOn)
  const at = (square: Square) => place(squareToPoint(square, orientation))
  const delay = after(step?.delay ?? 0)
  const kings = winner ? [...pieces].filter(([, code]) => code[1] === 'K') : []

  // Позиция сменилась прямо во время перетаскивания (клавиши ←/→): отпускаем фигуру.
  useEffect(() => () => cancelDrag(), [fen])

  useEffect(() => {
    if (!promotion) return
    const close = (event: KeyboardEvent) => event.key === 'Escape' && setMarks(null)
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [promotion])

  function squareAt(event: PointerEvent): Square | null {
    const rect = root.current!.getBoundingClientRect()
    const x = ((event.clientX - rect.left) / rect.width) * 8
    const y = ((event.clientY - rect.top) / rect.height) * 8
    return pointToSquare({ x, y }, orientation)
  }

  function cancelDrag() {
    if (drag.current) drag.current.element.style.transform = ''
    drag.current = null
    setDragging(null)
    setHover(null)
  }

  function commit(from: Square, to: Square) {
    if (legalMoves.some((move) => move.from === from && move.to === to && move.promotion)) {
      setMarks({ ...cleanMarks, promotion: { from, to } })
    } else {
      setMarks(null)
      onMove(from, to)
    }
  }

  function handlePointerDown(event: PointerEvent) {
    const square = squareAt(event)
    if (!square) return
    if (event.button === 2) {
      event.currentTarget.setPointerCapture(event.pointerId)
      setDraft({ from: square, to: square, brush: brushFor(event) })
      return
    }
    if (event.button !== 0) return

    if (selected && targets.has(square)) {
      commit(selected, square)
      return
    }
    const mine = pieces.get(square)?.[0] === turn && legalMoves.length > 0
    // Левый клик в любом случае стирает стрелки и выделение клеток.
    setMarks({ ...cleanMarks, selected: mine ? square : null })
    // Ищем по клетке, а не по event.target: фигура могла ещё не доехать до своего места.
    const element = root.current!.querySelector<HTMLElement>(`[data-piece="${square}"]`)
    if (!mine || !element) return
    for (const animation of element.getAnimations()) animation.finish()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = {
      square,
      element,
      start: { x: event.clientX, y: event.clientY },
      moved: false,
      wasSelected: selected === square,
    }
  }

  function handlePointerMove(event: PointerEvent) {
    if (draft) {
      const to = squareAt(event) ?? draft.from
      if (to !== draft.to) setDraft({ ...draft, to })
      return
    }
    const current = drag.current
    if (!current) return
    // Правая кнопка во время перетаскивания отменяет его.
    if (event.buttons & 2) {
      cancelDrag()
      return
    }
    const distance = Math.hypot(event.clientX - current.start.x, event.clientY - current.start.y)
    if (!current.moved && distance < DRAG_THRESHOLD_PX) return
    if (!current.moved) {
      current.moved = true
      setDragging(current.square)
    }
    // Двигаем фигуру напрямую, без рендера React на каждый пиксель.
    const rect = root.current!.getBoundingClientRect()
    const size = rect.width / 8
    const home = squareToPoint(current.square, orientation)
    const x = event.clientX - rect.left - (home.x + 0.5) * size
    const y = event.clientY - rect.top - (home.y + 0.5) * size
    current.element.style.transform = `translate(${x}px, ${y}px)`
    setHover(squareAt(event))
  }

  function handlePointerUp(event: PointerEvent) {
    if (draft) {
      setDraft(null)
      setMarks({ ...marks, shapes: toggleShape(shapes, draft) })
      return
    }
    const current = drag.current
    if (!current) return
    cancelDrag()
    const square = squareAt(event)
    if (!current.moved) {
      if (current.wasSelected) setMarks(cleanMarks)
    } else if (square && targets.has(square)) {
      droppedOn.current = square
      commit(current.square, square)
    } else if (square !== current.square) {
      setMarks(cleanMarks)
    }
  }

  const visibleShapes = draft ? [...shapes.filter((shape) => !sameShape(shape, draft)), draft] : shapes
  const highlights = new Map<Square, string>()
  if (lastMove) {
    highlights.set(lastMove.from, 'sq-last')
    highlights.set(lastMove.to, 'sq-last')
  }
  if (selected) highlights.set(selected, 'sq-selected')

  return (
    <div
      ref={root}
      role="application"
      aria-label={`${t.board}. ${t.turn[turn]}`}
      className={`board ${dragging ? 'cursor-grabbing' : ''}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        cancelDrag()
        setDraft(null)
      }}
      onContextMenu={(event) => event.preventDefault()}
    >
      {SQUARES.map((square) => {
        const point = squareToPoint(square, orientation)
        const dark = (point.x + point.y) % 2 === 1
        const isTarget = targets.has(square)
        return (
          <div
            key={square}
            data-square={square}
            className={`sq ${dark ? 'sq-dark' : 'sq-light'} ${highlights.get(square) ?? ''}`}
            style={place(point)}
          >
            {square === checkSquare && <div key={fen} className="sq-check" style={delay} />}
            {visibleShapes.map(
              (shape) =>
                shape.from === square &&
                shape.to === square && (
                  <div key={shape.brush} className="sq-mark" style={{ background: BRUSHES[shape.brush] }} />
                ),
            )}
            {isTarget && <div className={pieces.has(square) ? 'sq-capture' : 'sq-dot'} />}
            {dragging && isTarget && hover === square && <div className="sq-hover" />}
            {point.x === 0 && <span className="coord left-[6%] top-[9%]">{square[1]}</span>}
            {point.y === 7 && <span className="coord bottom-[5%] right-[7%]">{square[0]}</span>}
          </div>
        )
      })}

      {step && <CaptureEffect key={`capture ${fen}`} step={step} place={at} />}
      {step && checkSquare && <CheckEffect key={`check ${fen}`} step={step} style={at(checkSquare)} />}

      {[...pieces].map(([square, code]) => (
        <div
          key={`${square}${code}`}
          data-piece={square}
          className={`piece ${code[0] === turn && legalMoves.length > 0 ? 'piece-mine' : ''} ${
            dragging === square ? 'piece-lifted z-20' : ''
          } ${promotion?.from === square ? 'opacity-0' : ''}`}
          style={place(squareToPoint(square, orientation))}
        >
          <div className={step && square === checkSquare ? 'piece-shake' : ''} style={delay}>
            <Piece code={code} />
          </div>
        </div>
      ))}

      {kings.map(([square, code]) => (
        <KingMark
          key={code}
          color={code[0] as Color}
          won={code[0] === winner}
          style={{ ...cornerOf(squareToPoint(square, orientation), 'left'), ...delay }}
        />
      ))}
      {step && winner && (
        <Confetti
          key={`confetti ${fen}`}
          from={squareToPoint(kings.find(([, code]) => code[0] === winner)![0], orientation)}
          delay={step.delay + 120}
        />
      )}

      {badge && lastMove && (
        <div key={fen} className="review-mark" style={cornerOf(squareToPoint(lastMove.to, orientation))}>
          <MoveBadge kind={badge} />
        </div>
      )}

      <svg viewBox="0 0 8 8" className="pointer-events-none absolute inset-0 z-10 size-full" aria-hidden>
        {hint && (
          <path
            data-hint={hint}
            d={arrow(hint.slice(0, 2) as Square, hint.slice(2, 4) as Square, orientation, 0.2)}
            fill={HINT_COLOR}
            opacity={0.62}
          />
        )}
        {visibleShapes.map(
          (shape) =>
            shape.from !== shape.to && (
              <path
                key={`${shape.from}${shape.to}`}
                data-arrow={`${shape.from}${shape.to}`}
                d={arrow(shape.from, shape.to, orientation)}
                fill={BRUSHES[shape.brush]}
                opacity={shape === draft ? 0.55 : 0.72}
              />
            ),
        )}
      </svg>

      {promotion && (
        <PromotionPicker
          square={promotion.to}
          color={turn}
          orientation={orientation}
          onPick={(piece) => {
            setMarks(null)
            onMove(promotion.from, promotion.to, piece)
          }}
          onCancel={() => {
            droppedOn.current = null
            setMarks(null)
          }}
        />
      )}
    </div>
  )
}

function PromotionPicker(props: {
  square: Square
  color: Color
  orientation: Color
  onPick(piece: PieceSymbol): void
  onCancel(): void
}) {
  const { x, y } = squareToPoint(props.square, props.orientation)
  const { t } = useI18n()
  const names: Partial<Record<PieceSymbol, string>> = t.promotion
  return (
    <div
      className="absolute inset-0 z-30 bg-black/55"
      onPointerDown={(event) => {
        event.stopPropagation()
        if (event.target === event.currentTarget) props.onCancel()
      }}
      // Иначе доска примет отпускание кнопки за конец своего жеста.
      onPointerUp={(event) => event.stopPropagation()}
    >
      {PROMOTIONS.map((piece, i) => (
        <button
          key={piece}
          type="button"
          autoFocus={i === 0}
          aria-label={names[piece]}
          title={names[piece]}
          className="promotion"
          style={place({ x, y: y === 0 ? i : 7 - i })}
          onClick={() => props.onPick(piece)}
        >
          <Piece code={props.color + piece.toUpperCase()} />
        </button>
      ))}
    </div>
  )
}

/** После смены позиции фигуры плавно приезжают со старых клеток. */
function useSlideAnimation(
  root: React.RefObject<HTMLDivElement | null>,
  pieces: Map<Square, string>,
  orientation: Color,
  droppedOn: React.RefObject<Square | null>,
) {
  const previous = useRef({ pieces, orientation })
  useLayoutEffect(() => {
    const before = previous.current
    previous.current = { pieces, orientation }
    const dropped = droppedOn.current
    if (before.pieces === pieces) return
    droppedOn.current = null
    if (before.orientation !== orientation) return
    if (stillMotion()) return

    for (const { from, to } of findSlides(before.pieces, pieces)) {
      const element = root.current?.querySelector(`[data-piece="${to}"]`)
      // Фигуру, которую принесли мышью, второй раз двигать не нужно: она просто опускается.
      if (to === dropped) {
        element?.animate([{ transform: 'scale(1.12)' }, { transform: 'none' }], { duration: 130, easing: 'ease-out' })
        continue
      }
      const start = squareToPoint(from, orientation)
      const end = squareToPoint(to, orientation)
      const shift = (part: number) =>
        `translate(${(start.x - end.x) * 100 * part}%, ${(start.y - end.y) * 100 * part}%)`
      element?.animate(
        [
          { transform: `${shift(1)} scale(1)`, zIndex: 20 },
          { transform: `${shift(0.35)} scale(1.1)`, zIndex: 20 },
          { transform: 'none', zIndex: 20 },
        ],
        { duration: SLIDE_MS, easing: 'ease-out' },
      )
    }
  }, [root, pieces, orientation, droppedOn])
}

const arrow = (from: Square, to: Square, orientation: Color, width?: number) =>
  arrowPath(squareToPoint(from, orientation), squareToPoint(to, orientation), width)

const sameShape = (a: Shape, b: Shape) => a.from === b.from && a.to === b.to

/** Повтор того же жеста стирает фигуру, другим цветом — перекрашивает. */
function toggleShape(shapes: Shape[], next: Shape): Shape[] {
  const existing = shapes.find((shape) => sameShape(shape, next))
  const rest = shapes.filter((shape) => shape !== existing)
  return existing?.brush === next.brush ? rest : [...rest, next]
}

function brushFor(event: PointerEvent): Brush {
  if (event.shiftKey || event.ctrlKey) return 'red'
  return event.altKey ? 'blue' : 'green'
}

import type { Color, Square } from 'chess.js'

export type Point = { x: number; y: number }

/** Клетка в координатах экрана: (0, 0) — левый верхний угол, сторона клетки равна 1. */
export function squareToPoint(square: Square, orientation: Color): Point {
  const file = square.charCodeAt(0) - 97
  const rank = Number(square[1]) - 1
  return orientation === 'w' ? { x: file, y: 7 - rank } : { x: 7 - file, y: rank }
}

/** Обратное преобразование; null, если точка вне доски. */
export function pointToSquare({ x, y }: Point, orientation: Color): Square | null {
  const col = Math.floor(x)
  const row = Math.floor(y)
  if (col < 0 || col > 7 || row < 0 || row > 7) return null
  const file = orientation === 'w' ? col : 7 - col
  const rank = orientation === 'w' ? 7 - row : row
  return `${String.fromCharCode(97 + file)}${rank + 1}` as Square
}

/** Контур стрелки одной фигурой: полупрозрачная заливка ложится ровно, без тёмного стыка. */
export function arrowPath(from: Point, to: Point, width = 0.17): string {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const length = Math.hypot(dx, dy)
  const head = width * 2.4
  const tail = 0.32
  const tip = length + 0.12
  const neck = tip - head
  const at = (along: number, across: number) => {
    const x = from.x + 0.5 + (dx * along - dy * across) / length
    const y = from.y + 0.5 + (dy * along + dx * across) / length
    return `${x.toFixed(3)} ${y.toFixed(3)}`
  }
  const half = width / 2
  return `M${at(tail, -half)}L${at(neck, -half)}L${at(neck, -head * 0.6)}L${at(tip, 0)}L${at(neck, head * 0.6)}L${at(neck, half)}L${at(tail, half)}Z`
}


/** Фигуры из FEN; код вида `wK`, `bP`. */
export function piecesFromFen(fen: string): Map<Square, string> {
  const pieces = new Map<Square, string>()
  for (const [row, rank] of fen.split(' ')[0]!.split('/').entries()) {
    let file = 0
    for (const char of rank) {
      if (/\d/.test(char)) file += Number(char)
      else {
        const color = char === char.toUpperCase() ? 'w' : 'b'
        pieces.set(`${String.fromCharCode(97 + file)}${8 - row}` as Square, color + char.toUpperCase())
        file++
      }
    }
  }
  return pieces
}

/** Какие фигуры переехали между позициями: ищем ближайшую исчезнувшую такую же. */
export function findSlides(
  before: Map<Square, string>,
  after: Map<Square, string>,
): { from: Square; to: Square }[] {
  const gone = [...before].filter(([square, code]) => after.get(square) !== code)
  const slides: { from: Square; to: Square }[] = []
  for (const [to, code] of after) {
    if (before.get(to) === code) continue
    const target = squareToPoint(to, 'w')
    let best = -1
    let bestDistance = Infinity
    for (const [i, [from, goneCode]] of gone.entries()) {
      if (goneCode !== code) continue
      const source = squareToPoint(from, 'w')
      const distance = Math.hypot(source.x - target.x, source.y - target.y)
      if (distance < bestDistance) [best, bestDistance] = [i, distance]
    }
    if (best >= 0) slides.push({ from: gone.splice(best, 1)[0]![0], to })
  }
  return slides
}

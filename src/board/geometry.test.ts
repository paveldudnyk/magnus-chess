import { DEFAULT_POSITION, SQUARES } from 'chess.js'
import { expect, it } from 'vitest'
import { findSlides, piecesFromFen, pointToSquare, squareToPoint } from './geometry'

it('координаты и клетки взаимно обратны в обеих ориентациях', () => {
  expect(squareToPoint('a1', 'w')).toEqual({ x: 0, y: 7 })
  expect(squareToPoint('a1', 'b')).toEqual({ x: 7, y: 0 })
  for (const color of ['w', 'b'] as const) {
    for (const square of SQUARES) expect(pointToSquare(squareToPoint(square, color), color)).toBe(square)
  }
  expect(pointToSquare({ x: 8, y: 0 }, 'w')).toBeNull()
  expect(pointToSquare({ x: 3, y: -0.1 }, 'w')).toBeNull()
})

it('piecesFromFen', () => {
  const pieces = piecesFromFen(DEFAULT_POSITION)
  expect([pieces.size, pieces.get('e1'), pieces.get('d8'), pieces.get('h7')]).toEqual([32, 'wK', 'bQ', 'bP'])
})

it('рокировка двигает обе фигуры, взятие не путает цвета', () => {
  const slides = (a: string, b: string) => findSlides(piecesFromFen(a), piecesFromFen(b))
  expect(slides('4k3/8/8/8/8/8/8/4K2R w', '4k3/8/8/8/8/8/8/5RK1 b')).toEqual([
    { from: 'h1', to: 'f1' },
    { from: 'e1', to: 'g1' },
  ])
  expect(slides('4k3/8/8/3p4/4P3/8/8/4K3 w', '4k3/8/8/3P4/8/8/8/4K3 b')).toEqual([{ from: 'e4', to: 'd5' }])
})

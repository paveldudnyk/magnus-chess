import { Chess, type Move } from 'chess.js'
import { describe, expect, it } from 'vitest'
import type { Score } from '../engine/uci'
import { loadOpenings, type Book } from './book'
import { linear } from '../game/tree'
import { isSacrifice, positionsToVerify, reviewTree, type PositionEval } from './classify'

const cp = (value: number): Score => ({ type: 'cp', value })
const mate = (value: number): Score => ({ type: 'mate', value })
const noBook: Book = () => false

function line(fen: string | undefined, ...sans: string[]): Move[] {
  const chess = new Chess(fen)
  return sans.map((san) => chess.move(san))
}

/** Оценки позиций по порядку: до первого хода, после первого и так далее. */
function review(moves: Move[], positions: Partial<PositionEval>[], isBook = noBook) {
  const evals = new Map<string, PositionEval>()
  for (const [i, position] of positions.entries()) {
    const fen = i === 0 ? moves[0]!.before : moves[i - 1]!.after
    evals.set(fen, { depth: 14, legal: 20, best: 'a1a1', line: [], score: cp(0), second: cp(0), ...position })
  }
  return reviewTree(linear(moves), evals, isBook).map(({ review }) => review?.kind ?? null)
}

describe('потеря ожидаемых очков', () => {
  const [e4] = [line(undefined, 'e4')]
  it.each([
    ['best', 'e2e4', 0],
    ['excellent', 'd2d4', -15],
    ['good', 'd2d4', -40],
    ['inaccuracy', 'd2d4', -90],
    ['mistake', 'd2d4', -160],
    ['blunder', 'd2d4', -400],
  ])('%s', (kind, best, after) => {
    expect(review(e4, [{ best }, { score: cp(after as number) }])).toEqual([kind])
  })

  it('для чёрных знак обратный', () => {
    const moves = line(undefined, 'e4', 'e5')
    expect(review(moves, [{ best: 'e2e4' }, {}, { score: cp(400) }])).toEqual(['best', 'blunder'])
  })
})

it('ждёт, пока посчитаны обе соседние позиции', () => {
  expect(review(line(undefined, 'e4', 'e5'), [{ best: 'e2e4' }, {}])).toEqual(['best', null])
})

it('перепроверяет только громкие оценки и только те позиции, что посчитаны неглубоко', () => {
  const moves = line(undefined, 'e4', 'e5')
  const [e4, e5] = moves as [Move, Move]
  const evals = new Map([[e5.before, { depth: 18, legal: 20, best: null, line: [], score: cp(0), second: null }]])
  expect(positionsToVerify({ move: moves[1]!, reply: moves[0] }, 'best', evals, 18)).toEqual([])
  expect(positionsToVerify({ move: moves[1]!, reply: moves[0] }, 'blunder', evals, 18)).toEqual([e5.after])
  expect(positionsToVerify({ move: moves[1]!, reply: moves[0] }, 'miss', evals, 18)).toEqual([e5.after, e4.before])
})

it('единственный легальный ход — вынужденный', () => {
  expect(review(line(undefined, 'e4'), [{ legal: 1, second: null }, { score: cp(-300) }])).toEqual(['forced'])
})

describe('great', () => {
  const quiet = line(undefined, 'Nf3')
  it('единственный хороший ход', () => {
    expect(review(quiet, [{ best: 'g1f3', second: cp(-200) }, {}])).toEqual(['great'])
  })
  it('обычное взятие в ответ им не считается', () => {
    const recapture = line(undefined, 'e4', 'd5', 'exd5', 'Qxd5')
    expect(review(recapture, [{}, {}, {}, { best: 'd8d5', second: cp(300) }, {}]).at(-1)).toBe('best')
  })
})

describe('miss', () => {
  const moves = line(undefined, 'e4', 'e5')
  it('соперник ошибся, шанс упущен, но позиция не хуже прежней', () => {
    expect(review(moves, [{}, { score: cp(-400) }, {}])).toEqual(['blunder', 'miss'])
  })
  it('если стало хуже, чем до ошибки соперника, это зевок', () => {
    expect(review(moves, [{}, { score: cp(-400) }, { score: cp(300) }])).toEqual(['blunder', 'blunder'])
  })
})

describe('жертвы', () => {
  // Морфи — герцог Брауншвейгский и граф Изуар, 1858.
  const opera = line(
    undefined,
    ...'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#'.split(' '),
  )
  const sacrificed = opera.filter((move, i) => isSacrifice(move, opera[i - 2])).map((move) => move.san)

  it('видит жертвы коня, ладьи и ферзя', () => {
    expect(sacrificed).toEqual(expect.arrayContaining(['Nxb5', 'Rxd7', 'Qb8+']))
  })
  it('не принимает за жертву размены и тихие ходы', () => {
    for (const san of ['e4', 'Bxf3', 'Qxf3', 'dxe5', 'Bc4', 'Nc3', 'O-O-O']) expect(sacrificed).not.toContain(san)
  })

  it('незаконченный размен — не жертва', () => {
    // Чёрные взяли ладью, белые дали шах, и только потом заберут свою ладью в ответ.
    const [takes, , block] = line('6k1/5pbp/1Q4p1/8/8/5N2/6PK/r3R3 b - - 0 1', 'Rxe1', 'Qd8+', 'Bf8')
    expect(isSacrifice(block!, takes)).toBe(false)
  })

  const queen = [opera.at(-3)!]
  const best = { best: 'b3b8', score: mate(2) }
  it('лучший ход с жертвой — бриллиантовый', () => {
    expect(review(queen, [{ ...best, second: cp(300) }, { score: mate(1) }])).toEqual(['brilliant'])
  })
  it('но не тогда, когда и без жертвы всё выиграно', () => {
    expect(review(queen, [{ ...best, second: cp(2000) }, { score: mate(1) }])).toEqual(['best'])
  })
})

it('любой мат в один ход — лучший, даже если движок предпочёл другой', () => {
  const moves = line('6k1/5ppp/8/8/8/8/8/R3R1K1 w - - 0 1', 'Ra8#')
  expect(review(moves, [{ best: 'e1e8', score: mate(1), second: mate(1) }, { legal: 0, best: null, score: mate(1) }])).toEqual(['best'])
})

describe('книга', () => {
  it('знает дебют и заканчивается на первом нетеоретическом ходе', async () => {
    const { isBook: book } = await loadOpenings()
    const moves = line(undefined, 'e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ke2')
    const evals = [...moves.map(() => ({})), { score: cp(-300) }]
    expect(review(moves, evals, book)).toEqual([...Array(6).fill('book'), 'blunder'])
  })
  it('не оправдывает грубую ошибку', async () => {
    const { isBook: book } = await loadOpenings()
    const foolsMate = line(undefined, 'f3', 'e5', 'g4')
    expect(foolsMate.every((move) => book(move.after))).toBe(true)
    expect(review(foolsMate, [{}, {}, {}, { score: mate(-1) }], book).at(-1)).toBe('blunder')
  })
})

import { DEFAULT_POSITION } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { mainLineOf, newGame, type Game } from './game'
import { ImportError, parseFen, parsePgn, pvToSan, toPgn } from './notation'

describe('parseFen', () => {
  it('принимает FEN без счётчиков', () => {
    expect(parseFen(' rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - ').startFen).toBe(DEFAULT_POSITION)
    expect(parseFen('4k3/8/8/8/8/8/8/4K2R b K - 7').startFen).toBe('4k3/8/8/8/8/8/8/4K2R b K - 7 1')
  })

  it('убирает рокировку, для которой нет ладьи', () => {
    expect(parseFen('4k3/8/8/8/8/8/8/4K3 w KQkq - 0 1').startFen).toBe('4k3/8/8/8/8/8/8/4K3 w - - 0 1')
  })

  it.each([
    ['пустая строка', ''],
    ['мусор', 'hello world'],
    ['нет короля', '8/8/8/8/8/8/8/4K3 w - - 0 1'],
    ['король под шахом не в свой ход', '4k3/8/8/8/8/8/8/4RK2 w - - 0 1'],
    ['слишком много фигур', 'qqqqkqqq/qqqqqqqq/qqqqqqqq/8/8/8/8/K7 b - - 0 1'],
  ])('отклоняет: %s', (_name, fen) => {
    expect(() => parseFen(fen)).toThrow(ImportError)
  })
})

const movesOf = (game: Game) => mainLineOf(game).moves
const movetext = (game: Game) => toPgn(game, game.result).split('\n\n')[1]!.replaceAll('\n', ' ')

describe('PGN', () => {
  const pgn = `[Event "Тест"]
[White "Morphy"]
[Black "Duke"]
[Result "1-0"]

1. e4 {[%clk 0:03:00] лучший} e5 2. Nf3 d6 (2... Nc6 3. Bb5) 3. d4 $1 Bg4 1-0`

  it('читает партию с комментариями, вариантами и оценками', () => {
    const game = parsePgn(pgn)
    expect(movesOf(game).map((move) => move.san)).toEqual(['e4', 'e5', 'Nf3', 'd6', 'd4', 'Bg4'])
    expect([game.headers.White, game.result, game.startFen]).toEqual(['Morphy', '1-0', DEFAULT_POSITION])
  })

  it('переживает экспорт и повторный импорт', () => {
    const game = parsePgn(pgn)
    const again = parsePgn(toPgn(game, game.result))
    expect(movesOf(again).map((move) => move.after)).toEqual(movesOf(game).map((move) => move.after))
    expect([again.headers.Black, again.result]).toEqual(['Duke', '1-0'])
  })

  it('сохраняет нестандартную начальную позицию', () => {
    const start = '4k3/P7/8/8/8/8/8/4K3 w - - 0 1'
    const game = parsePgn(`[SetUp "1"]\n[FEN "${start}"]\n\n1. a8=Q+ Kd7 *`)
    expect(game.startFen).toBe(start)
    expect(toPgn(game, '*')).toContain(`[FEN "${start}"]`)
    expect(parsePgn(toPgn(newGame(start), '*')).startFen).toBe(start)
  })

  it('сохраняет варианты, в том числе вложенные', () => {
    const text = '1. e4 (1. d4 d5 2. c4) 1... e5 (1... c5 2. Nf3 (2. c3 d5) 2... d6) (1... e6) 2. Nf3 d6 1-0'
    const game = parsePgn(`[Result "1-0"]\n\n${text}`)
    expect(movetext(game)).toBe(text)
    expect(parsePgn(toPgn(game, '1-0')).tree).toEqual(game.tree)
    expect(movetext(parsePgn(pgn))).toBe('1. e4 e5 2. Nf3 d6 (2... Nc6 3. Bb5) 3. d4 Bg4 1-0')
  })

  it('читает варианты вперемешку с комментариями и бросает только битые', () => {
    const game = parsePgn('1.e4! {см. (1.d4)} e5 (1...c5!? $5 2.Nf3 ; дальше (…)\n 2...Ke4 3.d4) (1...0-0 2.d4) 2.Nf3 *')
    expect(movetext(game)).toBe('1. e4 e5 (1... c5 2. Nf3) 2. Nf3 *')
  })

  it('отклоняет пустой текст и невозможные ходы', () => {
    expect(() => parsePgn('  ')).toThrow(ImportError)
    expect(() => parsePgn('1. e4 e5 2. Ke4')).toThrow(ImportError)
  })
})

it('pvToSan нумерует ходы с любой стороны и не падает на битом ходе', () => {
  expect(pvToSan(DEFAULT_POSITION, ['e2e4', 'e7e5', 'g1f3'])).toBe('1. e4 e5 2. Nf3')
  const black = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
  expect(pvToSan(black, ['c7c5', 'g1f3', 'zzzz'])).toBe('1... c5 2. Nf3')
  expect(pvToSan('4k3/P7/8/8/8/8/8/4K3 w - - 0 1', ['a7a8q'])).toBe('1. a8=Q+')
})

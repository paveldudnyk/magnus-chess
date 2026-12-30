import { Chess, type Move } from 'chess.js'
import { describe, expect, it } from 'vitest'
import type { Score } from '../engine/uci'
import { openingRu } from '../i18n/openings.ru'
import { remarkEn } from '../i18n/remarks.en'
import { remarkRu } from '../i18n/remarks.ru'
import data from './book.json'
import type { MoveClass, PositionEval } from './classify'
import { explainMove, follow, haulOf } from './explain'

const cp = (value: number): Score => ({ type: 'cp', value })
const mate = (value: number): Score => ({ type: 'mate', value })

interface Setup {
  fen?: string
  /** Ходы партии; объясняем последний. */
  moves: string[]
  kind: MoveClass
  before?: Partial<PositionEval>
  after?: Partial<PositionEval>
  opening?: string
}

function explain({ fen, moves, kind, before, after, opening }: Setup) {
  const chess = new Chess(fen)
  const played: Move[] = moves.map((san) => chess.move(san))
  const last = played.at(-1)!
  const base: PositionEval = { depth: 18, legal: 20, best: null, line: [], score: cp(0), second: null }
  const evals = new Map([
    [last.before, { ...base, ...before }],
    [last.after, { ...base, ...after }],
  ])
  const best = before?.line?.[0] ?? null
  return explainMove(played, played.length - 1, { kind, best }, evals, opening)
}

const ru = (setup: Setup) => explain(setup).map(remarkRu)

describe('чем хорош ход', () => {
  it('вилка и шах одним ходом', () => {
    const setup: Setup = { fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', moves: ['Nc7+'], kind: 'best' }
    expect(ru(setup)[0]).toBe('конь нападает сразу на короля и ладью')
    expect(explain(setup).map(remarkEn)[0]).toBe('the knight attacks the king and the rook at once')
  })

  it('фигура, которую сразу снимут, никому не угрожает', () => {
    expect(ru({ fen: 'r2qk3/8/8/3N4/8/8/8/4K3 w - - 0 1', moves: ['Nc7+'], kind: 'best' })[0]).toBe('белые дают шах')
  })

  it('связка с ферзём, но не раньше, чем слон встал на линию', () => {
    expect(ru({ moves: ['e4', 'e5', 'Nf3', 'd6', 'd4', 'Bg4'], kind: 'best' })).toEqual([
      'слон связывает коня, за которым стоит ферзь',
      'слон вступает в игру',
    ])
  })

  it('взятие в ответ отличается от выигрыша фигуры', () => {
    expect(ru({ moves: ['e4', 'd5', 'exd5', 'Qxd5'], kind: 'best' })[0]).toBe('чёрные берут пешку в ответ')
    expect(ru({ fen: '4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', moves: ['Rxd5'], kind: 'best' })[0]).toBe('белые выигрывают коня')
  })

  it('размен', () => {
    const fen = '4k3/8/2p5/3b4/8/2N5/8/4K3 w - - 0 1'
    expect(ru({ fen, moves: ['Nxd5'], kind: 'best', after: { line: ['c6d5'] } })[0]).toBe('белые меняют коня на слона')
  })

  it('рокировка, дебют и вынужденный ход', () => {
    expect(ru({ fen: '4k3/8/8/8/8/8/8/4K2R w K - 0 1', moves: ['O-O'], kind: 'best' })[0]).toMatch('король уходит')
    expect(ru({ moves: ['e4', 'c5'], kind: 'book', opening: 'Sicilian Defense' })).toEqual([
      'Сицилианская защита',
      'пешка борется за центр',
    ])
    expect(ru({ moves: ['e4'], kind: 'forced' })[0]).toBe('других ходов здесь нет')
  })

  it('жертва с матом', () => {
    const setup: Setup = {
      fen: '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 1 16',
      moves: ['Qb8+'],
      kind: 'brilliant',
      after: { line: ['d7b8', 'd1d8'], score: mate(1) },
    }
    expect(ru(setup)).toEqual(['белые жертвуют ферзя', 'белые форсированно ставят мат следующим ходом'])
  })

  it('тихому ходу без доводов остаётся оценка позиции', () => {
    const fen = 'r4rk1/pppppppp/8/8/8/8/PPPPPPPP/R4RK1 w - - 0 1'
    expect(ru({ fen, moves: ['Kh1'], kind: 'best' })).toEqual(['позиция примерно равная'])
    expect(ru({ fen, moves: ['Kh1'], kind: 'best', after: { score: cp(-900) } })).toEqual(['у чёрных решающий перевес'])
  })
})

describe('чем плох ход', () => {
  it('теряет фигуру, лучший ход уводил её', () => {
    const setup: Setup = {
      fen: '4k3/8/8/8/4p3/5N2/P7/4K3 w - - 0 1',
      moves: ['a3'],
      kind: 'blunder',
      before: { line: ['f3d4'], score: cp(300) },
      after: { line: ['e4f3'], score: cp(-100) },
    }
    expect(ru(setup)).toEqual(['после exf3 белые теряют коня', 'сильнее было Nd4: конь уходит из-под удара'])
    expect(explain(setup).map(remarkEn)).toEqual([
      'after exf3 White loses a knight',
      'a stronger move was Nd4: the knight moves out of danger',
    ])
  })

  it('пропускает мат и упускает свой', () => {
    expect(ru({ moves: ['f3', 'e5', 'g4'], kind: 'blunder', after: { line: ['d8h4'], score: mate(-1) } })[0]).toBe(
      'теперь чёрные сразу ставят мат: Qh4#',
    )
    const missed: Setup = {
      fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1',
      moves: ['Kf1'],
      kind: 'mistake',
      before: { line: ['a1a8'], score: mate(1) },
      after: { score: cp(500) },
    }
    expect(ru(missed)[1]).toBe('сильнее было Ra8#: это мат')
  })

  it('пат', () => {
    const fen = '7k/5K2/8/6Q1/8/8/8/8 w - - 0 1'
    expect(ru({ fen, moves: ['Qg6'], kind: 'blunder', after: { legal: 0 } })[0]).toMatch('пат')
  })

  it('без потери материала говорит о сдвиге оценки', () => {
    const shift = (from: number, to: number) =>
      ru({ moves: ['e4'], kind: 'mistake', before: { score: cp(from) }, after: { score: cp(to) } })[0]
    expect(shift(200, 0)).toBe('перевес белых исчезает, позиция примерно равная')
    expect(shift(0, -200)).toBe('чёрные получают перевес')
    expect(shift(200, -200)).toBe('перевес переходит к чёрным')
    expect(shift(900, 350)).toBe('белые уступают часть перевеса, но остаются в выигрышной позиции')
  })
})

describe('подсчёт материала по варианту', () => {
  const fen = '4k3/8/2p5/3n4/8/2N5/8/3RK3 w - - 0 1'

  it('не останавливается посреди размена', () => {
    expect(follow(fen, ['c3d5', 'c6d5', 'd1d5'], 'w')).toMatchObject({ net: 1, won: ['n', 'p'], lost: ['n'] })
    expect(follow(fen, ['c3d5', 'c6d5'], 'w').net).toBe(0)
  })

  it('не засчитывает прибыль, которая дальше исчезает', () => {
    const line = ['d1d5', 'e8e7', 'e1e2', 'c6d5']
    expect(follow('4k3/8/2p5/3p4/8/8/8/3RK3 w - - 0 1', line, 'w').net).toBe(-4)
  })

  it('сокращает одинаковое и узнаёт качество', () => {
    expect(haulOf(['r'], ['b'])).toEqual({ type: 'exchange' })
    expect(haulOf(['b', 'p', 'q'], ['n'])).toEqual({ type: 'pieces', got: ['q', 'p'], gave: [] })
    expect(haulOf(['q', 'r', 'n', 'p'], [])).toEqual({ type: 'material' })
  })
})

it('для каждого дебюта из книги есть русское название', () => {
  const untranslated = data.names.map((entry) => openingRu(entry.split('|')[0]!)).filter((name) => /^[A-Z]/.test(name))
  expect(untranslated).toEqual([])
  expect(openingRu('Sicilian Defense: Najdorf Variation, English Attack')).toBe('Сицилианская защита: вариант Найдорфа')
})

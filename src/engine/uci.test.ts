import { describe, expect, it } from 'vitest'
import { formatScore, parseBestMove, parseInfo, whiteShare } from './uci'

const info =
  'info depth 18 seldepth 32 multipv 2 score cp -21 nodes 1199162 nps 709563 hashfull 416 time 1690 pv g8f6 d2d3 f8c5'

describe('parseInfo', () => {
  it('читает глубину, номер варианта и ходы', () => {
    expect(parseInfo(info, 'w')).toEqual({
      depth: 18,
      multipv: 2,
      score: { type: 'cp', value: -21 },
      bound: false,
      pv: ['g8f6', 'd2d3', 'f8c5'],
    })
  })

  it('переводит оценку на сторону белых, когда ход чёрных', () => {
    expect(parseInfo(info, 'b')?.score).toEqual({ type: 'cp', value: 21 })
    expect(parseInfo('info depth 5 score mate 3 pv a1a2', 'b')?.score).toEqual({ type: 'mate', value: -3 })
    expect(Object.is(parseInfo('info depth 5 score cp 0 pv a1a2', 'b')?.score.value, 0)).toBe(true)
  })

  it('отмечает неточную оценку', () => {
    expect(parseInfo('info depth 9 multipv 1 score cp 30 upperbound nodes 5 pv e2e4', 'w')?.bound).toBe(true)
  })

  it('пропускает строки без варианта', () => {
    expect(parseInfo('info string NNUE evaluation using nn.nnue', 'w')).toBeNull()
    expect(parseInfo('info depth 12 currmove e2e4 currmovenumber 1', 'w')).toBeNull()
    expect(parseInfo('info depth 0 score mate 0', 'w')).toBeNull()
    expect(parseInfo('bestmove e2e4', 'w')).toBeNull()
  })
})

it('parseBestMove', () => {
  expect(parseBestMove('bestmove e7e8q ponder a7a6')).toBe('e7e8q')
  expect(parseBestMove('bestmove (none)')).toBeNull()
  expect(parseBestMove('readyok')).toBeNull()
})

it('formatScore', () => {
  const cp = (value: number) => formatScore({ type: 'cp', value })
  expect([cp(140), cp(-30), cp(0), cp(3), cp(-4)]).toEqual(['+1.4', '-0.3', '0.0', '0.0', '0.0'])
  expect(formatScore({ type: 'mate', value: 3 })).toBe('#3')
  expect(formatScore({ type: 'mate', value: -2 })).toBe('#-2')
})

it('whiteShare симметрична и упирается в края при мате', () => {
  expect(whiteShare({ type: 'cp', value: 0 })).toBe(50)
  expect(whiteShare({ type: 'cp', value: 200 }) + whiteShare({ type: 'cp', value: -200 })).toBeCloseTo(100)
  expect(whiteShare({ type: 'mate', value: 5 })).toBe(100)
  expect(whiteShare({ type: 'mate', value: -1 })).toBe(0)
})

import { DEFAULT_POSITION } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { canRestore, currentId, gameReducer, initialState, outcomeOf, replay, type GameState } from './game'
import { forksOn, mainLine } from './tree'

const lineOf = ({ game, line }: GameState) => ({ startFen: game.startFen, moves: line.map(({ move }) => move) })
const add = (state: GameState, branch: boolean, sans: string[]) =>
  sans.reduce((current, san) => {
    const move = replay(lineOf(current), current.cursor).move(san)
    return gameReducer(current, { type: 'move', move, branch })
  }, state)
const play = (state: GameState, ...moves: string[]) => add(state, false, moves)
const branch = (state: GameState, ...moves: string[]) => add(state, true, moves)
const goto = (state: GameState, cursor: number) => gameReducer(state, { type: 'goto', cursor })

const sans = (state: GameState) => state.line.map(({ move }) => move.san).join(' ')
const main = (state: GameState) => mainLine(state.game.tree).map(({ move }) => move.san).join(' ')

describe('gameReducer', () => {
  it('ходит, листает и не выходит за края', () => {
    let state = play(initialState(), 'e4', 'e5', 'Nf3')
    expect(sans(state)).toBe('e4 e5 Nf3')
    state = gameReducer(state, { type: 'goto', cursor: 1 })
    expect(state.line[0]!.move.after).toContain(' b ')
    expect(gameReducer(state, { type: 'goto', cursor: 99 }).cursor).toBe(3)
    expect(gameReducer(state, { type: 'goto', cursor: -5 }).cursor).toBe(0)
  })

  it('повтор хода партии сохраняет продолжение', () => {
    let state = gameReducer(play(initialState(), 'e4', 'e5', 'Nf3'), { type: 'goto', cursor: 0 })
    state = play(state, 'e4')
    expect([sans(state), state.cursor]).toEqual(['e4 e5 Nf3', 1])
  })

  it('новый ход из середины заменяет продолжение, но его можно вернуть', () => {
    let state = gameReducer(play(initialState(), 'e4', 'e5', 'Nf3'), { type: 'goto', cursor: 1 })
    state = play(state, 'c5')
    expect([sans(state), canRestore(state)]).toEqual(['e4 c5', true])
    state = gameReducer(state, { type: 'restore' })
    expect([sans(state), state.cursor, canRestore(state)]).toEqual(['e4 e5 Nf3', 3, true])
    expect(sans(gameReducer(state, { type: 'restore' }))).toBe('e4 c5')
  })

  it('серия отмен помнит исходную линию', () => {
    let state = play(initialState(), 'e4', 'e5', 'Nf3', 'Nc6')
    state = gameReducer(state, { type: 'takeback', branch: false })
    state = gameReducer(state, { type: 'takeback', branch: false })
    state = play(state, 'Bc4')
    expect(sans(gameReducer(state, { type: 'restore' }))).toBe('e4 e5 Nf3 Nc6')
  })

  it('не предлагает вернуть то, что и так на доске', () => {
    let state = gameReducer(play(initialState(), 'e4', 'e5'), { type: 'takeback', branch: false })
    expect(canRestore(state)).toBe(true)
    state = play(state, 'e5')
    expect(canRestore(state)).toBe(false)
    expect(canRestore(gameReducer(initialState(), { type: 'load', game: state.game }))).toBe(false)
  })

  it('после сброса партию можно вернуть', () => {
    const state = gameReducer(play(initialState(), 'd4'), { type: 'load', game: initialState().game })
    expect([state.game.startFen, sans(state), canRestore(state)]).toEqual([DEFAULT_POSITION, '', true])
  })

  it('игнорирует ход из чужой позиции', () => {
    const state = initialState()
    const stale = replay(lineOf(play(state, 'e4')), 1).move('e5')
    expect(gameReducer(state, { type: 'move', move: stale, branch: true })).toBe(state)
  })
})

describe('ответвления', () => {
  /** 1. e4 e5 2. Nf3 с вариантом 1... c5 2. Nf3 d6, внутри которого есть 2. c3. */
  function withBranches() {
    const game = { ...play(initialState(), 'e4', 'e5', 'Nf3'), previous: null }
    game.game.result = '1-0'
    const sicilian = branch(goto(game, 1), 'c5', 'Nf3', 'd6')
    return branch(goto(sicilian, 2), 'c3')
  }

  it('новый ход не стирает партию и её результат', () => {
    const state = withBranches()
    expect([sans(state), main(state)]).toEqual(['e4 c5 c3', 'e4 e5 Nf3'])
    expect([state.cursor, state.game.result, canRestore(state)]).toEqual([3, '1-0', false])
    expect(forksOn(state.game.tree, currentId(state)).map(({ move }) => move.san)).toEqual(['c5', 'c3'])
  })

  it('назад и вперёд остаются в варианте, а выбор хода партии возвращает к ней', () => {
    let state = goto(goto(withBranches(), 1), 2)
    expect(state.line[1]!.move.san).toBe('c5')
    state = gameReducer(state, { type: 'select', id: 'e2e4' })
    expect([sans(state), state.cursor]).toEqual(['e4 e5 Nf3', 1])
    // Повтор хода из варианта не создаёт второй такой же.
    state = branch(state, 'c5')
    expect([sans(state), state.game.tree[0]!.next.length]).toEqual(['e4 c5 Nf3 d6', 2])
  })

  it('вариант становится основной линией на всю глубину', () => {
    const before = withBranches()
    const state = gameReducer(before, { type: 'promote', id: currentId(before) })
    expect([main(state), state.cursor, state.game.result]).toEqual(['e4 c5 c3', 3, '*'])
    expect(forksOn(state.game.tree, 'e2e4 e7e5')).toHaveLength(1)
  })

  it('удалённый вариант можно вернуть', () => {
    let state = gameReducer(withBranches(), { type: 'remove', id: 'e2e4 c7c5' })
    expect([sans(state), state.cursor, state.game.result, canRestore(state)]).toEqual(['e4 e5 Nf3', 1, '1-0', true])
    state = gameReducer(state, { type: 'restore' })
    expect([sans(state), state.cursor]).toEqual(['e4 c5 c3', 3])
  })

  it('отмена хода в анализе не трогает соседние варианты', () => {
    const state = gameReducer(withBranches(), { type: 'takeback', branch: true })
    expect([sans(state), state.cursor, main(state)]).toEqual(['e4 c5 Nf3 d6', 2, 'e4 e5 Nf3'])
  })
})

describe('outcomeOf', () => {
  const outcome = (state: GameState) => outcomeOf(replay(lineOf(state), state.cursor))
  it('мат', () => {
    expect(outcome(play(initialState(), 'f3', 'e5', 'g4', 'Qh4#'))).toEqual({ kind: 'checkmate', winner: 'b' })
  })
  it('троекратное повторение', () => {
    const loop = ['Nf3', 'Nf6', 'Ng1', 'Ng8']
    expect(outcome(play(initialState(), ...loop))).toBeNull()
    expect(outcome(play(initialState(), ...loop, ...loop))?.kind).toBe('repetition')
  })
})

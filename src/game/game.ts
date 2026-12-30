import { Chess, DEFAULT_POSITION, type Color, type Move } from 'chess.js'
import {
  contains,
  editNext,
  lineThrough,
  mainLine,
  nodeId,
  parentOf,
  pathTo,
  promote,
  START,
  type MoveNode,
} from './tree'

export interface Game {
  startFen: string
  /** Варианты первого хода; первый из них начинает основную линию. */
  tree: MoveNode[]
  /** Теги PGN, кроме FEN, SetUp и Result: их выводим из самой партии. */
  headers: Record<string, string>
  /** Результат, если он известен не из позиции (импорт PGN, сдача). */
  result: string
}

/** Одна линия партии: основная или с заходом в ответвления. */
export interface Line {
  startFen: string
  moves: Move[]
}

export interface GameState {
  game: Game
  /** Линия, по которой сейчас идёт просмотр. */
  line: MoveNode[]
  /** Сколько ходов линии сделано к показанной позиции: 0 — начало, line.length — конец. */
  cursor: number
  /** Партия до последнего изменения, которое стёрло ходы, и место в ней. Её можно вернуть. */
  previous: Snapshot | null
}

interface Snapshot {
  game: Game
  at: string
}

export type GameAction =
  /** `branch` — сохранить прежнее продолжение, а новый ход сделать ответвлением. */
  | { type: 'move'; move: Move; branch: boolean }
  /** `branch` — убрать только этот ход с продолжением, а его соседей оставить. */
  | { type: 'takeback'; branch: boolean }
  | { type: 'goto'; cursor: number }
  | { type: 'select'; id: string }
  | { type: 'promote'; id: string }
  | { type: 'remove'; id: string }
  | { type: 'load'; game: Game }
  | { type: 'restore' }

export interface Outcome {
  kind: 'checkmate' | 'stalemate' | 'insufficient' | 'repetition' | 'fifty'
  winner: Color | null
}

const UNKNOWN_RESULT = '*'

export const opposite = (color: Color): Color => (color === 'w' ? 'b' : 'w')

export function newGame(startFen: string = DEFAULT_POSITION, today = new Date()): Game {
  const date = [today.getFullYear(), today.getMonth() + 1, today.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('.')
  return {
    startFen,
    tree: [],
    headers: { Event: 'Solo game', Date: date },
    result: UNKNOWN_RESULT,
  }
}

export function initialState(): GameState {
  return { game: newGame(), line: [], cursor: 0, previous: null }
}

export function mainLineOf({ startFen, tree }: Game): Line {
  return { startFen, moves: mainLine(tree).map(({ move }) => move) }
}

/** Ход, который привёл к показанной позиции. */
export const currentId = ({ line, cursor }: GameState): string => line[cursor - 1]?.id ?? START

export function fenAt(line: Line, cursor: number): string {
  return line.moves[cursor - 1]?.after ?? line.startFen
}

/** Позиция вместе с историей: без неё не увидеть троекратного повторения. */
export function replay(line: Line, cursor: number): Chess {
  const chess = new Chess(line.startFen)
  for (const { from, to, promotion } of line.moves.slice(0, cursor)) chess.move({ from, to, promotion })
  return chess
}

export function outcomeOf(chess: Chess): Outcome | null {
  if (chess.isCheckmate()) return { kind: 'checkmate', winner: opposite(chess.turn()) }
  if (chess.isStalemate()) return { kind: 'stalemate', winner: null }
  if (chess.isInsufficientMaterial()) return { kind: 'insufficient', winner: null }
  if (chess.isThreefoldRepetition()) return { kind: 'repetition', winner: null }
  if (chess.isDrawByFiftyMoves()) return { kind: 'fifty', winner: null }
  return null
}

export function resultTag(winner: Color | null): string {
  if (winner === 'w') return '1-0'
  return winner === 'b' ? '0-1' : '1/2-1/2'
}

/** В `larger` есть все ходы из `game`. */
const covers = (larger: Game, game: Game) =>
  larger.startFen === game.startFen && contains(larger.tree, game.tree)

/**
 * Что запомнить перед изменением, которое стирает ходы. Серия отмен подряд
 * хранит исходную длинную линию, а не её укороченные остатки.
 */
function remember(state: GameState): Snapshot {
  const { game, previous } = state
  return previous && covers(previous.game, game) ? previous : { game, at: currentId(state) }
}

export function canRestore({ game, previous }: GameState): boolean {
  if (!previous || covers(game, previous.game)) return false
  return previous.game.tree.length > 0 || previous.game.startFen !== DEFAULT_POSITION
}

/** Результат относится к основной линии: изменилась она — результат уже неизвестен. */
function withTree(game: Game, tree: MoveNode[]): Game {
  const same = mainLine(tree).at(-1)?.id === mainLine(game.tree).at(-1)?.id
  return { ...game, tree, result: same ? game.result : UNKNOWN_RESULT }
}

/** Встаёт на ход `id`, а если его больше нет — на последний сохранившийся ход пути к нему. */
function standAt(game: Game, id: string): Pick<GameState, 'game' | 'line' | 'cursor'> {
  return { game, line: lineThrough(game.tree, id), cursor: pathTo(game.tree, id).length }
}

export function gameReducer(state: GameState, action: GameAction): GameState {
  const { game, line, cursor } = state
  const here = currentId(state)
  switch (action.type) {
    case 'move': {
      const { move, branch } = action
      if (move.before !== (line[cursor - 1]?.move.after ?? game.startFen)) return state
      const id = nodeId(here, move)
      // Повторили ход партии: просто идём дальше, продолжение не теряем.
      if (line[cursor]?.id === id) return { ...state, cursor: cursor + 1 }
      const known = cursor === 0 ? game.tree : line[cursor - 1]!.next
      if (known.some((node) => node.id === id)) return { ...state, ...standAt(game, id) }
      const node: MoveNode = { id, move, next: [] }
      const tree = editNext(game.tree, here, (next) => (branch ? [...next, node] : [node]))
      return {
        ...standAt(withTree(game, tree), id),
        previous: branch || known.length === 0 ? state.previous : remember(state),
      }
    }
    case 'takeback': {
      if (cursor === 0) return state
      const tree = editNext(game.tree, parentOf(here), (next) =>
        action.branch ? next.filter((node) => node.id !== here) : [],
      )
      return { ...standAt(withTree(game, tree), parentOf(here)), previous: remember(state) }
    }
    case 'goto':
      return { ...state, cursor: Math.max(0, Math.min(line.length, action.cursor)) }
    case 'select':
      return { ...state, ...standAt(game, action.id) }
    case 'promote':
      return { ...state, ...standAt(withTree(game, promote(game.tree, action.id)), here) }
    case 'remove': {
      const tree = editNext(game.tree, parentOf(action.id), (next) => next.filter((node) => node.id !== action.id))
      return { ...standAt(withTree(game, tree), here), previous: remember(state) }
    }
    case 'load':
      return { ...standAt(action.game, mainLine(action.game.tree).at(-1)?.id ?? START), previous: remember(state) }
    case 'restore': {
      if (!state.previous) return state
      const restored = standAt(state.previous.game, state.previous.at)
      return { ...restored, cursor: restored.line.length, previous: { game, at: here } }
    }
  }
}

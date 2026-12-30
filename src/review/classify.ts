import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import { whiteShare, type Score } from '../engine/uci'
import { uciOf, type MoveNode } from '../game/tree'
import type { Book } from './book'

/** Те же одиннадцать оценок, что в разборе партий chess.com. */
export type MoveClass =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'forced'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder'

export interface PositionEval {
  /** Глубина расчёта; Infinity, если партия закончена и считать нечего. */
  depth: number
  /** Сколько в позиции легальных ходов. */
  legal: number
  /** Лучший ход в UCI; null, если партия закончена. */
  best: string | null
  /** Продолжение, которое движок считает лучшим; начинается с `best`. */
  line: string[]
  score: Score
  /** Оценка второго варианта; null, если его нет. */
  second: Score | null
}

export interface MoveReview {
  kind: MoveClass
  /** Лучший ход в позиции до сделанного, в UCI. */
  best: string | null
}

// Границы потери «ожидаемых очков» из справки chess.com. Сами очки — вероятность
// выигрыша от 0 до 1; chess.com берёт её с учётом рейтинга, мы — по кривой Lichess.
const EXCELLENT = 0.02
const GOOD = 0.05
const INACCURACY = 0.1
const MISTAKE = 0.2

// Для остальных оценок chess.com точных чисел не публикует, эти пороги подобраны нами.
const ALREADY_WINNING = 0.95
const ONLY_MOVE_GAP = 0.1
/** Одно очко сверх полученного: конь за две пешки уже жертва, а равный размен ещё нет. */
const MIN_SACRIFICE = 1

export const VALUES: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }

/** Ожидаемые очки стороны: 1 — выигрыш, 0.5 — равенство, 0 — проигрыш. */
function expected(score: Score, color: Color): number {
  const white = whiteShare(score) / 100
  return color === 'w' ? white : 1 - white
}

function isBestMove(move: Move, before: PositionEval, after: PositionEval): boolean {
  // Матов в один ход бывает несколько, любой из них лучший.
  return uciOf(move) === before.best || (after.legal === 0 && after.score.type === 'mate')
}

function pointsLost(move: Move, before: PositionEval, after: PositionEval): number {
  if (isBestMove(move, before, after)) return 0
  return Math.max(0, expected(before.score, move.color) - expected(after.score, move.color))
}

/** Оценки, которые бросаются в глаза. Их стоит перепроверить глубже, прежде чем показывать. */
const STRONG_CLAIMS: ReadonlySet<MoveClass> = new Set(['brilliant', 'great', 'inaccuracy', 'mistake', 'miss', 'blunder'])

/** Позиции, которые надо досчитать до `depth`, чтобы доверять оценке хода. */
export function positionsToVerify(
  { move, reply }: Pick<ReviewStep, 'move' | 'reply'>,
  kind: MoveClass,
  evals: ReadonlyMap<string, PositionEval>,
  depth: number,
): string[] {
  if (!STRONG_CLAIMS.has(kind)) return []
  const fens = [move.before, move.after]
  // «Упущенный шанс» зависит ещё и от того, ошибся ли перед этим соперник.
  if (kind === 'miss' && reply) fens.push(reply.before)
  return fens.filter((fen) => (evals.get(fen)?.depth ?? 0) < depth)
}

export interface ReviewStep {
  id: string
  move: Move
  /** Предыдущий ход соперника в этой же линии. */
  reply: Move | undefined
  /** Номер полухода, с единицы. */
  ply: number
  review: MoveReview | null
}

/**
 * Оценивает все ходы партии вместе с ответвлениями. `evals` — оценки позиций по FEN; ход
 * получает null, пока не посчитаны позиции до и после него.
 */
export function reviewTree(tree: MoveNode[], evals: ReadonlyMap<string, PositionEval>, isBook: Book): ReviewStep[] {
  const steps: ReviewStep[] = []
  const visit = (nodes: MoveNode[], ply: number, reply?: Move, earlier?: Move, bookSoFar = true) => {
    for (const { id, move, next } of nodes) {
      const inBook = bookSoFar && isBook(move.after)
      const before = evals.get(move.before)
      const after = evals.get(move.after)
      const review =
        before && after
          ? { kind: classify(move, before, after, { reply, earlier, inBook, evals }), best: before.best }
          : null
      steps.push({ id, move, reply, ply, review })
      visit(next, ply + 1, move, reply, inBook)
    }
  }
  visit(tree, 1)
  return steps
}

interface Context {
  /** Предыдущий ход соперника. */
  reply: Move | undefined
  /** Предыдущий ход самого игрока. */
  earlier: Move | undefined
  inBook: boolean
  evals: ReadonlyMap<string, PositionEval>
}

function classify(move: Move, before: PositionEval, after: PositionEval, context: Context): MoveClass {
  const { reply, earlier, inBook, evals } = context
  const lost = pointsLost(move, before, after)
  // В базе есть и дебютные ловушки вроде «мата дурака»: ошибку книгой не оправдываем.
  if (inBook && lost <= INACCURACY) return 'book'
  if (before.legal === 1) return 'forced'

  const best = isBestMove(move, before, after)
  // Что было бы у игрока без этого хода.
  const otherwise = expected(best && before.second ? before.second : before.score, move.color)

  if (lost <= EXCELLENT) {
    const holds = expected(after.score, move.color) >= 0.5
    if (holds && otherwise < ALREADY_WINNING && isSacrifice(move, earlier)) return 'brilliant'
  }
  if (best) {
    const now = expected(before.score, move.color)
    const critical = now - otherwise >= ONLY_MOVE_GAP && now >= 0.4 && otherwise < 0.9
    // Мат в один ход тоже единственный, но искать его не нужно.
    const obvious = after.legal === 0 || isObviousCapture(move, reply)
    return critical && !obvious ? 'great' : 'best'
  }
  if (lost <= EXCELLENT) return 'excellent'
  if (lost <= GOOD) return 'good'
  if (lost <= INACCURACY) return 'inaccuracy'
  if (isMiss(move, after, reply, evals)) return 'miss'
  return lost <= MISTAKE ? 'mistake' : 'blunder'
}

/** Соперник только что ошибся, а игрок этим не воспользовался и остался при своём. */
function isMiss(
  move: Move,
  after: PositionEval,
  reply: Move | undefined,
  evals: ReadonlyMap<string, PositionEval>,
): boolean {
  const earlier = reply && evals.get(reply.before)
  const before = evals.get(move.before)
  if (!reply || !earlier || !before) return false
  if (pointsLost(reply, earlier, before) <= INACCURACY) return false
  return expected(after.score, move.color) >= expected(earlier.score, move.color) - GOOD
}

/** Взял в ответ на той же клетке или просто снял незащищённую фигуру: такое видно сразу. */
function isObviousCapture(move: Move, reply: Move | undefined): boolean {
  if (!move.captured) return false
  if (reply?.captured && reply.to === move.to) return true
  return VALUES[move.captured] - exchange(new Chess(move.after), move.to) >= VALUES.n
}

const sacrifices = new WeakMap<Move, PieceSymbol | null>()

/** Игрок отдаёт фигуру: соперник может забрать её с прибылью простым разменом. */
export const isSacrifice = (move: Move, earlier?: Move) => sacrificedPiece(move, earlier) !== null

/** Какую фигуру отдаёт игрок; если несколько, то самую ценную. */
export function sacrificedPiece(move: Move, earlier?: Move): PieceSymbol | null {
  let known = sacrifices.get(move)
  if (known === undefined) {
    known = findSacrifice(move, earlier)
    sacrifices.set(move, known)
  }
  return known
}

function findSacrifice(move: Move, earlier: Move | undefined): PieceSymbol | null {
  const chess = new Chess(move.after)
  const valueTaken = (by: Move | undefined) => (by?.captured ? VALUES[by.captured] : 0)
  const taken = (square: Square) =>
    // Фигура могла встать под удар ещё прошлым ходом, взяв что-то взамен: это размен.
    valueTaken(move) + (earlier?.to === square ? valueTaken(earlier) : 0)
  const offered = new Set(
    chess
      .moves({ verbose: true })
      .filter((reply) => reply.captured && reply.captured !== 'p')
      .map((reply) => reply.to),
  )
  // Только что превращённая фигура стоила игроку одну пешку.
  if (move.promotion) offered.delete(move.to)
  const given = [...offered]
    .filter((square) => exchange(chess, square) - taken(square) >= MIN_SACRIFICE)
    .map((square) => chess.get(square)!.type)
  return given.sort((a, b) => VALUES[b] - VALUES[a])[0] ?? null
}

/**
 * Сколько очков выиграет тот, чей ход, если начнёт размен на клетке. Берёт каждый раз
 * самой дешёвой фигурой. Ходы легальные, поэтому связки и шахи учтены.
 */
export function exchange(chess: Chess, square: Square): number {
  const [cheapest] = chess
    .moves({ verbose: true })
    .filter((move) => move.to === square && move.captured)
    .sort((a, b) => VALUES[a.piece] - VALUES[b.piece])
  if (!cheapest?.captured) return 0
  return Math.max(0, VALUES[cheapest.captured] - exchange(new Chess(cheapest.after), square))
}

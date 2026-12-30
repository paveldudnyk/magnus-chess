import { Chess, SQUARES, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import { whiteShare, type Score } from '../engine/uci'
import { opposite } from '../game/game'
import { uciOf } from '../game/tree'
import { exchange, sacrificedPiece, VALUES, type MoveReview, type PositionEval } from './classify'

/** Что сторона получила и что отдала взамен. «material» — когда фигур слишком много, чтобы перечислять. */
export type Haul = { type: 'pieces'; got: PieceSymbol[]; gave: PieceSymbol[] } | { type: 'exchange' } | { type: 'material' }

type Level = 'winning' | 'better' | 'equal' | 'worse' | 'losing'

/** Чем хорош ход. */
export type Reason =
  | { type: 'mate' }
  | { type: 'mateIn'; side: Color; moves: number }
  | { type: 'promotes'; piece: PieceSymbol }
  | { type: 'recaptures'; side: Color; piece: PieceSymbol }
  | { type: 'trades'; side: Color; gave: PieceSymbol; got: PieceSymbol }
  | { type: 'wins'; side: Color; haul: Haul }
  | { type: 'takes'; side: Color; piece: PieceSymbol }
  | { type: 'fork'; piece: PieceSymbol; targets: PieceSymbol[] }
  | { type: 'pins'; piece: PieceSymbol; pinned: PieceSymbol; behind: PieceSymbol }
  | { type: 'attacks'; piece: PieceSymbol; target: PieceSymbol }
  | { type: 'kingEvades' }
  | { type: 'takesChecker' }
  | { type: 'blocksCheck'; piece: PieceSymbol }
  | { type: 'retreats'; piece: PieceSymbol }
  | { type: 'parries'; side: Color; piece: PieceSymbol }
  | { type: 'castles' }
  | { type: 'develops'; piece: PieceSymbol }
  | { type: 'fianchetto' }
  | { type: 'centre'; occupied: boolean }
  | { type: 'freesBishop' }
  | { type: 'seventhRank' }
  | { type: 'openFile'; half: boolean }
  | { type: 'passedPawn' }
  | { type: 'kingToCentre' }
  | { type: 'gainsScope'; piece: PieceSymbol }
  | { type: 'readyToCastle' }
  | { type: 'supportsCentre' }
  | { type: 'pawnStorm' }
  | { type: 'gainsSpace' }
  | { type: 'guards'; square: Square }
  | { type: 'centralises'; piece: PieceSymbol }
  | { type: 'check'; side: Color }

export type Remark =
  | Reason
  | { type: 'opening'; name: string }
  | { type: 'forced' }
  | { type: 'sacrifices'; side: Color; piece: PieceSymbol }
  | { type: 'onlyMove'; keeps: 'edge' | 'balance' | null }
  | { type: 'missedChance'; side: Color }
  | { type: 'stalemate' }
  | { type: 'allowsMate'; side: Color; reply: string; moves: number }
  | { type: 'loses'; side: Color; reply: string; haul: Haul }
  | { type: 'shift'; side: Color; from: Level; to: Level }
  | { type: 'stands'; side: Color; level: 'winning' | 'better' | 'equal' }
  | { type: 'better'; san: string; slightly: boolean; because: Reason | null }

type Evals = ReadonlyMap<string, PositionEval>

/** Насколько вперёд по варианту движка ещё честно связывать потерю с этим ходом. */
const HORIZON = 8
const HOME: Record<Color, Partial<Record<Square, PieceSymbol>>> = {
  w: { b1: 'n', g1: 'n', c1: 'b', f1: 'b' },
  b: { b8: 'n', g8: 'n', c8: 'b', f8: 'b' },
}

/**
 * Объясняет ход фактами, которые можно проверить на доске или по варианту движка.
 * Слова подбирает словарь языка. Пустой список — позиции ещё не посчитаны.
 */
export function explainMove(
  moves: Move[],
  index: number,
  { kind, best }: MoveReview,
  evals: Evals,
  opening?: string,
): Remark[] {
  const move = moves[index]!
  const before = evals.get(move.before)
  const after = evals.get(move.after)
  if (!before || !after) return []

  const side = move.color
  const reply = moves[index - 1]
  const reasons = describe(move, after.line, after.score, reply)
  const verdict = stands(side, after.score)
  // Когда мат уже не отвести, об этом важнее сказать, чем о взятых по дороге фигурах.
  const doomed = mates(after.score, opposite(side))
  const top = (limit: number): Remark[] => {
    if (doomed) return [...reasons.slice(0, 1), verdict]
    return reasons.length > 0 ? reasons.slice(0, limit) : [verdict]
  }

  switch (kind) {
    case 'book':
      return opening ? [{ type: 'opening', name: opening }, ...reasons.slice(0, 1)] : top(1)
    case 'forced':
      return [{ type: 'forced' }, ...(doomed ? [verdict] : reasons.slice(0, 1))]
    case 'brilliant': {
      const piece = sacrificedPiece(move, moves[index - 2])
      const point = reasons.find(({ type }) => type === 'mate' || type === 'mateIn') ?? verdict
      return [...(piece ? [{ type: 'sacrifices', side, piece } as const] : []), point]
    }
    case 'great':
      return [...reasons.slice(0, 1), onlyMove(side, before)]
    case 'best':
      return top(2)
    case 'excellent':
    case 'good':
      return [...top(1), ...better(move, before, best, reply, reasons[0])]
    case 'miss':
      return [{ type: 'missedChance', side }, ...better(move, before, best, reply)]
    default:
      return [harm(move, before, after), ...better(move, before, best, reply)]
  }
}

/** Что стоило сыграть. Если передан довод `played`, сделанный ход был лишь чуть слабее. */
function better(
  move: Move,
  before: PositionEval,
  best: string | null,
  reply: Move | undefined,
  ...played: (Reason | undefined)[]
): Remark[] {
  if (!best) return []
  const alternative = play(new Chess(move.before), best)
  if (!alternative) return []
  const [because = null] = describe(alternative, before.line.slice(1), before.score, reply)
  // Тот же довод, что и у сделанного хода, разницу не объясняет.
  const same = JSON.stringify(because) === JSON.stringify(played[0])
  return [{ type: 'better', san: alternative.san, slightly: played.length > 0, because: same ? null : because }]
}

/** Чем плох ход: мат, потеря материала или сдвиг оценки. */
function harm(move: Move, before: PositionEval, after: PositionEval): Remark {
  const side = move.color
  if (after.legal === 0) return { type: 'stalemate' }

  const reply = play(new Chess(move.after), after.line[0])
  if (reply && mates(after.score, opposite(side)) && !mates(before.score, opposite(side))) {
    return { type: 'allowsMate', side: opposite(side), reply: reply.san, moves: Math.abs(after.score.value) }
  }
  const actual = follow(move.before, [uciOf(move), ...after.line], side)
  const possible = follow(move.before, before.line, side)
  if (reply && actual.net <= -1 && actual.net < possible.net) {
    return { type: 'loses', side, reply: reply.san, haul: haulOf(actual.lost, actual.won) }
  }
  return { type: 'shift', side, from: levelFor(side, before.score), to: levelFor(side, after.score) }
}

/**
 * Доводы в пользу хода, самые важные первыми. `line` — продолжение после него,
 * `score` — оценка позиции до или после него: для счёта до мата годятся обе.
 */
function describe(
  move: Move,
  line: string[],
  score: Score,
  reply: Move | undefined,
): Reason[] {
  const side = move.color
  const enemy = opposite(side)
  const before = new Chess(move.before)
  const after = new Chess(move.after)
  if (after.isCheckmate()) return [{ type: 'mate' }]

  const reasons: Reason[] = []
  const add = (reason: Reason | false | null | undefined) => {
    if (reason) reasons.push(reason)
  }
  const { piece, from, to } = move
  const threat = safeOn(after, to, side)

  if (mates(score, side)) add({ type: 'mateIn', side, moves: Math.abs(score.value) })
  add(move.promotion && { type: 'promotes', piece: move.promotion })
  addCapture()

  const worthy = (square: Square) => {
    const target = after.get(square)!.type
    return target !== 'p' && (VALUES[target] > VALUES[piece] || after.attackers(square, enemy).length === 0)
  }
  const mover = move.promotion ?? piece
  const seenBefore = new Set(targetsOf(before, from, side))
  const targets = threat ? targetsOf(after, to, side).filter(worthy) : []
  const fork = targets.length >= 2 && targets.some((square) => !seenBefore.has(square))
  if (fork) {
    const types = targets.map((square) => after.get(square)!.type).sort((a, b) => VALUES[b] - VALUES[a])
    add({ type: 'fork', piece: mover, targets: types })
  }

  if (before.inCheck()) {
    const checkers = before.attackers(kingOf(before, side), enemy)
    if (piece === 'k') add({ type: 'kingEvades' })
    else if (checkers.includes(to)) add({ type: 'takesChecker' })
    else add({ type: 'blocksCheck', piece })
  }

  const pin = threat ? pinFrom(after, to, side) : null
  const oldPin = pinFrom(before, from, side)
  if (pin && pin.square !== oldPin?.square) add({ type: 'pins', piece: mover, pinned: pin.pinned, behind: pin.behind })
  if (!fork) {
    const target = targets.find((square) => !seenBefore.has(square) && after.get(square)!.type !== 'k')
    // Связку уже назвали: «нападает на того же коня» ничего не добавит.
    if (target && target !== pin?.square) add({ type: 'attacks', piece: mover, target: after.get(target)!.type })
  }

  if (!before.inCheck()) addDefence()
  add(isCastling(move) && { type: 'castles' })
  addDevelopment()
  addPlacement()
  add(after.inCheck() && !fork && { type: 'check', side })
  if (reasons.length < 2) addQuietIdeas()
  return reasons

  function addCapture() {
    const answered = reply?.captured ? VALUES[reply.captured] : 0
    const recaptures = move.captured && reply?.captured && reply.to === to
    if (recaptures) return add({ type: 'recaptures', side, piece: move.captured! })

    const taken = move.captured
    const answer = play(new Chess(move.after), line[0])
    if (taken && taken !== 'p' && answer?.captured && answer.to === to && VALUES[taken] === VALUES[answer.captured]) {
      return add({ type: 'trades', side, gave: answer.captured, got: taken })
    }
    // Если соперник только что взял что-то, выигрыш считаем вместе с его взятием.
    const result = follow(move.before, [uciOf(move), ...line], side)
    if (result.net - answered >= 1 && !mates(score, enemy)) return add({ type: 'wins', side, haul: haulOf(result.won, result.lost) })
    if (taken) add({ type: 'takes', side, piece: taken })
  }

  function addDefence() {
    const threatened = passTurn(move.before)
    if (!threatened) return
    const hangs = (chess: Chess, square: Square) => exchange(chess, square) >= 1
    if (piece !== 'p' && piece !== 'k' && !move.captured && hangs(threatened, from) && !hangs(after, to)) {
      return add({ type: 'retreats', piece })
    }
    const saved = SQUARES.filter((square) => {
      const own = before.get(square)
      return square !== from && own?.color === side && own.type !== 'p' && own.type !== 'k'
    })
      .filter((square) => hangs(threatened, square) && !hangs(after, square))
      .map((square) => before.get(square)!.type)
      .sort((a, b) => VALUES[b] - VALUES[a])[0]
    add(saved && { type: 'parries', side, piece: saved })
  }

  function addDevelopment() {
    if (before.moveNumber() > 15) return
    if (HOME[side][from] === piece) {
      add(piece === 'b' && /^[bg][27]$/.test(to) ? { type: 'fianchetto' } : { type: 'develops', piece })
    }
    if (piece !== 'p' || move.captured) return
    if (/^[de][45]$/.test(to)) add({ type: 'centre', occupied: true })
    else if (/^[cf][45]$/.test(to)) add({ type: 'centre', occupied: false })
    // Слон был заперт обеими своими пешками, и одна из них ушла.
    const rank = side === 'w' ? 1 : 8
    const pawns = side === 'w' ? 2 : 7
    for (const [bishop, files] of [['c', 'bd'], ['f', 'eg']] as const) {
      const at = before.get(`${bishop}${rank}` as Square)
      const shut = [...files].every((file) => before.get(`${file}${pawns}` as Square)?.color === side)
      if (at?.type === 'b' && at.color === side && shut && files.includes(from[0]!) && from[1] === String(pawns)) {
        add({ type: 'freesBishop' })
      }
    }
  }

  /** Доводы послабее: нужны, когда ход ничего не берёт и никому не грозит. */
  function addQuietIdeas() {
    const mine = (fen: string) => passTurn(fen)?.moves({ verbose: true }).some(isCastling)
    if (!before.inCheck() && !before.moves({ verbose: true }).some(isCastling) && mine(move.after)) {
      add({ type: 'readyToCastle' })
    }
    if (piece === 'p') addPawnIdea()
    else if (piece !== 'k' && piece !== 'r' && /^[de][45]$/.test(to)) add({ type: 'centralises', piece })
    else if (reasons.length === 0 && piece !== 'k' && scope(after, to, side) >= scope(before, from, side) + 3) {
      add({ type: 'gainsScope', piece })
    }
  }

  function addPawnIdea() {
    if (move.captured || move.promotion || reasons.length > 0) return
    const height = side === 'w' ? Number(to[1]) : 9 - Number(to[1])
    const king = kingOf(after, enemy)
    const kingAtHome = king[1] === (enemy === 'w' ? '1' : '8') && !/[de]/.test(king[0]!)
    const nearKing = Math.abs(king.charCodeAt(0) - to.charCodeAt(0)) <= 1
    const props = ['d4', 'e4', 'd5', 'e5'].some((name) => {
      const square = name as Square
      return after.get(square)?.color === side && after.attackers(square, side).includes(to)
    })
    if (props) add({ type: 'supportsCentre' })
    else if (kingAtHome && nearKing && height >= 4) add({ type: 'pawnStorm' })
    else if (height >= 4) add({ type: 'gainsSpace' })
    else if (/[ah]/.test(to[0]!)) {
      const file = to[0] === 'a' ? 'b' : 'g'
      add({ type: 'guards', square: `${file}${Number(to[1]) + (side === 'w' ? 1 : -1)}` as Square })
    }
  }

  function addPlacement() {
    const height = side === 'w' ? Number(to[1]) : 9 - Number(to[1])
    if (piece === 'r' && !isCastling(move)) {
      if (height === 7) add({ type: 'seventhRank' })
      const pawns = SQUARES.filter((square) => square[0] === to[0] && after.get(square)?.type === 'p')
      const own = pawns.some((square) => after.get(square)!.color === side)
      if (from[0] !== to[0] && !own) add({ type: 'openFile', half: pawns.length > 0 })
    }
    if (piece === 'p' && !move.promotion && height >= 5 && isPassed(after, to, side)) add({ type: 'passedPawn' })
    if (piece === 'k' && isEndgame(after) && centreDistance(to) < centreDistance(from)) add({ type: 'kingToCentre' })
  }
}

/** Мат ставит именно эта сторона. */
const mates = (score: Score, side: Color) => score.type === 'mate' && score.value > 0 === (side === 'w')

function levelFor(side: Color, score: Score): Level {
  const white = whiteShare(score)
  const share = side === 'w' ? white : 100 - white
  if (share >= 75) return 'winning'
  if (share >= 57) return 'better'
  if (share > 43) return 'equal'
  return share > 25 ? 'worse' : 'losing'
}

function stands(side: Color, score: Score): Remark {
  if (score.type === 'mate') return { type: 'mateIn', side: score.value > 0 ? 'w' : 'b', moves: Math.abs(score.value) }
  const level = levelFor(side, score)
  if (level === 'worse') return { type: 'stands', side: opposite(side), level: 'better' }
  if (level === 'losing') return { type: 'stands', side: opposite(side), level: 'winning' }
  return { type: 'stands', side, level }
}

function onlyMove(side: Color, before: PositionEval): Remark {
  const now = levelFor(side, before.score)
  const otherwise = before.second ? levelFor(side, before.second) : now
  const ahead = (level: Level) => level === 'winning' || level === 'better'
  if (ahead(now) && !ahead(otherwise)) return { type: 'onlyMove', keeps: 'edge' }
  if (now === 'equal' && (otherwise === 'worse' || otherwise === 'losing')) return { type: 'onlyMove', keeps: 'balance' }
  return { type: 'onlyMove', keeps: null }
}

function play(chess: Chess, uci: string | undefined): Move | null {
  if (!uci) return null
  try {
    return chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
  } catch {
    return null
  }
}

interface Balance {
  /** Прибыль стороны в очках, если считать вариант до конца. */
  net: number
  won: PieceSymbol[]
  lost: PieceSymbol[]
}

/**
 * Проходит вариант и считает, кто что взял. Смотрит только на спокойные позиции: посреди
 * размена счёт обманчив. Прибыль засчитывается, если дальше по варианту она не исчезает.
 */
export function follow(fen: string, line: string[], side: Color): Balance {
  const chess = new Chess(fen)
  const won: PieceSymbol[] = []
  const lost: PieceSymbol[] = []
  const quiet: (Balance & { ply: number })[] = []
  let promoted = 0

  for (const [i, uci] of line.entries()) {
    const move = play(chess, uci)
    if (!move) break
    if (move.captured) (move.color === side ? won : lost).push(move.captured)
    if (move.promotion) promoted += (VALUES[move.promotion] - VALUES.p) * (move.color === side ? 1 : -1)

    const next = line[i + 1]
    const nextTakes = next && chess.get(next.slice(2, 4) as Square)
    const unfinished = next ? nextTakes || next.length === 5 : move.captured && exchange(chess, move.to) > 0
    if (unfinished || chess.inCheck()) continue
    quiet.push({ ply: i, net: worth(won) - worth(lost) + promoted, won: [...won], lost: [...lost] })
  }

  const none: Balance = { net: 0, won: [], lost: [] }
  const last = quiet.at(-1)
  if (!last || Math.abs(last.net) < 1) return none
  const settled = quiet.findLastIndex(({ net }) => net * Math.sign(last.net) < 1) + 1
  const point = quiet[settled]!
  return point.ply <= HORIZON ? point : none
}

const worth = (pieces: PieceSymbol[]) => pieces.reduce((sum, piece) => sum + VALUES[piece], 0)

/** Одинаковые фигуры сокращаются, конь и слон считаются равными. */
export function haulOf(gained: PieceSymbol[], given: PieceSymbol[]): Haul {
  const kind = (piece: PieceSymbol) => (piece === 'b' ? 'n' : piece)
  const rest = [...given]
  const net = gained.filter((piece) => {
    const twin = rest.findIndex((other) => kind(other) === kind(piece))
    if (twin >= 0) rest.splice(twin, 1)
    return twin < 0
  })
  if (net.join() === 'r' && rest.length === 1 && kind(rest[0]!) === 'n') return { type: 'exchange' }
  const kinds = (pieces: PieceSymbol[]) => new Set(pieces).size
  if (net.length === 0 || kinds(net) > 2 || kinds(rest) > 1) return { type: 'material' }
  const byValue = (a: PieceSymbol, b: PieceSymbol) => VALUES[b] - VALUES[a]
  return { type: 'pieces', got: net.sort(byValue), gave: rest }
}

const isCastling = (move: Move) => move.isKingsideCastle() || move.isQueensideCastle()
const kingOf = (chess: Chess, color: Color) => chess.findPiece({ type: 'k', color })[0]!

/** Чужие фигуры под боем у фигуры на этой клетке. */
function targetsOf(chess: Chess, from: Square, side: Color): Square[] {
  return SQUARES.filter((square) => {
    const target = chess.get(square)
    return target && target.color !== side && chess.attackers(square, side).includes(from)
  })
}

/** Сколько клеток держит под боем фигура. */
const scope = (chess: Chess, from: Square, side: Color) =>
  SQUARES.filter((square) => chess.attackers(square, side).includes(from)).length

/** Фигуру нельзя просто снять: её не бьют или бьют только более ценные, а она защищена. */
function safeOn(chess: Chess, square: Square, side: Color): boolean {
  const own = VALUES[chess.get(square)!.type]
  const attackers = chess.moves({ verbose: true }).filter((move) => move.to === square)
  return (
    attackers.length === 0 ||
    (chess.attackers(square, side).length > 0 && attackers.every(({ piece }) => VALUES[piece] > own))
  )
}

const DIAGONALS = [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const
const STRAIGHTS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const

/** Связка вдоль линии: за слабой фигурой стоит король или более ценная. */
function pinFrom(chess: Chess, from: Square, side: Color) {
  const slider = chess.get(from)?.type
  const rays = slider === 'b' ? DIAGONALS : slider === 'r' ? STRAIGHTS : slider === 'q' ? [...DIAGONALS, ...STRAIGHTS] : []
  for (const [dx, dy] of rays) {
    const met: { square: Square; type: PieceSymbol }[] = []
    let x = from.charCodeAt(0) + dx
    let y = Number(from[1]) + dy
    for (; x >= 97 && x <= 104 && y >= 1 && y <= 8 && met.length < 2; x += dx, y += dy) {
      const square = `${String.fromCharCode(x)}${y}` as Square
      const found = chess.get(square)
      if (!found) continue
      if (found.color === side) break
      met.push({ square, type: found.type })
    }
    const [front, back] = met
    if (!front || !back || front.type === 'p' || front.type === 'k') continue
    const target = VALUES[back.type]
    if (target > VALUES[front.type] && target > VALUES[slider!]) {
      return { square: front.square, pinned: front.type, behind: back.type }
    }
  }
  return null
}

/** Та же позиция, но ход у соперника: видно, чем он грозил. */
function passTurn(fen: string): Chess | null {
  const fields = fen.split(' ')
  fields[1] = fields[1] === 'w' ? 'b' : 'w'
  fields[3] = '-'
  try {
    return new Chess(fields.join(' '))
  } catch {
    return null
  }
}

function isPassed(chess: Chess, pawn: Square, side: Color): boolean {
  return !SQUARES.some((square) => {
    const other = chess.get(square)
    if (other?.type !== 'p' || other.color === side) return false
    const ahead = side === 'w' ? square[1]! > pawn[1]! : square[1]! < pawn[1]!
    return ahead && Math.abs(square.charCodeAt(0) - pawn.charCodeAt(0)) <= 1
  })
}

/** Ферзей нет, а фигур осталось немного: король уже может выходить. */
function isEndgame(chess: Chess): boolean {
  const pieces = chess.board().flat().filter((piece) => piece && piece.type !== 'k' && piece.type !== 'p')
  return pieces.length <= 4 && pieces.every((piece) => piece!.type !== 'q')
}

const centreDistance = (square: Square) =>
  Math.max(Math.abs(square.charCodeAt(0) - 100.5), Math.abs(Number(square[1]) - 4.5))

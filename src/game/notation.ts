import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import { mainLineOf, newGame, opposite, replay, type Game } from './game'
import { linear, mainLine, nodeId, START, uciOf, type MoveNode } from './tree'

export type ImportProblem =
  | 'badFen'
  | 'kingCapturable'
  | 'tooManyPieces'
  | 'emptyPgn'
  | 'badPgn'
  | 'nullMoves'
  | 'badCastling'

/** Пользователь ввёл то, что нельзя загрузить. Текст ошибки берётся из словаря по коду. */
export class ImportError extends Error {
  constructor(readonly problem: ImportProblem) {
    super(problem)
  }
}

const MAX_PIECES = 16

export function parseFen(input: string): Game {
  const fields = input.trim().split(/\s+/)
  // Счётчики ходов часто опускают; дополняем их значениями по умолчанию.
  const fen = [...fields, ...['0', '1'].slice(Math.max(0, fields.length - 4))].join(' ')

  let chess: Chess
  try {
    chess = new Chess(fen)
  } catch {
    throw new ImportError('badFen')
  }
  assertPlayable(chess)
  return newGame(withRealCastling(chess))
}

/** chess.js оставляет право на рокировку, даже если короля или ладьи нет на месте. */
function withRealCastling(chess: Chess): string {
  const has = (square: Square, type: PieceSymbol, color: Color) => {
    const piece = chess.get(square)
    return piece?.type === type && piece.color === color
  }
  const possible: Record<string, boolean> = {
    K: has('e1', 'k', 'w') && has('h1', 'r', 'w'),
    Q: has('e1', 'k', 'w') && has('a1', 'r', 'w'),
    k: has('e8', 'k', 'b') && has('h8', 'r', 'b'),
    q: has('e8', 'k', 'b') && has('a8', 'r', 'b'),
  }
  const fields = chess.fen().split(' ')
  fields[2] = [...fields[2]!].filter((right) => possible[right]).join('') || '-'
  return fields.join(' ')
}

/** Позиции, которые chess.js пропускает, но в игре их не бывает, а Stockfish на них падает. */
function assertPlayable(chess: Chess): void {
  const waiting = opposite(chess.turn())
  const king = chess.findPiece({ type: 'k', color: waiting })[0]
  if (king && chess.isAttacked(king, chess.turn())) {
    throw new ImportError('kingCapturable')
  }
  const pieces = chess.board().flat()
  for (const color of ['w', 'b'] satisfies Color[]) {
    if (pieces.filter((piece) => piece?.color === color).length > MAX_PIECES) {
      throw new ImportError('tooManyPieces')
    }
  }
}

export function parsePgn(input: string): Game {
  if (!input.trim()) throw new ImportError('emptyPgn')
  const chess = new Chess()
  try {
    chess.loadPgn(input.trim())
  } catch {
    throw new ImportError('badPgn')
  }
  const history = chess.history({ verbose: true })
  if (history.some((move) => move.from === move.to)) {
    throw new ImportError('nullMoves')
  }
  const { FEN: _fen, SetUp: _setUp, Result, ...headers } = chess.getHeaders()
  // Начальная позиция проходит те же проверки, что и обычный FEN.
  const { startFen } = parseFen(history[0]?.before ?? chess.fen())
  const moves = remake(startFen, history)
  const tree = readTree(input, startFen)
  // Основную линию проверил chess.js. Если наш разбор с ней разошёлся, обходимся без вариантов.
  const agrees = tree !== null && mainLine(tree).map(({ move }) => uciOf(move)).join() === moves.map(uciOf).join()
  return { startFen, tree: agrees ? tree : linear(moves), headers, result: Result || '*' }
}

const PGN_HEADERS = /^\s*(?:\[\s*\w+\s+"(?:[^"\\]|\\.)*"\s*\]\s*)*/
/** Комментарий в скобках, комментарий до конца строки, скобка варианта, номер оценки или слово. */
const PGN_TOKENS = /\{[^}]*\}|;[^\n]*|[()]|\$\d+|[^\s(){};$]+/g
const NOT_A_MOVE = /^(?:\{|;|\$|\d+$|[!?]+$|(?:1-0|0-1|1\/2-1\/2|\*|e\.p\.)$)/

/** Ходы вместе с вариантами в скобках: chess.js читает только основную линию. */
function readTree(pgn: string, startFen: string): MoveNode[] | null {
  const root: { id: string; next: MoveNode[] } = { id: START, next: [] }
  // Путь от начала до последнего прочитанного хода — для каждой открытой скобки свой.
  let path = [root] as [typeof root, ...MoveNode[]]
  const outer: { path: typeof path; broken: boolean }[] = []
  let broken = false

  for (const token of pgn.replace(PGN_HEADERS, '').match(PGN_TOKENS) ?? []) {
    if (token === '(') {
      outer.push({ path, broken })
      // Вариант заменяет последний ход, а не продолжает его.
      if (path.length > 1) path = path.slice(0, -1) as typeof path
      else broken = true
    } else if (token === ')') {
      const back = outer.pop()
      if (!back) return null
      ;({ path, broken } = back)
    } else if (!broken && !NOT_A_MOVE.test(token)) {
      const san = token.replace(/^\d+\.+/, '').replace(/[!?]+$/, '').replaceAll('0-0', 'O-O').replace('O-O-0', 'O-O-O')
      if (!san) continue
      const parent = path.at(-1)!
      const fen = path.length > 1 ? (parent as MoveNode).move.after : startFen
      try {
        const move = new Chess(fen).move(san)
        const id = nodeId(parent.id, move)
        let node = parent.next.find((known) => known.id === id)
        if (!node) parent.next.push((node = { id, move, next: [] }))
        path = [...path, node]
      } catch {
        if (outer.length === 0) return null
        // Битый вариант обрываем, остальное читаем дальше.
        broken = true
      }
    }
  }
  return root.next
}

function remake(startFen: string, history: Move[]): Move[] {
  const chess = new Chess(startFen)
  try {
    return history.map(({ from, to, promotion }) => chess.move({ from, to, promotion }))
  } catch {
    throw new ImportError('badCastling')
  }
}

export function toPgn(game: Game, result: string): string {
  const line = mainLineOf(game)
  const chess = replay(line, line.moves.length)
  for (const [key, value] of Object.entries(game.headers)) chess.setHeader(key, value)
  chess.setHeader('Result', result)
  const headers = chess.pgn().split('\n').filter((row) => row.startsWith('['))
  return `${headers.join('\n')}\n\n${wrap([...writeMoves(game.tree, true), result])}`
}

/** Линия и её варианты: «1. e4 e5 (1... c5 2. Nf3) 2. Nf3». */
function writeMoves(tree: MoveNode[], numbered: boolean): string[] {
  const words: string[] = []
  let next = tree
  while (next.length > 0) {
    const [main, ...others] = next as [MoveNode, ...MoveNode[]]
    words.push(numberedSan(main.move, numbered))
    for (const other of others) {
      words.push(`(${numberedSan(other.move, true)}`, ...writeMoves(other.next, false))
      words[words.length - 1] += ')'
    }
    // После скобки номер хода повторяют, иначе непонятно, чей он.
    numbered = others.length > 0
    next = main.next
  }
  return words
}

/** «12. Nf3», «12... Nc6» или просто «Nc6», если номер ясен из предыдущего хода. */
export function numberedSan({ before, color, san }: Move, always: boolean): string {
  const number = before.split(' ')[5]
  if (color === 'w') return `${number}. ${san}`
  return always ? `${number}... ${san}` : san
}

function wrap(words: string[], width = 80): string {
  const rows = ['']
  for (const word of words.join(' ').split(' ')) {
    const row = rows.at(-1)!
    if (row && row.length + word.length + 1 > width) rows.push(word)
    else rows[rows.length - 1] = row ? `${row} ${word}` : word
  }
  return rows.join('\n')
}

/** Вариант движка в виде «12. Nf3 Nc6 13. d4». */
export function pvToSan(fen: string, pv: string[], limit = 14): string {
  const chess = new Chess(fen)
  const parts: string[] = []
  for (const uci of pv.slice(0, limit)) {
    const number = chess.moveNumber()
    const white = chess.turn() === 'w'
    try {
      const { san } = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
      if (white) parts.push(`${number}. ${san}`)
      else parts.push(parts.length === 0 ? `${number}... ${san}` : san)
    } catch {
      break
    }
  }
  return parts.join(' ')
}

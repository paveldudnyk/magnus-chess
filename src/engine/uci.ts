export type Color = 'w' | 'b'

/** Оценка всегда с точки зрения белых: плюс значит перевес белых. */
export type Score = { type: 'cp'; value: number } | { type: 'mate'; value: number }

export interface InfoLine {
  depth: number
  /** Номер варианта, начиная с 1. */
  multipv: number
  score: Score
  /** Неточная оценка (lowerbound/upperbound): окно поиска ещё не сошлось. */
  bound: boolean
  /** Ходы в UCI-записи: e2e4, e7e8q. */
  pv: string[]
}

/** Разбирает строку `info ... score ... pv ...`. Для прочих строк возвращает null. */
export function parseInfo(line: string, sideToMove: Color): InfoLine | null {
  const tokens = line.trim().split(/\s+/)
  if (tokens[0] !== 'info') return null

  let depth: number | null = null
  let multipv = 1
  let score: Score | null = null
  let bound = false
  let pv: string[] = []

  for (let i = 1; i < tokens.length; i++) {
    const token = tokens[i]
    if (token === 'string') return null
    if (token === 'depth') depth = Number(tokens[++i])
    else if (token === 'multipv') multipv = Number(tokens[++i])
    else if (token === 'lowerbound' || token === 'upperbound') bound = true
    else if (token === 'score') {
      const type = tokens[++i]
      const raw = Number(tokens[++i])
      if ((type !== 'cp' && type !== 'mate') || !Number.isFinite(raw)) return null
      // Движок считает от лица того, чей ход. `|| 0` убирает отрицательный ноль.
      score = { type, value: (sideToMove === 'w' ? raw : -raw) || 0 }
    } else if (token === 'pv') {
      pv = tokens.slice(i + 1)
      break
    }
  }

  if (depth === null || !Number.isFinite(depth) || !score || pv.length === 0) return null
  return { depth, multipv, score, bound, pv }
}

/** Возвращает ход из `bestmove e2e4 ponder e7e5`; null, если это другая строка или хода нет. */
export function parseBestMove(line: string): string | null {
  const move = /^bestmove\s+(\S+)/.exec(line)?.[1]
  return !move || move === '(none)' ? null : move
}

/** +1.4, -0.3, 0.0, #3, #-3 */
export function formatScore(score: Score): string {
  if (score.type === 'mate') return `#${score.value}`
  const pawns = (score.value / 100).toFixed(1)
  if (Number(pawns) === 0) return '0.0'
  return score.value > 0 ? `+${pawns}` : pawns
}

/** Доля белых на шкале, 0–100. Та же логистическая кривая, что у Lichess. */
export function whiteShare(score: Score): number {
  if (score.type === 'mate') return score.value > 0 ? 100 : 0
  const cp = Math.max(-1000, Math.min(1000, score.value))
  return 100 / (1 + Math.exp(-0.00368208 * cp))
}

import type { Color, PieceSymbol } from 'chess.js'

type Countable = Exclude<PieceSymbol, 'k'>

const VALUES: Record<Countable, number> = { q: 9, r: 5, b: 3, n: 3, p: 1 }

export interface MaterialSide {
  /** Фигуры, которых у стороны больше, чем у соперника, от ферзя к пешкам. */
  extra: Countable[]
  /** На сколько очков сторона впереди; 0, если перевеса нет. */
  lead: number
}

/**
 * Сравнивает фигуры на доске, а не список взятий: так счёт верен и после
 * превращения пешки, и в позиции, загруженной из FEN.
 */
export function materialBalance(fen: string): Record<Color, MaterialSide> {
  const board = fen.split(' ')[0]!
  const count = (letter: string) => board.split(letter).length - 1
  const extra: Record<Color, Countable[]> = { w: [], b: [] }
  let balance = 0

  for (const type of Object.keys(VALUES) as Countable[]) {
    const difference = count(type.toUpperCase()) - count(type)
    balance += difference * VALUES[type]
    for (let i = 0; i < Math.abs(difference); i++) extra[difference > 0 ? 'w' : 'b'].push(type)
  }

  return {
    w: { extra: extra.w, lead: Math.max(0, balance) },
    b: { extra: extra.b, lead: Math.max(0, -balance) },
  }
}

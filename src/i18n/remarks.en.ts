import type { Color, PieceSymbol } from 'chess.js'
import type { Haul, Remark } from '../review/explain'

const NAMES: Record<PieceSymbol, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }
const SIDE: Record<Color, string> = { w: 'White', b: 'Black' }
const other = (side: Color): Color => (side === 'w' ? 'b' : 'w')

const inMoves = (n: number) => (n === 1 ? 'next move' : `in ${n}`)

function haul(value: Haul): string {
  if (value.type === 'exchange') return 'the exchange'
  if (value.type === 'material') return 'material'
  const some = (pieces: PieceSymbol[]) =>
    join([...new Set(pieces)].map((piece) => {
      const same = pieces.filter((other) => other === piece).length
      return same > 1 ? `${same} ${NAMES[piece]}s` : `a ${NAMES[piece]}`
    }))
  return some(value.got) + (value.gave.length > 0 ? ` for ${some(value.gave)}` : '')
}

const join = (words: string[]) =>
  words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0]!

function list(pieces: PieceSymbol[]): string {
  const unique = [...new Set(pieces)]
  return join(
    unique.map((piece) =>
      pieces.filter((x) => x === piece).length > 1 ? `both ${NAMES[piece]}s` : `the ${NAMES[piece]}`,
    ),
  )
}

export function remarkEn(remark: Remark): string {
  switch (remark.type) {
    case 'opening':
      return remark.name
    case 'forced':
      return 'there is no other legal move'
    case 'sacrifices':
      return `${SIDE[remark.side]} sacrifices a ${NAMES[remark.piece]}`
    case 'onlyMove':
      if (remark.keeps === 'edge') return 'this is the only move that gives an advantage'
      if (remark.keeps === 'balance') return 'this is the only move that keeps the balance'
      return 'every other move is clearly weaker'
    case 'missedChance':
      return `the opponent slipped, but ${SIDE[remark.side]} did not take advantage`
    case 'stalemate':
      return 'this is stalemate: the game ends in a draw at once'
    case 'allowsMate':
      return remark.moves === 1
        ? `now ${SIDE[remark.side]} mates at once: ${remark.reply}`
        : `after ${remark.reply} ${SIDE[remark.side]} mates ${inMoves(remark.moves)}`
    case 'loses':
      return `after ${remark.reply} ${SIDE[remark.side]} loses ${haul(remark.haul)}`
    case 'shift':
      return shift(remark)
    case 'stands':
      if (remark.level === 'equal') return 'the position is roughly equal'
      return `${SIDE[remark.side]} has ${remark.level === 'winning' ? 'a decisive advantage' : 'the better position'}`
    case 'better': {
      const lead = `${remark.slightly ? 'slightly more precise was' : 'a stronger move was'} ${remark.san}`
      return remark.because ? `${lead}: ${remarkEn(remark.because)}` : lead
    }

    case 'mate':
      return 'it is checkmate'
    case 'mateIn':
      return `${SIDE[remark.side]} forces mate ${inMoves(remark.moves)}`
    case 'promotes':
      return `the pawn becomes a ${NAMES[remark.piece]}`
    case 'recaptures':
      return `${SIDE[remark.side]} takes the ${NAMES[remark.piece]} back`
    case 'trades':
      return remark.gave === remark.got
        ? `the ${NAMES[remark.got]}s come off the board`
        : `${SIDE[remark.side]} trades a ${NAMES[remark.gave]} for a ${NAMES[remark.got]}`
    case 'wins':
      return `${SIDE[remark.side]} wins ${haul(remark.haul)}`
    case 'takes':
      return `${SIDE[remark.side]} takes a ${NAMES[remark.piece]}`
    case 'fork':
      return `the ${NAMES[remark.piece]} attacks ${list(remark.targets)} at once`
    case 'pins':
      return `the ${NAMES[remark.piece]} pins the ${NAMES[remark.pinned]} to the ${NAMES[remark.behind]}`
    case 'attacks':
      return `the ${NAMES[remark.piece]} attacks the ${NAMES[remark.target]}`
    case 'kingEvades':
      return 'the king steps out of check'
    case 'takesChecker':
      return 'the checking piece is captured'
    case 'blocksCheck':
      return `the ${NAMES[remark.piece]} blocks the check`
    case 'retreats':
      return `the ${NAMES[remark.piece]} moves out of danger`
    case 'parries':
      return `${SIDE[remark.side]} parries the threat to the ${NAMES[remark.piece]}`
    case 'castles':
      return 'the king gets to safety and the rook joins the game'
    case 'develops':
      return `the ${NAMES[remark.piece]} joins the game`
    case 'fianchetto':
      return 'the bishop takes the long diagonal'
    case 'centre':
      return remark.occupied ? 'the pawn takes the centre' : 'the pawn fights for the centre'
    case 'freesBishop':
      return 'the bishop gets a way out'
    case 'seventhRank':
      return 'the rook invades the second-to-last rank'
    case 'openFile':
      return `the rook takes ${remark.half ? 'a half-open' : 'an open'} file`
    case 'passedPawn':
      return 'the passed pawn moves on'
    case 'kingToCentre':
      return 'the king heads for the centre: in the endgame it is a strong piece'
    case 'gainsScope':
      return `the ${NAMES[remark.piece]} becomes more active and covers more squares`
    case 'readyToCastle':
      return 'castling is now possible'
    case 'supportsCentre':
      return 'the pawn supports the centre'
    case 'pawnStorm':
      return 'the pawn joins the attack on the king'
    case 'gainsSpace':
      return 'the pawn gains space'
    case 'guards':
      return `the pawn takes control of ${remark.square}`
    case 'centralises':
      return `the ${NAMES[remark.piece]} takes a central square`
    case 'check':
      return `${SIDE[remark.side]} gives check`
  }
}

function shift({ side, from, to }: Extract<Remark, { type: 'shift' }>): string {
  const ahead = from === 'winning' || from === 'better'
  const rival = SIDE[other(side)]
  if (to === 'winning') return `${SIDE[side]} gives up part of the advantage but is still winning`
  if (to === 'better') return `${SIDE[side]}’s advantage shrinks`
  if (to === 'equal') {
    return ahead
      ? `${SIDE[side]}’s advantage is gone, the position is roughly equal`
      : `the position gets harder for ${SIDE[side]}`
  }
  if (from === 'losing' || from === to) return `${SIDE[side]}’s position gets even worse`
  if (from === 'worse') return `${rival} now has a decisive advantage`
  if (ahead) return `the advantage passes to ${rival}`
  return `${rival} gets ${to === 'losing' ? 'a decisive advantage' : 'the better position'}`
}

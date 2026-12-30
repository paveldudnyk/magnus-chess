import type { Color, PieceSymbol } from 'chess.js'
import type { Haul, Remark } from '../review/explain'
import { openingRu } from './openings.ru'

type Cases = Record<PieceSymbol, string>

const NOM: Cases = { p: 'пешка', n: 'конь', b: 'слон', r: 'ладья', q: 'ферзь', k: 'король' }
const ACC: Cases = { p: 'пешку', n: 'коня', b: 'слона', r: 'ладью', q: 'ферзя', k: 'короля' }
const DAT: Cases = { p: 'пешке', n: 'коню', b: 'слону', r: 'ладье', q: 'ферзю', k: 'королю' }
const PLURAL_INS: Cases = { p: 'пешками', n: 'конями', b: 'слонами', r: 'ладьями', q: 'ферзями', k: 'королями' }
const TWO_ACC: Omit<Cases, 'p'> = { n: 'двух коней', b: 'двух слонов', r: 'две ладьи', q: 'двух ферзей', k: '' }

const SIDE: Record<Color, string> = { w: 'белые', b: 'чёрные' }
const SIDE_GEN: Record<Color, string> = { w: 'белых', b: 'чёрных' }
const SIDE_DAT: Record<Color, string> = { w: 'белым', b: 'чёрным' }
const other = (side: Color): Color => (side === 'w' ? 'b' : 'w')

const plurals = new Intl.PluralRules('ru')
const count = (n: number, one: string, few: string, many: string) => {
  const form = plurals.select(n)
  return `${n} ${form === 'one' ? one : form === 'few' ? few : many}`
}
const inMoves = (n: number) => (n === 1 ? 'следующим ходом' : `в ${count(n, 'ход', 'хода', 'ходов')}`)
const pawns = (n: number) => (n === 1 ? 'пешку' : count(n, 'пешку', 'пешки', 'пешек'))

function haul(value: Haul): string {
  if (value.type === 'exchange') return 'качество'
  if (value.type === 'material') return 'материал'
  return list(value.got) + (value.gave.length > 0 ? ` за ${list(value.gave)}` : '')
}

/** Короля, ферзя и ладью; двух коней; 3 пешки. */
function list(pieces: PieceSymbol[]): string {
  const unique = [...new Set(pieces)]
  const words = unique.map((piece) => {
    const same = pieces.filter((other) => other === piece).length
    if (piece === 'p') return pawns(same)
    return same > 1 ? TWO_ACC[piece] : ACC[piece]
  })
  return words.length > 1 ? `${words.slice(0, -1).join(', ')} и ${words.at(-1)}` : words[0]!
}

/** Каждый комментарий — законченная мысль без точки и заглавной буквы: их расставит панель. */
export function remarkRu(remark: Remark): string {
  switch (remark.type) {
    case 'opening':
      return openingRu(remark.name)
    case 'forced':
      return 'других ходов здесь нет'
    case 'sacrifices':
      return `${SIDE[remark.side]} жертвуют ${ACC[remark.piece]}`
    case 'onlyMove':
      if (remark.keeps === 'edge') return 'это единственный ход, который даёт перевес'
      if (remark.keeps === 'balance') return 'это единственный ход, который удерживает равенство'
      return 'остальные ходы заметно слабее'
    case 'missedChance':
      return `соперник ошибся, но ${SIDE[remark.side]} этим не воспользовались`
    case 'stalemate':
      return 'это пат: партия сразу заканчивается вничью'
    case 'allowsMate':
      return remark.moves === 1
        ? `теперь ${SIDE[remark.side]} сразу ставят мат: ${remark.reply}`
        : `после ${remark.reply} ${SIDE[remark.side]} ставят мат ${inMoves(remark.moves)}`
    case 'loses':
      return `после ${remark.reply} ${SIDE[remark.side]} теряют ${haul(remark.haul)}`
    case 'shift':
      return shift(remark)
    case 'stands':
      if (remark.level === 'equal') return 'позиция примерно равная'
      return `у ${SIDE_GEN[remark.side]} ${remark.level === 'winning' ? 'решающий перевес' : 'перевес'}`
    case 'better': {
      const lead = `${remark.slightly ? 'чуть точнее' : 'сильнее было'} ${remark.san}`
      return remark.because ? `${lead}: ${remarkRu(remark.because)}` : lead
    }

    case 'mate':
      return 'это мат'
    case 'mateIn':
      return `${SIDE[remark.side]} форсированно ставят мат ${inMoves(remark.moves)}`
    case 'promotes':
      return `пешка превращается в ${ACC[remark.piece]}`
    case 'recaptures':
      return `${SIDE[remark.side]} берут ${ACC[remark.piece]} в ответ`
    case 'trades':
      return remark.gave === remark.got
        ? `стороны меняются ${PLURAL_INS[remark.got]}`
        : `${SIDE[remark.side]} меняют ${ACC[remark.gave]} на ${ACC[remark.got]}`
    case 'wins':
      return `${SIDE[remark.side]} выигрывают ${haul(remark.haul)}`
    case 'takes':
      return `${SIDE[remark.side]} берут ${ACC[remark.piece]}`
    case 'fork':
      return `${NOM[remark.piece]} нападает сразу на ${list(remark.targets)}`
    case 'pins':
      // Женского рода из связанных фигур только ладья.
      return `${NOM[remark.piece]} связывает ${ACC[remark.pinned]}, за ${remark.pinned === 'r' ? 'которой' : 'которым'} стоит ${NOM[remark.behind]}`
    case 'attacks':
      return `${NOM[remark.piece]} нападает на ${ACC[remark.target]}`
    case 'kingEvades':
      return 'король уходит от шаха'
    case 'takesChecker':
      return 'фигура, которая дала шах, взята'
    case 'blocksCheck':
      return `${NOM[remark.piece]} закрывает короля от шаха`
    case 'retreats':
      return `${NOM[remark.piece]} уходит из-под удара`
    case 'parries':
      return `${SIDE[remark.side]} отражают угрозу ${DAT[remark.piece]}`
    case 'castles':
      return 'король уходит в безопасное место, а ладья вступает в игру'
    case 'develops':
      return `${NOM[remark.piece]} вступает в игру`
    case 'fianchetto':
      return 'слон встаёт на длинную диагональ'
    case 'centre':
      return remark.occupied ? 'пешка занимает центр' : 'пешка борется за центр'
    case 'freesBishop':
      return 'открывается дорога слону'
    case 'seventhRank':
      return 'ладья вторгается на предпоследнюю горизонталь'
    case 'openFile':
      return `ладья занимает ${remark.half ? 'полуоткрытую' : 'открытую'} вертикаль`
    case 'passedPawn':
      return 'проходная пешка идёт вперёд'
    case 'kingToCentre':
      return 'король идёт ближе к центру: в эндшпиле он сильная фигура'
    case 'gainsScope':
      return `${NOM[remark.piece]} встаёт активнее и держит под боем больше клеток`
    case 'readyToCastle':
      return 'теперь можно рокироваться'
    case 'supportsCentre':
      return 'пешка укрепляет центр'
    case 'pawnStorm':
      return 'пешка идёт в наступление на короля'
    case 'gainsSpace':
      return 'пешка захватывает пространство'
    case 'guards':
      return `пешка берёт под контроль ${remark.square}`
    case 'centralises':
      return `${NOM[remark.piece]} встаёт в центре доски`
    case 'check':
      return `${SIDE[remark.side]} дают шах`
  }
}

function shift({ side, from, to }: Extract<Remark, { type: 'shift' }>): string {
  const ahead = from === 'winning' || from === 'better'
  if (to === 'winning') return `${SIDE[side]} уступают часть перевеса, но остаются в выигрышной позиции`
  if (to === 'better') return `перевес ${SIDE_GEN[side]} уменьшается`
  if (to === 'equal') {
    return ahead ? `перевес ${SIDE_GEN[side]} исчезает, позиция примерно равная` : `играть ${SIDE_DAT[side]} становится труднее`
  }
  if (from === 'losing' || from === to) return `положение ${SIDE_GEN[side]} становится ещё хуже`
  if (from === 'worse') return `у ${SIDE_GEN[other(side)]} теперь решающий перевес`
  if (ahead) return `перевес переходит к ${SIDE_DAT[other(side)]}`
  return `${SIDE[other(side)]} получают ${to === 'losing' ? 'решающий перевес' : 'перевес'}`
}

import type { Language } from '../i18n'

/**
 * Готовит комментарий к чтению вслух: синтезатор прочёл бы «Nxb5» по буквам,
 * поэтому ходы и поля заменяем словами.
 */

const SAN = String.raw`(?:O-O-O|O-O|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?)[+#]?(?!\w)`
const PARTS = /^([KQRBN])?([a-h])?([1-8])?(x)?([a-h])([1-8])(?:=([QRBN]))?([+#])?$/

interface Words {
  pieces: Record<string, string>
  square(file: string, rank: string): string
  file(file: string): string
  rank(rank: string): string
  takes: string
  promotes: Record<string, string>
  castles: { short: string; long: string }
  check: string
  mate: string
  /** «После Nxb5 …»: без паузы ход сливается с продолжением фразы. */
  afterMove(lead: string, move: string): string
}

const FILES_RU: Record<string, string> = { a: 'а', b: 'бэ', c: 'цэ', d: 'дэ', e: 'е', f: 'эф', g: 'жэ', h: 'аш' }
const RANKS_RU = ['', 'один', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь']

const WORDS: Record<Language, Words> = {
  ru: {
    pieces: { K: 'король', Q: 'ферзь', R: 'ладья', B: 'слон', N: 'конь' },
    square: (file, rank) => `${FILES_RU[file]} ${RANKS_RU[Number(rank)]}`,
    file: (file) => FILES_RU[file]!,
    rank: (rank) => RANKS_RU[Number(rank)]!,
    takes: 'берёт на',
    promotes: {
      Q: 'превращение в ферзя',
      R: 'превращение в ладью',
      B: 'превращение в слона',
      N: 'превращение в коня',
    },
    castles: { short: 'короткая рокировка', long: 'длинная рокировка' },
    check: 'шах',
    mate: 'мат',
    afterMove: (lead, move) => `${lead} хода ${move},`,
  },
  en: {
    pieces: { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' },
    // Заглавная буква, иначе «a5» прочтётся с артиклем.
    square: (file, rank) => `${file.toUpperCase()}${rank}`,
    file: (file) => file.toUpperCase(),
    rank: (rank) => rank,
    takes: 'takes',
    promotes: {
      Q: 'promoting to a queen',
      R: 'promoting to a rook',
      B: 'promoting to a bishop',
      N: 'promoting to a knight',
    },
    castles: { short: 'castles kingside', long: 'castles queenside' },
    check: 'check',
    mate: 'checkmate',
    afterMove: (lead, move) => `${lead} ${move},`,
  },
}

export function sayMove(san: string, language: Language): string {
  const words = WORDS[language]
  const ending = san.endsWith('#') ? `, ${words.mate}` : san.endsWith('+') ? `, ${words.check}` : ''
  if (san.startsWith('O-O')) return (san.startsWith('O-O-O') ? words.castles.long : words.castles.short) + ending

  const parts = PARTS.exec(san)
  if (!parts) return san
  const [, piece, fromFile, fromRank, takes, file, rank, promotion] = parts
  return (
    [
      piece && words.pieces[piece],
      fromFile && words.file(fromFile),
      fromRank && words.rank(fromRank),
      takes && words.takes,
      words.square(file!, rank!),
    ]
      .filter(Boolean)
      .join(' ') +
    (promotion ? `, ${words.promotes[promotion]}` : '') +
    ending
  )
}

/** Комментарий по предложениям: длинную речь одним куском Chrome обрывает на полуслове. */
export function toSpeech(text: string, language: Language): string[] {
  const words = WORDS[language]
  return text
    .replace(new RegExp(String.raw`([Пп]осле|[Aa]fter) (${SAN})`, 'g'), (_, lead: string, san: string) =>
      words.afterMove(lead, sayMove(san, language)),
    )
    .replace(new RegExp(String.raw`(?<![\w-])${SAN}`, 'g'), (san) => sayMove(san, language))
    .split(/(?<=[.!?])\s+/)
    .filter(Boolean)
    .map((sentence) => sentence[0]!.toUpperCase() + sentence.slice(1))
}

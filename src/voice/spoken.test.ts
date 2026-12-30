import { describe, expect, it } from 'vitest'
import { sayMove, toSpeech } from './spoken'

describe('sayMove', () => {
  it.each([
    ['e4', 'е четыре', 'E4'],
    ['Nxb5', 'конь берёт на бэ пять', 'knight takes B5'],
    ['Nbd7', 'конь бэ дэ семь', 'knight B D7'],
    ['R1e2', 'ладья один е два', 'rook 1 E2'],
    ['exd6', 'е берёт на дэ шесть', 'E takes D6'],
    ['Bxb5+', 'слон берёт на бэ пять, шах', 'bishop takes B5, check'],
    ['dxc8=Q+', 'дэ берёт на цэ восемь, превращение в ферзя, шах', 'D takes C8, promoting to a queen, check'],
    ['Rd8#', 'ладья дэ восемь, мат', 'rook D8, checkmate'],
    ['O-O', 'короткая рокировка', 'castles kingside'],
    ['O-O-O+', 'длинная рокировка, шах', 'castles queenside, check'],
  ])('%s', (san, ru, en) => {
    expect(sayMove(san, 'ru')).toBe(ru)
    expect(sayMove(san, 'en')).toBe(en)
  })
})

describe('toSpeech', () => {
  it('заменяет ходы внутри комментария и делит его на предложения', () => {
    expect(toSpeech('После Nxb5 чёрные теряют пешку. Сильнее было Na6: конь вступает в игру.', 'ru')).toEqual([
      'После хода конь берёт на бэ пять, чёрные теряют пешку.',
      'Сильнее было конь а шесть: конь вступает в игру.',
    ])
    expect(toSpeech('After Qxf7# it is over. The pawn takes control of d5.', 'en')).toEqual([
      'After queen takes F7, checkmate, it is over.',
      'The pawn takes control of D5.',
    ])
  })

  it('начинает предложение с заглавной буквы и не трогает обычные слова', () => {
    expect(toSpeech('e4. Книжный ход.', 'ru')).toEqual(['Е четыре.', 'Книжный ход.'])
    expect(toSpeech('White forces mate in 3.', 'en')).toEqual(['White forces mate in 3.'])
  })
})

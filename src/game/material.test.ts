import { DEFAULT_POSITION } from 'chess.js'
import { expect, it } from 'vitest'
import { materialBalance } from './material'

it('в начальной позиции перевеса нет', () => {
  expect(materialBalance(DEFAULT_POSITION)).toEqual({ w: { extra: [], lead: 0 }, b: { extra: [], lead: 0 } })
})

it('размен разных фигур: лишние видны у обоих, очки только у лидера', () => {
  // У белых ладья, у чёрных слон и пешка: 5 против 4.
  expect(materialBalance('4k3/p7/8/8/3b4/8/8/4K2R w K - 0 1')).toEqual({
    w: { extra: ['r'], lead: 1 },
    b: { extra: ['b', 'p'], lead: 0 },
  })
})

it('равная по очкам, но разная по составу позиция не даёт лидера', () => {
  expect(materialBalance('4k3/8/8/3n4/3B4/8/8/4K3 w - - 0 1')).toEqual({
    w: { extra: ['b'], lead: 0 },
    b: { extra: ['n'], lead: 0 },
  })
})

it('учитывает превращение: второй ферзь даёт 9 очков', () => {
  expect(materialBalance('qq2k3/8/8/8/8/8/8/Q3K3 w - - 0 1').b).toEqual({ extra: ['q'], lead: 9 })
})

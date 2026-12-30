// Собирает src/review/book.json: хеши всех позиций, через которые проходят известные дебюты,
// и названия дебютов для их конечных позиций.
//
// Запуск: node scripts/build-book.mjs путь/к/openings.json
// Источник: база дебютов Lichess (github.com/lichess-org/chess-openings, CC0),
// в JSON её отдаёт npm-пакет chess-opening-info. Поле moves — ходы в UCI через пробел.
import { readFile, writeFile } from 'node:fs/promises'
import { Chess } from 'chess.js'
import { positionHash } from '../src/review/book.ts'

const openings = JSON.parse(await readFile(process.argv[2], 'utf8'))
const hashes = new Set()
const named = new Map()
for (const { moves, name } of openings) {
  const chess = new Chess()
  for (const uci of moves.split(' ')) {
    chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
    hashes.add(positionHash(chess.fen()))
  }
  named.set(positionHash(chess.fen()), name)
}
const encode = (numbers) => Buffer.from(Uint32Array.from(numbers).buffer).toString('base64')
// Позиции с одинаковым названием идут подряд, само название записано один раз.
const names = Map.groupBy([...named].sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : a[0] - b[0])), ([, name]) => name)
const output = {
  source: 'github.com/lichess-org/chess-openings (CC0)',
  positions: hashes.size,
  hashes: encode([...hashes].sort((a, b) => a - b)),
  named: encode([...names.values()].flat().map(([hash]) => hash)),
  names: [...names].map(([name, positions]) => (positions.length > 1 ? `${name}|${positions.length}` : name)),
}
await writeFile(new URL('../src/review/book.json', import.meta.url), JSON.stringify(output) + '\n')
console.log(`${openings.length} дебютов, ${hashes.size} позиций, ${names.size} названий`)

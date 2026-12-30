// Копирует сборку Stockfish из node_modules в public/engine, чтобы Vite отдавал
// .js и .wasm как обычные статические файлы: с верными путями и MIME-типами.
//
// Берём «lite-single»: один поток, около 2 МБ. Многопоточным сборкам нужен
// SharedArrayBuffer, то есть заголовки COOP/COEP на любом хостинге.
import { copyFile, mkdir, readdir, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const packageDir = join(root, 'node_modules', 'stockfish')
const target = join(root, 'public', 'engine')

const bin = await readdir(join(packageDir, 'bin')).catch(() => {
  console.error('Пакет stockfish не найден. Сначала выполните npm install.')
  process.exit(1)
})
const script = bin.find((name) => /^stockfish-[\d.]+-lite-single\.js$/.test(name))
if (!script) {
  console.error(`В пакете stockfish нет сборки lite-single. Есть: ${bin.join(', ')}`)
  process.exit(1)
}

// Имена на выходе постоянные, чтобы код не зависел от версии движка.
const files = [
  [join('bin', script), 'stockfish.js'],
  [join('bin', script.replace(/\.js$/, '.wasm')), 'stockfish.wasm'],
  ['Copying.txt', 'COPYING.txt'],
]

await mkdir(target, { recursive: true })
for (const [from, to] of files) {
  await copyFile(join(packageDir, from), join(target, to))
  const { size } = await stat(join(target, to))
  console.log(`${from} -> public/engine/${to} (${(size / 1024).toFixed(0)} КБ)`)
}

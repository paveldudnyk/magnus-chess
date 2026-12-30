import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { StockfishEngine, type EngineWorker } from './StockfishEngine'

class FakeWorker implements EngineWorker {
  sent: string[] = []
  terminated = false
  onmessage: EngineWorker['onmessage'] = null
  onerror: EngineWorker['onerror'] = null
  postMessage(command: string) {
    this.sent.push(command)
  }
  terminate() {
    this.terminated = true
  }
  say(...lines: string[]) {
    for (const data of lines) this.onmessage?.({ data } as MessageEvent)
  }
}

const A = { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', depth: 18, lines: 3 }
const B = { fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', depth: 18, lines: 3 }
const info = (depth: number, multipv: number, move: string, extra = '') =>
  `info depth ${depth} multipv ${multipv} score cp 10 ${extra} pv ${move}`

let workers: FakeWorker[]
const handlers = { onReady: vi.fn(), onLines: vi.fn(), onDone: vi.fn(), onError: vi.fn() }

function start() {
  const engine = new StockfishEngine(() => {
    const worker = new FakeWorker()
    workers.push(worker)
    return worker
  }, handlers)
  return { engine, worker: workers[0]! }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  workers = []
})
afterEach(() => vi.useRealTimers())

it('проходит рукопожатие UCI и только потом отправляет позицию', () => {
  const { engine, worker } = start()
  engine.analyse(A)
  expect(worker.sent).toEqual(['uci'])
  worker.say('id name Stockfish', 'uciok')
  expect(worker.sent.slice(1)).toEqual(['setoption name MultiPV value 3', 'isready'])
  worker.say('readyok')
  expect(handlers.onReady).toHaveBeenCalledOnce()
  expect(worker.sent.slice(3)).toEqual([`position fen ${A.fen}`, 'go depth 18'])
})

it('отдаёт варианты только полным набором', () => {
  const { engine, worker } = start()
  worker.say('uciok', 'readyok')
  engine.analyse(A)
  worker.say(info(5, 1, 'e2e4'), info(5, 2, 'd2d4'))
  expect(handlers.onLines).not.toHaveBeenCalled()
  worker.say(info(5, 3, 'c2c4'))
  expect(handlers.onLines.mock.calls[0]![1].map((line: { pv: string[] }) => line.pv[0])).toEqual(['e2e4', 'd2d4', 'c2c4'])
  worker.say(info(6, 1, 'e2e4', 'lowerbound'), info(6, 2, 'd2d4'), info(6, 3, 'c2c4'))
  expect(handlers.onLines).toHaveBeenCalledOnce()
})

it('не смешивает старую позицию с новой', () => {
  const { engine, worker } = start()
  worker.say('uciok', 'readyok')
  engine.analyse(A)
  engine.analyse(B)
  expect(worker.sent.at(-1)).toBe('stop')
  worker.say(info(7, 1, 'e2e4'), info(7, 2, 'd2d4'), info(7, 3, 'c2c4'))
  expect(handlers.onLines).not.toHaveBeenCalled()
  worker.say('bestmove e2e4')
  expect(handlers.onDone).not.toHaveBeenCalled()
  expect(worker.sent.slice(-2)).toEqual([`position fen ${B.fen}`, 'go depth 18'])
})

it('stop отменяет и текущий поиск, и ожидающий запрос', () => {
  const { engine, worker } = start()
  worker.say('uciok', 'readyok')
  engine.analyse(A)
  engine.analyse(B)
  engine.stop()
  worker.say('bestmove e2e4')
  expect(worker.sent.at(-1)).toBe('stop')
})

it('перезапускает воркер, который не реагирует на stop', () => {
  const { engine, worker } = start()
  worker.say('uciok', 'readyok')
  engine.analyse(A)
  engine.analyse(B)
  vi.advanceTimersByTime(5_000)
  expect(worker.terminated).toBe(true)
  workers[1]!.say('uciok', 'readyok')
  expect(workers[1]!.sent.at(-2)).toBe(`position fen ${B.fen}`)
})

it('сообщает об ошибке загрузки и о молчании движка', () => {
  const { worker } = start()
  worker.onerror?.({} as ErrorEvent)
  expect(handlers.onError).toHaveBeenLastCalledWith('load')
  start()
  vi.advanceTimersByTime(31_000)
  expect(handlers.onError).toHaveBeenLastCalledWith('silent')
})

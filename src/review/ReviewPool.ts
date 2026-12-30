import { Chess } from 'chess.js'
import { StockfishEngine, type EngineWorker } from '../engine/StockfishEngine'
import type { InfoLine } from '../engine/uci'
import type { PositionEval } from './classify'

/** Лучший ход и запасной: по разнице видно, был ли ход единственным. */
const REVIEW_LINES = 2

export interface ReviewTask {
  fen: string
  depth: number
}

/** Несколько движков, которые параллельно оценивают позиции партии. */
export class ReviewPool {
  private readonly engines: StockfishEngine[] = []
  private readonly idle: StockfishEngine[] = []
  private readonly running = new Set<string>()
  private queue: ReviewTask[] = []

  constructor(
    createWorker: () => EngineWorker,
    size: number,
    private readonly handlers: { onEval(fen: string, result: PositionEval): void; onError(): void },
  ) {
    for (let i = 0; i < size; i++) {
      let lines: InfoLine[] = []
      const engine: StockfishEngine = new StockfishEngine(
        createWorker,
        {
          onReady: () => {},
          onLines: (_request, next) => (lines = next),
          onDone: ({ fen, depth }) => {
            this.running.delete(fen)
            this.idle.push(engine)
            const [first, second] = lines
            lines = []
            if (first) {
              const legal = countMoves(fen)
              handlers.onEval(fen, {
                depth,
                legal,
                best: first.pv[0]!,
                line: first.pv,
                score: first.score,
                second: second?.score ?? null,
              })
            }
            this.pump()
          },
          onError: () => handlers.onError(),
        },
        REVIEW_LINES,
      )
      this.engines.push(engine)
      this.idle.push(engine)
    }
  }

  /** Заменяет очередь. Позиции, которые уже считаются, досчитываются. */
  request(tasks: ReviewTask[]): void {
    // Позиция между двумя ходами нужна обоим, но считать её надо один раз.
    const taken = new Set(this.running)
    this.queue = tasks.filter(({ fen }) => !taken.has(fen) && taken.add(fen))
    this.pump()
  }

  dispose(): void {
    this.queue = []
    for (const engine of this.engines) engine.dispose()
  }

  private pump(): void {
    while (this.idle.length > 0 && this.queue.length > 0) {
      const { fen, depth } = this.queue.shift()!
      const legal = countMoves(fen)
      if (legal === 0) {
        this.handlers.onEval(fen, finalEval(fen))
        continue
      }
      this.running.add(fen)
      this.idle.pop()!.analyse({ fen, depth, lines: Math.min(REVIEW_LINES, legal) })
    }
  }
}

const countMoves = (fen: string) => new Chess(fen).moves().length

/** Мат или пат: движку считать нечего. */
function finalEval(fen: string): PositionEval {
  const chess = new Chess(fen)
  const score = chess.isCheckmate()
    ? ({ type: 'mate', value: chess.turn() === 'w' ? -1 : 1 } as const)
    : ({ type: 'cp', value: 0 } as const)
  return { depth: Infinity, legal: 0, best: null, line: [], score, second: null }
}

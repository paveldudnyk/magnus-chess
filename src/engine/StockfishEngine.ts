import { parseInfo, type Color, type InfoLine } from './uci'

export interface AnalysisRequest {
  fen: string
  depth: number
  /** Сколько вариантов ждать: меньше трёх, если в позиции меньше трёх ходов. */
  lines: number
}

export interface EngineHandlers {
  onReady(): void
  /** Полный набор вариантов. Приходит целиком, поэтому глубины не перемешиваются. */
  onLines(request: AnalysisRequest, lines: InfoLine[]): void
  onDone(request: AnalysisRequest): void
  onError(error: EngineError): void
}

/** load — файл движка не загрузился или упал, silent — воркер не ответил на uci. */
export type EngineError = 'load' | 'silent'

/** Нужная нам часть Worker; в тестах её заменяет заглушка. */
export interface EngineWorker {
  postMessage(command: string): void
  terminate(): void
  onmessage: ((event: MessageEvent) => void) | null
  onerror: ((event: ErrorEvent) => void) | null
}

export const MULTI_PV = 3
const BOOT_TIMEOUT_MS = 30_000
const STOP_TIMEOUT_MS = 4_000

type State = 'booting' | 'idle' | 'searching' | 'stopping' | 'dead'

/**
 * Клиент UCI поверх Web Worker.
 *
 * Новую позицию можно отправить только после `bestmove` по старой, иначе
 * варианты прошлой позиции попадут в новую. Поэтому запрос ждёт в `pending`.
 */
export class StockfishEngine {
  private worker!: EngineWorker
  private state: State = 'booting'
  private current: AnalysisRequest | null = null
  private pending: AnalysisRequest | null = null
  private batch: InfoLine[] = []
  private timer: ReturnType<typeof setTimeout> | undefined

  constructor(
    private readonly createWorker: () => EngineWorker,
    private readonly handlers: EngineHandlers,
    private readonly multiPv = MULTI_PV,
  ) {
    this.boot()
  }

  analyse(request: AnalysisRequest): void {
    if (this.state === 'dead') return
    this.pending = request
    if (this.state === 'idle') this.startPending()
    else if (this.state === 'searching') this.requestStop()
  }

  stop(): void {
    this.pending = null
    if (this.state === 'searching') this.requestStop()
  }

  dispose(): void {
    this.state = 'dead'
    clearTimeout(this.timer)
    this.worker.terminate()
  }

  private boot(): void {
    this.state = 'booting'
    this.worker = this.createWorker()
    this.worker.onmessage = (event) => {
      for (const line of String(event.data).split('\n')) this.handleLine(line.trim())
    }
    this.worker.onerror = () => this.fail('load')
    this.watchdog(BOOT_TIMEOUT_MS, () => this.fail('silent'))
    this.send('uci')
  }

  private handleLine(line: string): void {
    if (this.state === 'dead') return
    if (line === 'uciok') {
      this.send(`setoption name MultiPV value ${this.multiPv}`)
      this.send('isready')
    } else if (line === 'readyok') {
      if (this.state !== 'booting') return
      clearTimeout(this.timer)
      this.state = 'idle'
      this.handlers.onReady()
      this.startPending()
    } else if (line.startsWith('bestmove')) {
      clearTimeout(this.timer)
      const finished = this.state === 'searching' ? this.current : null
      this.state = 'idle'
      this.current = null
      if (finished) this.handlers.onDone(finished)
      this.startPending()
    } else if (line.startsWith('info') && this.state === 'searching' && this.current) {
      this.collect(line, this.current)
    }
  }

  private collect(line: string, request: AnalysisRequest): void {
    const info = parseInfo(line, request.fen.split(' ')[1] as Color)
    if (!info) return
    if (info.multipv === 1) this.batch = []
    if (info.bound || info.multipv !== this.batch.length + 1) return
    this.batch.push(info)
    if (this.batch.length === request.lines) this.handlers.onLines(request, this.batch)
  }

  private startPending(): void {
    if (!this.pending || this.state !== 'idle') return
    this.current = this.pending
    this.pending = null
    this.batch = []
    this.state = 'searching'
    this.send(`position fen ${this.current.fen}`)
    this.send(`go depth ${this.current.depth}`)
  }

  private requestStop(): void {
    this.state = 'stopping'
    this.send('stop')
    // Если движок завис и не прислал bestmove, поднимаем новый воркер.
    this.watchdog(STOP_TIMEOUT_MS, () => {
      this.worker.terminate()
      this.current = null
      this.boot()
    })
  }

  private watchdog(ms: number, action: () => void): void {
    clearTimeout(this.timer)
    this.timer = setTimeout(action, ms)
  }

  private fail(error: EngineError): void {
    if (this.state === 'dead') return
    this.dispose()
    this.handlers.onError(error)
  }

  private send(command: string): void {
    this.worker.postMessage(command)
  }
}

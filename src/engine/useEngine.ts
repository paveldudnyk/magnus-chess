import { useEffect, useRef, useState } from 'react'
import { StockfishEngine, type AnalysisRequest, type EngineError, type EngineWorker } from './StockfishEngine'
import type { InfoLine } from './uci'

const WORKER_URL = `${import.meta.env.BASE_URL}engine/stockfish.js`

export const createEngineWorker = () => new Worker(WORKER_URL) as EngineWorker

export type EngineStatus = 'off' | 'loading' | 'ready' | 'error'

export interface Analysis {
  fen: string
  lines: InfoLine[]
  done: boolean
}

/**
 * Анализирует `request`, пока он не null. Воркер создаётся при первом запросе и
 * потом живёт до размонтирования, поэтому режим переключается мгновенно.
 */
export function useEngine(request: AnalysisRequest | null, enabled: boolean) {
  const engine = useRef<StockfishEngine | null>(null)
  const [wanted, setWanted] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [status, setStatus] = useState<EngineStatus>('off')
  const [error, setError] = useState<EngineError | null>(null)
  const [analysis, setAnalysis] = useState<Analysis | null>(null)

  if (enabled && !wanted) setWanted(true)

  useEffect(() => {
    if (!wanted) return
    setStatus('loading')
    const instance = new StockfishEngine(createEngineWorker, {
      onReady: () => setStatus('ready'),
      onLines: ({ fen }, lines) => setAnalysis({ fen, lines, done: false }),
      onDone: ({ fen }) => setAnalysis((prev) => (prev?.fen === fen ? { ...prev, done: true } : prev)),
      onError: (cause) => {
        setStatus('error')
        setError(cause)
      },
    })
    engine.current = instance
    return () => {
      engine.current = null
      instance.dispose()
    }
  }, [wanted, attempt])

  const fen = request?.fen
  const depth = request?.depth
  const lines = request?.lines
  useEffect(() => {
    if (fen !== undefined && depth !== undefined && lines !== undefined) {
      engine.current?.analyse({ fen, depth, lines })
    } else {
      engine.current?.stop()
    }
  }, [fen, depth, lines, wanted, attempt])

  return { status, error, analysis, retry: () => setAttempt((n) => n + 1) }
}

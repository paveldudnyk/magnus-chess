import type { Analysis, EngineStatus } from '../engine/useEngine'
import { MULTI_PV, type EngineError } from '../engine/StockfishEngine'
import { formatScore } from '../engine/uci'
import { pvToSan } from '../game/notation'
import { useI18n } from '../i18n'
import { Segments } from './controls'

export const DEPTHS = [14, 18, 22]

export function EnginePanel(props: {
  status: EngineStatus
  error: EngineError | null
  fen: string
  analysis: Analysis | null
  gameOver: boolean
  depth: number
  onDepth(depth: number): void
  onRetry(): void
}) {
  const { t } = useI18n()
  const { status, fen, gameOver } = props
  const analysis = props.analysis?.fen === fen ? props.analysis : null
  const reached = analysis?.lines.at(-1)?.depth ?? 0

  return (
    <section aria-label={t.engine} className="border-b border-line">
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <div className="leading-tight">
          <h2 className="text-sm font-semibold text-bright">Stockfish 19</h2>
          <p className="text-xs tabular-nums text-dim">
            {status === 'error'
              ? t.engineFailed
              : status !== 'ready'
                ? t.engineLoading
                : gameOver
                  ? t.gameOver
                  : t.depth(reached, props.depth)}
          </p>
        </div>
        <Segments
          label={t.depthLabel}
          value={props.depth}
          options={DEPTHS.map((value) => ({ value, label: value }))}
          onChange={props.onDepth}
        />
      </div>

      {status === 'error' ? (
        <div className="space-y-2 px-3 pb-3 text-sm">
          <p className="text-danger">{props.error && t.engineError[props.error]}</p>
          <button type="button" className="btn btn-solid" onClick={props.onRetry}>
            {t.restartEngine}
          </button>
        </div>
      ) : (
        <ol className="pb-1">
          {Array.from({ length: MULTI_PV }, (_, i) => {
            const line = analysis?.lines[i]
            const text = line && pvToSan(fen, line.pv)
            return (
              <li key={i} data-line={i + 1} className="flex h-8 items-center gap-2.5 px-3 text-sm">
                {line && (
                  <>
                    <span
                      className={`w-12 shrink-0 rounded-sm py-0.5 text-center text-xs font-bold tabular-nums ${
                        line.score.value >= 0 ? 'bg-bright text-page' : 'bg-page text-bright'
                      }`}
                    >
                      {formatScore(line.score)}
                    </span>
                    <span className={`truncate ${i === 0 ? 'text-bright' : ''}`} title={text}>
                      {text}
                    </span>
                  </>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}

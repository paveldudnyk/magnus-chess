import type { Color } from 'chess.js'
import { Piece } from '../board/Piece'
import { formatTime } from '../game/clock'
import type { MaterialSide } from '../game/material'
import { useI18n } from '../i18n'

/** Строка игрока: перевес по материалу и, если выбран контроль времени, часы. */
export function PlayerRow(props: {
  color: Color
  material: MaterialSide
  clock: { ms: number; active: boolean; flagged: boolean } | null
}) {
  const { t } = useI18n()
  const { color, clock } = props
  return (
    <div
      data-player={color}
      className={`flex min-h-11 shrink-0 items-center gap-2 px-3 ${clock?.active ? 'bg-good/25' : ''}`}
    >
      <span className={`size-3 shrink-0 rounded-full border border-dim ${color === 'w' ? 'bg-bright' : 'bg-page'}`} />
      <span className="text-sm">{t.side[color]}</span>
      <Material {...props.material} />
      {clock && (
        <time
          className={`ml-auto text-2xl font-semibold tabular-nums ${
            clock.flagged || (clock.ms < 20_000 && clock.active)
              ? 'text-danger'
              : clock.active
                ? 'text-bright'
                : 'text-dim'
          }`}
        >
          {formatTime(clock.ms)}
        </time>
      )}
    </div>
  )
}

function Material({ extra, lead }: MaterialSide) {
  const { t } = useI18n()
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      {/* Одинаковые фигуры ложатся внахлёст. Если места мало, шаг сжимается, а размер нет. */}
      <span className={`flex min-w-0 ${extra.length > 0 ? 'pr-5' : ''}`} aria-hidden>
        {extra.map((type, i) => (
          <span key={i} className={`min-w-0 shrink ${extra[i + 1] === type ? 'basis-3' : i < extra.length - 1 ? 'basis-6' : 'basis-3'}`}>
            <span className="block size-8 invert-[0.62]">
              <Piece code={`b${type.toUpperCase()}`} />
            </span>
          </span>
        ))}
      </span>
      {lead > 0 && (
        <span className="shrink-0 text-lg font-semibold tabular-nums text-bright" title={t.materialLead}>
          <span className="sr-only">{t.materialLead} </span>+{lead}
        </span>
      )}
    </span>
  )
}

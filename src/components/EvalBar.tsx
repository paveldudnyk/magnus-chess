import type { Color } from 'chess.js'
import { useI18n } from '../i18n'

/** Вертикальная шкала: доля белых растёт со стороны белых. */
export function EvalBar({ share, label, orientation }: { share: number; label: string; orientation: Color }) {
  const { t } = useI18n()
  const whiteAtBottom = orientation === 'w'
  const whiteAhead = share >= 50
  // Число стоит у края той стороны, у которой перевес.
  const labelAtBottom = whiteAhead === whiteAtBottom
  return (
    <div
      role="meter"
      aria-label={t.evaluation}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(share)}
      aria-valuetext={label}
      className="relative h-full overflow-hidden rounded-sm bg-[#403d39]"
    >
      <div
        className="absolute inset-x-0 bg-bright transition-[height] duration-700 ease-out"
        style={{ height: `${share}%`, [whiteAtBottom ? 'bottom' : 'top']: 0 }}
      />
      <div className={`absolute inset-x-0 top-1/2 h-px bg-accent/70`} />
      <span
        className={`absolute inset-x-0 text-center font-bold tabular-nums tracking-tighter max-[56rem]:text-[7px] ${
          label.length > 4 ? 'text-[8px]' : 'text-[10px]'
        } ${
          labelAtBottom ? 'bottom-1' : 'top-1'
        } ${whiteAhead ? 'text-page' : 'text-bright'}`}
      >
        {label}
      </span>
    </div>
  )
}

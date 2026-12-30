import { memo, type ReactElement } from 'react'
import type { MoveClass } from './classify'

const INK = '#fff'

const exclamation = (x: number) => (
  <g key={x}>
    <path d={`M${x} 6.2v7`} stroke={INK} strokeWidth={2.8} strokeLinecap="round" />
    <circle cx={x} cy={17.6} r={1.65} fill={INK} />
  </g>
)
const question = (x: number) => (
  <g key={x}>
    <path
      d={`M${x - 2.7} 8.9a2.75 2.75 0 1 1 4.3 2.3c-1 .7-1.6 1.2-1.6 2.3`}
      fill="none"
      stroke={INK}
      strokeWidth={2.3}
      strokeLinecap="round"
    />
    <circle cx={x} cy={17.6} r={1.5} fill={INK} />
  </g>
)
const stroke = (d: string) => (
  <path d={d} fill="none" stroke={INK} strokeWidth={2.7} strokeLinecap="round" strokeLinejoin="round" />
)

// Набор оценок — как на chess.com, рисунок свой: плоские знаки в палитре Lichess.
const badges: Record<MoveClass, { color: string; mark: ReactElement }> = {
  brilliant: { color: '#12a594', mark: <>{[8.4, 15.6].map(exclamation)}</> },
  great: { color: '#3a87c8', mark: exclamation(12) },
  best: {
    color: '#629924',
    mark: <path fill={INK} d="M12 4.6l2.2 4.8 5.2.6-3.9 3.5 1.1 5.2L12 16.1l-4.6 2.6 1.1-5.2L4.6 10l5.2-.6z" />,
  },
  excellent: {
    color: '#629924',
    mark: (
      <path
        fill={INK}
        d="M5.6 11h2.6v7H5.6zM9.4 10.8l2.7-5.3c1.3 0 2.1 1 1.8 2.3l-.5 2.1h3.5c1 0 1.7.9 1.5 1.9l-1 4.7c-.2.9-.9 1.5-1.8 1.5H9.4z"
      />
    ),
  },
  good: { color: '#7d9b5b', mark: stroke('M7 12.6l3.4 3.4L17 8.6') },
  book: {
    color: '#a88058',
    mark: (
      <path
        fill={INK}
        d="M11.3 8.3C9.700 7.200 7.700 6.900 5.200 7v9.700c2.500-.1 4.500.200 6.100 1.300zM12.700 8.300c1.600-1.100 3.600-1.400 6.100-1.300v9.700c-2.500-.1-4.500.200-6.100 1.300z"
      />
    ),
  },
  forced: { color: '#7d786f', mark: stroke('M6.500 12h10.500M12.800 7.700L17.200 12l-4.400 4.300') },
  inaccuracy: {
    color: '#d9a520',
    mark: (
      <>
        {question(8.6)}
        {exclamation(16)}
      </>
    ),
  },
  mistake: { color: '#e0812b', mark: question(12) },
  miss: { color: '#d8695c', mark: stroke('M8 8l8 8M16 8l-8 8') },
  blunder: { color: '#c42f2a', mark: <>{[8, 16].map(question)}</> },
}

export const MoveBadge = memo(function MoveBadge({ kind, className }: { kind: MoveClass; className?: string }) {
  const { color, mark } = badges[kind]
  return (
    <svg viewBox="0 0 24 24" data-review={kind} className={className} aria-hidden>
      <circle cx={12} cy={12} r={12} fill={color} />
      {mark}
    </svg>
  )
})

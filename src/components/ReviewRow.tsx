import type { Move } from 'chess.js'
import { formatScore } from '../engine/uci'
import { useI18n } from '../i18n'
import type { MoveReview } from '../review/classify'
import type { Remark } from '../review/explain'
import { MoveBadge } from '../review/MoveBadge'
import type { GameReview } from '../review/useReview'
import { useNarrator } from '../voice/useNarrator'
import { VoiceControls } from './VoiceControls'

/** Оценка хода, который привёл к показанной позиции, и комментарий к нему — текстом и голосом. */
export function ReviewRow(props: {
  review: GameReview
  move: Move | undefined
  /** Оценка хода; undefined, пока считается. */
  current: MoveReview | undefined
  voiceOn: boolean
  onVoice(on: boolean): void
}) {
  const { review, move, current, voiceOn } = props
  const { t, language } = useI18n()
  const waiting = move !== undefined && !current

  const comment = current ? compose(review.remarks, t.remark) : ''
  // О мате скажет сам комментарий.
  const spoken = move && current ? `${move.san.replace('#', '')}. ${t.moveClass[current.kind]}. ${comment}` : null
  const narrator = useNarrator(spoken, language, voiceOn)

  return (
    <div
      role="region"
      aria-label={t.review}
      // Высота одинакова для короткого и длинного текста, чтобы список ходов не прыгал.
      className="reveal flex min-h-26 shrink-0 flex-col justify-center gap-1 border-b border-line px-3 py-2 text-sm"
    >
      {move && current ? (
        <>
          <div className="flex items-center gap-2 font-semibold text-bright">
            <MoveBadge kind={current.kind} className="size-6 shrink-0" />
            <span className="truncate">
              {move.san}: {t.moveClass[current.kind].toLowerCase()}
            </span>
            {review.score && !move.san.endsWith('#') && (
              <span className="ml-auto shrink-0 tabular-nums text-body">{formatScore(review.score)}</span>
            )}
            <span className={move.san.endsWith('#') || !review.score ? 'ml-auto' : ''}>
              <VoiceControls narrator={narrator} on={voiceOn} onToggle={props.onVoice} />
            </span>
          </div>
          <p className="flex-1 leading-snug">{comment}</p>
        </>
      ) : (
        <p className="text-dim">{review.failed ? t.reviewFailed : waiting ? t.reviewingMove : t.reviewHint}</p>
      )}
    </div>
  )
}

function compose(remarks: Remark[], say: (remark: Remark) => string): string {
  return remarks
    .map(say)
    .map((text) => `${text[0]!.toUpperCase()}${text.slice(1)}.`)
    .join(' ')
}

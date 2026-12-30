import { useEffect, useRef, useState } from 'react'
import type { Game } from '../game/game'
import { ImportError, parseFen, parsePgn, type ImportProblem } from '../game/notation'
import { useI18n } from '../i18n'
import { IconButton } from './controls'

export function ImportExportDialog(props: {
  fen: string
  pgn: string
  onLoad(game: Game): void
  onClose(): void
}) {
  const { t } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const fenInput = useRef<HTMLInputElement>(null)
  const [fen, setFen] = useState(props.fen)
  const [pgn, setPgn] = useState(props.pgn)
  const [error, setError] = useState<{ field: 'fen' | 'pgn'; problem: ImportProblem } | null>(null)

  useEffect(() => {
    dialog.current?.showModal()
    // Текст выделен сразу: можно и скопировать позицию, и вставить свою поверх.
    fenInput.current?.select()
  }, [])

  function load(field: 'fen' | 'pgn') {
    try {
      props.onLoad(field === 'fen' ? parseFen(fen) : parsePgn(pgn))
      props.onClose()
    } catch (cause) {
      if (!(cause instanceof ImportError)) throw cause
      setError({ field, problem: cause.problem })
    }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([pgn], { type: 'application/x-chess-pgn' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'game.pgn'
    link.click()
    URL.revokeObjectURL(url)
  }

  const message = (field: 'fen' | 'pgn') =>
    error?.field === field && (
      <p role="alert" id={`${field}-error`} className="text-sm text-danger">
        {t.importProblem[error.problem]}
      </p>
    )

  return (
    <dialog
      ref={dialog}
      aria-labelledby="import-title"
      className="m-auto w-[min(38rem,calc(100vw-1.5rem))] rounded-md border border-line bg-panel text-body backdrop:bg-black/60"
      onClose={props.onClose}
      onPointerDown={(event) => event.target === event.currentTarget && props.onClose()}
    >
      <div className="space-y-5 p-5">
        <div className="flex items-center justify-between">
          <h2 id="import-title" className="text-lg font-semibold text-bright">
            {t.dialogTitle}
          </h2>
          <IconButton icon="close" label={t.close} onClick={props.onClose} />
        </div>

        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault()
            load('fen')
          }}
        >
          <label htmlFor="fen" className="block text-sm">
            {t.position}
          </label>
          <input
            ref={fenInput}
            id="fen"
            className="field"
            spellCheck={false}
            autoComplete="off"
            value={fen}
            aria-invalid={error?.field === 'fen'}
            aria-describedby="fen-error"
            onChange={(event) => setFen(event.target.value)}
          />
          {message('fen')}
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn btn-solid">
              {t.loadPosition}
            </button>
            <CopyButton text={fen} label={t.copyFen} />
          </div>
        </form>

        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault()
            load('pgn')
          }}
        >
          <label htmlFor="pgn" className="block text-sm">
            {t.game}
          </label>
          <textarea
            id="pgn"
            className="field h-44 resize-y"
            spellCheck={false}
            value={pgn}
            aria-invalid={error?.field === 'pgn'}
            aria-describedby="pgn-error"
            onChange={(event) => setPgn(event.target.value)}
          />
          {message('pgn')}
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn btn-solid">
              {t.loadGame}
            </button>
            <CopyButton text={pgn} label={t.copyPgn} />
            <button type="button" className="btn" onClick={download}>
              {t.download}
            </button>
          </div>
          <p className="text-xs text-dim">{t.importNote}</p>
        </form>
      </div>
    </dialog>
  )
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const { t } = useI18n()
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle')

  useEffect(() => {
    if (state === 'idle') return
    const id = setTimeout(() => setState('idle'), 2000)
    return () => clearTimeout(id)
  }, [state])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setState('done')
    } catch {
      setState('failed')
    }
  }

  return (
    <button type="button" className="btn" onClick={copy}>
      {state === 'done' ? t.copied : state === 'failed' ? t.copyFailed : label}
    </button>
  )
}

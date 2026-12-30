import type { Color, PieceSymbol, Square } from 'chess.js'
import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { playSound, soundFor, type SoundName } from './audio/sounds'
import { Board } from './board/Board'
import { Icon, IconButton, Segments, Switch } from './components/controls'
import { DEPTHS, EnginePanel } from './components/EnginePanel'
import { EvalBar } from './components/EvalBar'
import { ImportExportDialog } from './components/ImportExportDialog'
import { MoveList } from './components/MoveList'
import { PlayerRow } from './components/PlayerRow'
import { ReviewLoader } from './components/ReviewLoader'
import { ReviewRow } from './components/ReviewRow'
import { MULTI_PV } from './engine/StockfishEngine'
import { formatScore, whiteShare } from './engine/uci'
import { useEngine } from './engine/useEngine'
import { hasClock, TIME_CONTROLS } from './game/clock'
import {
  canRestore,
  currentId,
  fenAt,
  gameReducer,
  initialState,
  mainLineOf,
  newGame,
  opposite,
  outcomeOf,
  replay,
  resultTag,
  type Game,
  type Line,
} from './game/game'
import { materialBalance } from './game/material'
import { toPgn } from './game/notation'
import { forksOn, parentOf, pathTo, START } from './game/tree'
import { useClock } from './game/useClock'
import { useI18n, type Language } from './i18n'
import { ENGINE_SOURCE_URL, SOURCE_URL } from './links'
import logo from './logo.svg'
import type { MoveReview } from './review/classify'
import { useReview } from './review/useReview'
import * as banners from './side/banners'
import { SidePanel } from './side/SidePanel'
import { useStoredFlag } from './useStoredFlag'

type Mode = 'play' | 'analysis'

/** Пауза перед автоповоротом, чтобы успеть увидеть сделанный ход. */
const FLIP_DELAY_MS = 280
const NO_REVIEWS: ReadonlyMap<string, MoveReview> = new Map()

export function App() {
  const { t, language, setLanguage } = useI18n()
  const [state, dispatch] = useReducer(gameReducer, undefined, initialState)
  const { game, line: nodes, cursor } = state
  const [mode, setMode] = useState<Mode>('play')
  const [orientation, setOrientation] = useState<Color>('w')
  const [autoFlip, setAutoFlip] = useStoredFlag('magnus.autoFlip', false)
  const [soundOn, setSoundOn] = useStoredFlag('magnus.sound', true)
  const [voiceOn, setVoiceOn] = useStoredFlag('magnus.voice', true)
  const [depth, setDepth] = useState(DEPTHS[1]!)
  const [dialogOpen, setDialogOpen] = useState(false)
  const flipTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const clocks = useClock()
  const { flagged } = clocks.clock

  const line = useMemo<Line>(
    () => ({ startFen: game.startFen, moves: nodes.map(({ move }) => move) }),
    [game.startFen, nodes],
  )
  const fen = fenAt(line, cursor)
  const chess = useMemo(() => replay(line, cursor), [line, cursor])
  const outcome = useMemo(() => outcomeOf(chess), [chess])
  const turn = chess.turn()

  // В игре партия заканчивается, в анализе позицию можно смотреть дальше.
  const locked = mode === 'play' && (outcome !== null || flagged !== null)
  const legalMoves = useMemo(() => (locked ? [] : chess.moves({ verbose: true })), [chess, locked])

  const hasMoves = outcome?.kind !== 'checkmate' && outcome?.kind !== 'stalemate'
  const analysing = mode === 'analysis'
  const engine = useEngine(
    analysing && hasMoves ? { fen, depth, lines: Math.min(MULTI_PV, legalMoves.length) } : null,
    analysing,
  )

  const review = useReview(game, nodes, cursor, analysing)
  // Пока разбирается вся партия, оценок не видно нигде: ни в списке, ни на доске.
  const reviews = analysing && !review.loading ? review.moves : NO_REVIEWS
  const currentReview = reviews.get(currentId(state))

  const sound = (name: SoundName) => {
    if (soundOn) playSound(name)
  }

  function turnBoard(color: Color, delay = 0) {
    clearTimeout(flipTimer.current)
    if (delay === 0) setOrientation(color)
    else flipTimer.current = setTimeout(() => setOrientation(color), delay)
  }

  function makeMove(from: Square, to: Square, promotion?: PieceSymbol) {
    if (locked || (mode === 'play' && clocks.expired())) return
    const next = replay(line, cursor)
    const move = next.move({ from, to, promotion })
    const finished = outcomeOf(next) !== null
    // В анализе другой ход не стирает партию, а становится ответвлением.
    dispatch({ type: 'move', move, branch: analysing })
    if (mode === 'play') {
      clocks.afterMove(move.color)
      if (finished) clocks.pause()
    }
    sound(soundFor(move, finished))
    // После конца партии ходить некому, а поворот помешал бы увидеть мат.
    if (autoFlip && !analysing && !finished) turnBoard(next.turn(), FLIP_DELAY_MS)
  }

  // Партию, проигранную по времени, менять нельзя, а ответвления от неё можно.
  const canTakeBack = cursor > 0 && (!flagged || (analysing && forksOn(game.tree, currentId(state)).length > 0))

  function takeback() {
    if (!canTakeBack) return
    const nextTurn = fenAt(line, cursor - 1).split(' ')[1] as Color
    dispatch({ type: 'takeback', branch: analysing })
    if (cursor === 1) clocks.pause()
    else if (clocks.clock.active) clocks.start(nextTurn)
    if (autoFlip && !analysing) turnBoard(nextTurn)
  }

  /** Звук хода, на который шагнули при просмотре. */
  function soundOf(moves: Line['moves'], last: boolean) {
    sound(soundFor(moves.at(-1)!, last && outcomeOf(replay({ ...line, moves }, moves.length)) !== null))
  }

  function goTo(target: number) {
    const next = Math.max(0, Math.min(nodes.length, target))
    if (next === cursor) return
    dispatch({ type: 'goto', cursor: next })
    if (next === cursor + 1) soundOf(line.moves.slice(0, next), next === nodes.length)
  }

  function selectMove(id: string) {
    // В игре видна одна линия, и уходить с неё нельзя.
    if (!analysing) return goTo(nodes.findIndex((node) => node.id === id) + 1)
    if (id === currentId(state)) return
    dispatch({ type: 'select', id })
    if (id === START || parentOf(id) !== currentId(state)) return
    const path = pathTo(game.tree, id)
    soundOf(path.map(({ move }) => move), path.at(-1)!.next.length === 0)
  }

  function loadGame(next: Game) {
    dispatch({ type: 'load', game: next })
    clocks.reset()
    // Новая партия начинается со стороны белых, а позиция из FEN — со стороны того, чей ход.
    turnBoard(next.tree.length > 0 ? 'w' : (next.startFen.split(' ')[1] as Color))
  }

  function restore() {
    dispatch({ type: 'restore' })
    clocks.pause()
  }

  function changeMode(next: Mode) {
    setMode(next)
    if (next === 'analysis') clocks.pause()
  }

  const flip = () => turnBoard(opposite(orientation))

  useEffect(() => {
    if (flagged && soundOn) playSound('end')
    // Звук нужен один раз, в момент падения флага, а не при включении звука.
  }, [flagged])

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey || dialogOpen) return
      if (event.target instanceof Element && event.target.closest('input, textarea, select')) return
      // event.code, а не event.key: F должна работать и в русской раскладке.
      if (event.code === 'ArrowLeft') goTo(cursor - 1)
      else if (event.code === 'ArrowRight') goTo(cursor + 1)
      else if (event.code === 'Home') goTo(0)
      else if (event.code === 'End') goTo(nodes.length)
      else if (event.code === 'KeyF' && !event.repeat) flip()
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  })

  // Если время вышло, но у соперника один король, по правилам это ничья.
  const flagWinner = flagged && canWinOnTime(fen, opposite(flagged)) ? opposite(flagged) : null
  const status = flagged
    ? `${t.flagged[flagged]}. ${flagWinner ? t.wins[flagWinner] : t.flagDraw}`
    : outcome?.kind === 'checkmate'
      ? `${t.checkmate}. ${t.wins[outcome.winner!]}`
      : outcome
        ? `${t.draw}. ${t.drawReason[outcome.kind]}`
        : `${t.turn[turn]}${chess.inCheck() ? `, ${t.check}` : ''}`

  const topScore = engine.analysis?.lines[0]?.score
  const evaluation = !hasMoves
    ? outcome!.winner
      ? { share: outcome!.winner === 'w' ? 100 : 0, label: resultTag(outcome!.winner) }
      : { share: 50, label: '½' }
    : topScore
      ? { share: whiteShare(topScore), label: formatScore(topScore) }
      : { share: 50, label: '' }
  const hint =
    analysing && hasMoves && engine.analysis?.fen === fen ? engine.analysis.lines[0]?.pv[0] : undefined

  function currentPgn() {
    const main = mainLineOf(game)
    const end = outcomeOf(replay(main, main.moves.length))
    return toPgn(game, end ? resultTag(end.winner) : flagged ? resultTag(flagWinner) : game.result)
  }

  const material = materialBalance(fen)
  const playerRow = (color: Color) => (
    <PlayerRow
      color={color}
      material={material[color]}
      clock={
        hasClock(clocks.clock)
          ? { ms: clocks.left(color), active: clocks.clock.active === color, flagged: flagged === color }
          : null
      }
    />
  )

  return (
    <div className="min-h-dvh">
      <header className="flex min-h-17 flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
        <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-bright sm:flex-1 sm:text-3xl">
          <img src={logo} alt="" className="size-10 sm:size-12" />
          Magnus Chess
        </h1>
        <div className="max-sm:order-1">
          <Segments<Mode>
            label={t.mode}
            value={mode}
            options={[
              { value: 'play', label: t.play },
              { value: 'analysis', label: t.analysis },
            ]}
            onChange={changeMode}
          />
        </div>
        {/* На телефоне кнопки раскладываются по двум строкам шапки. */}
        <div className="flex flex-1 items-center justify-end gap-1 max-sm:contents">
          <button type="button" className="btn max-sm:order-1 max-sm:ml-auto max-sm:px-2" onClick={() => setDialogOpen(true)}>
            {t.importExport}
          </button>
          <div className="flex items-center gap-1 max-sm:ml-auto">
            <IconButton
              icon={soundOn ? 'sound' : 'mute'}
              label={soundOn ? t.soundOff : t.soundOn}
              onClick={() => {
                setSoundOn(!soundOn)
                if (!soundOn) playSound('move')
              }}
            />
            <Segments<Language>
              label={t.language}
              value={language}
              options={[
                { value: 'ru', label: 'RU' },
                { value: 'en', label: 'EN' },
              ]}
              onChange={setLanguage}
            />
          </div>
        </div>
      </header>

      <main className="layout">
        <SidePanel side="left" content={banners.left} />
        {/* Место под шкалу занято всегда, чтобы доска не прыгала при смене режима. */}
        <div className="area-bar">{analysing && <EvalBar {...evaluation} orientation={orientation} />}</div>

        <Board
          fen={fen}
          orientation={orientation}
          legalMoves={legalMoves}
          lastMove={line.moves[cursor - 1]}
          checkSquare={chess.inCheck() ? chess.findPiece({ type: 'k', color: turn })[0] : undefined}
          winner={outcome?.kind === 'checkmate' ? outcome.winner! : undefined}
          hint={hint}
          badge={currentReview?.kind}
          onMove={makeMove}
        />

        <aside className="area-panel flex min-h-0 flex-col overflow-y-auto rounded-md bg-panel">
          {playerRow(opposite(orientation))}
          {analysing && (
            <EnginePanel
              status={engine.status}
              error={engine.error}
              fen={fen}
              analysis={engine.analysis}
              gameOver={!hasMoves}
              depth={depth}
              onDepth={setDepth}
              onRetry={engine.retry}
            />
          )}
          {review.loading ? (
            <ReviewLoader progress={review.progress} done={review.done} total={review.total} />
          ) : (
            <>
              {analysing && game.tree.length > 0 && (
                <ReviewRow
                  review={review}
                  move={line.moves[cursor - 1]}
                  current={currentReview}
                  // Общая кнопка звука выключает и голос.
                  voiceOn={voiceOn && soundOn}
                  onVoice={(on) => {
                    setVoiceOn(on)
                    if (on) setSoundOn(true)
                  }}
                />
              )}
              <MoveList
                tree={analysing ? game.tree : null}
                line={nodes}
                cursor={cursor}
                reviews={reviews}
                waiting={analysing && !review.failed}
                onSelect={selectMove}
                onPromote={(id) => dispatch({ type: 'promote', id })}
                onRemove={(id) => dispatch({ type: 'remove', id })}
              />
            </>
          )}

          <div className="border-t border-line">
            <div className="flex min-h-9 items-center justify-between gap-2 pl-3 pr-1">
              <p role="status" className={`text-sm ${outcome || flagged ? 'font-semibold text-bright' : 'text-body'}`}>
                {status}
              </p>
              {canRestore(state) && (
                <button type="button" className="btn shrink-0 text-accent" onClick={restore}>
                  {t.restore}
                </button>
              )}
            </div>
            <div className="flex items-center justify-between px-1 pb-1">
              <div className="flex">
                <IconButton icon="first" label={t.toStart} disabled={cursor === 0} onClick={() => goTo(0)} />
                <IconButton icon="prev" label={t.back} disabled={cursor === 0} onClick={() => goTo(cursor - 1)} />
                <IconButton
                  icon="next"
                  label={t.forward}
                  disabled={cursor === nodes.length}
                  onClick={() => goTo(cursor + 1)}
                />
                <IconButton
                  icon="last"
                  label={t.toEnd}
                  disabled={cursor === nodes.length}
                  onClick={() => goTo(nodes.length)}
                />
              </div>
              {/* В анализе место нужно комментариям и ответвлениям, поэтому все кнопки стоят в один ряд. */}
              {analysing ? (
                <div className="flex gap-1">
                  <IconButton icon="undo" label={t.takeback} disabled={!canTakeBack} onClick={takeback} />
                  <IconButton icon="flip" label={t.flipHint} onClick={flip} />
                  <button type="button" className="btn btn-solid" onClick={() => loadGame(newGame())}>
                    {t.newGame}
                  </button>
                </div>
              ) : (
                <button type="button" className="btn" disabled={!canTakeBack} onClick={takeback}>
                  <Icon name="undo" />
                  {t.takeback}
                </button>
              )}
            </div>
          </div>

          {playerRow(orientation)}

          {!analysing && (
            <div className="space-y-2 border-t border-line p-3">
              <div className="flex items-center justify-between gap-2">
                <Switch
                  label={t.autoFlip}
                  checked={autoFlip}
                  onChange={(checked) => {
                    setAutoFlip(checked)
                    turnBoard(checked ? turn : orientation)
                  }}
                />
                <button type="button" className="btn" title={t.flipHint} onClick={flip}>
                  <Icon name="flip" />
                  {t.flip}
                </button>
              </div>
              <div className="flex items-center justify-between gap-2">
                <Segments
                  label={t.timeControl}
                  value={clocks.clock.control.id}
                  options={TIME_CONTROLS.map(({ id }) => ({ value: id, label: id === 'none' ? t.noClock : id }))}
                  onChange={(id) => clocks.reset(TIME_CONTROLS.find((control) => control.id === id))}
                />
                {hasClock(clocks.clock) && cursor > 0 && !locked && (
                  <IconButton
                    icon={clocks.clock.active ? 'pause' : 'play'}
                    label={clocks.clock.active ? t.pauseClock : t.startClock}
                    onClick={() => (clocks.clock.active ? clocks.pause() : clocks.start(turn))}
                  />
                )}
              </div>
              <button type="button" className="btn btn-solid w-full" onClick={() => loadGame(newGame())}>
                {t.newGame}
              </button>
            </div>
          )}
        </aside>
        <SidePanel side="right" content={banners.right} />
      </main>

      <footer className="flex h-6 items-start justify-center gap-4 text-xs text-dim max-[56rem]:h-9">
        <a className="hover:text-bright hover:underline" href={SOURCE_URL} target="_blank" rel="noopener">
          {t.sourceCode}
        </a>
        <a className="hover:text-bright hover:underline" href={ENGINE_SOURCE_URL} target="_blank" rel="noopener">
          {t.engineSource}
        </a>
      </footer>

      {dialogOpen && (
        <ImportExportDialog fen={fen} pgn={currentPgn()} onLoad={loadGame} onClose={() => setDialogOpen(false)} />
      )}
    </div>
  )
}

/** Есть ли у стороны что-то, кроме короля. */
function canWinOnTime(fen: string, color: Color): boolean {
  const pieces = fen.split(' ')[0]!
  return (color === 'w' ? /[PNBRQ]/ : /[pnbrq]/).test(pieces)
}

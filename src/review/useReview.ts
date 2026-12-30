import { useEffect, useMemo, useRef, useState } from 'react'
import { createEngineWorker } from '../engine/useEngine'
import type { Score } from '../engine/uci'
import { fenAt, type Game, type Line } from '../game/game'
import type { MoveNode } from '../game/tree'
import { loadOpenings, type Openings } from './book'
import { positionsToVerify, reviewTree, type MoveReview, type PositionEval } from './classify'
import { explainMove, type Remark } from './explain'
import { ReviewPool, type ReviewTask } from './ReviewPool'

/** Быстрый проход по всей партии. */
const QUICK_DEPTH = 14
/** Перепроверка ошибок и особых ходов: на быстрой глубине движок пропускает длинные комбинации. */
const VERIFY_DEPTH = 18

/** Один-два новых хода досчитываются быстро: прятать из-за них весь список незачем. */
const FEW_MOVES = 2
/** Столько на экране держится «100%», прежде чем откроются готовые ходы. */
const FINISH_MS = 450
/** Какую часть времени разбора занимает быстрый проход. */
const QUICK_SHARE = 0.35

export interface GameReview {
  /** Идёт разбор целой партии: оценки показываем, когда готовы все. */
  loading: boolean
  /** Какая часть работы сделана, от 0 до 1. */
  progress: number
  /** Оценки ходов партии и ответвлений по id хода; нет записи — ещё не посчитана и не перепроверена. */
  moves: ReadonlyMap<string, MoveReview>
  /** Сколько ходов уже оценено и сколько их всего. */
  done: number
  total: number
  /** Комментарий к ходу, который привёл к показанной позиции. */
  remarks: Remark[]
  /** Оценка показанной позиции; null, пока не посчитана. */
  score: Score | null
  failed: boolean
}

/** Одно ядро оставляем живому анализу позиции, одно — интерфейсу. */
const poolSize = () => Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 2))

/**
 * Разбирает партию, пока включён анализ. Оценки позиций хранятся до перезагрузки страницы,
 * поэтому откат хода или новая линия досчитывают только новые позиции.
 */
export function useReview(game: Game, nodes: MoveNode[], cursor: number, enabled: boolean): GameReview {
  const pool = useRef<ReviewPool | null>(null)
  const [evals, setEvals] = useState<ReadonlyMap<string, PositionEval>>(() => new Map())
  const [openings, setOpenings] = useState<Openings | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!enabled) return
    setFailed(false)
    const instance = new ReviewPool(createEngineWorker, poolSize(), {
      onEval: (fen, result) => setEvals((previous) => new Map(previous).set(fen, result)),
      onError: () => setFailed(true),
    })
    pool.current = instance
    loadOpenings().then(
      setOpenings,
      // Без книги разбор всё равно полезен: дебютные ходы получат обычные оценки.
      () => setOpenings({ isBook: () => false, nameAt: () => undefined }),
    )
    return () => {
      pool.current = null
      instance.dispose()
    }
  }, [enabled])

  const { moves, tasks, total } = useMemo(() => {
    // Без книги оценки были бы неверными, но сколько всего ходов, надо знать сразу.
    const steps = reviewTree(game.tree, openings ? evals : new Map(), openings?.isBook ?? (() => false))
    const settled = new Map<string, MoveReview>()
    const quick: (ReviewTask & { id: string; ply: number })[] = []
    const verify: typeof quick = []
    for (const step of steps) {
      const { id, ply, move, review } = step
      for (const fen of ply === 1 ? [move.before, move.after] : [move.after]) {
        if (!evals.has(fen)) quick.push({ fen, depth: QUICK_DEPTH, id, ply })
      }
      if (!review) continue
      const fens = positionsToVerify(step, review.kind, evals, VERIFY_DEPTH)
      verify.push(...fens.map((fen) => ({ fen, depth: VERIFY_DEPTH, id, ply })))
      if (fens.length === 0) settled.set(id, review)
    }
    return { moves: settled, tasks: { quick, verify }, total: steps.length }
  }, [game, evals, openings])

  useEffect(() => {
    if (!enabled) return
    // Сначала то, на что сейчас смотрит пользователь: ходы его линии рядом с показанным.
    const inLine = new Set(nodes.map(({ id }) => id))
    const distance = ({ id, ply }: { id: string; ply: number }) =>
      Math.abs(ply - cursor) + (inLine.has(id) ? 0 : nodes.length + 1)
    const nearest = (list: typeof tasks.quick) => list.toSorted((a, b) => distance(a) - distance(b))
    pool.current?.request([...nearest(tasks.quick), ...nearest(tasks.verify)])
  }, [enabled, tasks, nodes, cursor])

  const line = useMemo<Line>(
    () => ({ startFen: game.startFen, moves: nodes.map(({ move }) => move) }),
    [game.startFen, nodes],
  )
  const current = moves.get(nodes[cursor - 1]?.id ?? '')
  const remarks = useMemo(() => {
    if (!current || !openings) return []
    // Название держится, пока партия не дойдёт до следующей известной позиции.
    const opening = line.moves.slice(0, cursor).map(({ after }) => openings.nameAt(after)).findLast(Boolean)
    return explainMove(line.moves, cursor - 1, current, evals, opening)
  }, [current, openings, line, cursor, evals])
  const score = evals.get(fenAt(line, cursor))?.score ?? null

  const done = moves.size
  const pending = enabled && !failed ? total - done : 0
  const [batch, setBatch] = useState(false)
  // Загрузка нужна, когда неоценённых ходов стало много разом: загрузили партию или включили анализ.
  // Ходы, которые пользователь добавляет по одному, список прятать не должны, даже если движок отстал.
  // Сравниваем прямо во время рендера: иначе на кадр показался бы список без оценок.
  const [seen, setSeen] = useState(0)
  if (pending !== seen) {
    setSeen(pending)
    if (pending - seen > FEW_MOVES) setBatch(true)
  }
  useEffect(() => {
    if (!batch || pending > 0) return
    const timer = setTimeout(() => setBatch(false), enabled && !failed ? FINISH_MS : 0)
    return () => clearTimeout(timer)
  }, [batch, pending, enabled, failed])

  // Перепроверка идёт после быстрого прохода и занимает большую часть времени. Сколько в ней
  // позиций, становится известно только по ходу дела, поэтому помним наибольшее число.
  const quickLeft = tasks.quick.length
  const verifyLeft = tasks.verify.length
  const [verifyTotal, setVerifyTotal] = useState(0)
  if (verifyLeft > verifyTotal) setVerifyTotal(verifyLeft)
  else if (!batch && verifyTotal > 0 && verifyLeft === 0) setVerifyTotal(0)
  const progress =
    quickLeft > 0
      ? QUICK_SHARE * (1 - quickLeft / (total + 1))
      : pending === 0
        ? 1
        : QUICK_SHARE + (1 - QUICK_SHARE) * (1 - verifyLeft / Math.max(1, verifyTotal))

  return { moves, done, total, loading: enabled && batch, progress, remarks, score, failed }
}

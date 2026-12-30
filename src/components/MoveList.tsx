import { Fragment, useEffect, useRef, type ReactNode } from 'react'
import { numberedSan } from '../game/notation'
import { forksOn, mainLine, parentOf, START, type MoveNode } from '../game/tree'
import { useI18n } from '../i18n'
import type { MoveReview } from '../review/classify'
import { MoveBadge } from '../review/MoveBadge'

interface Row {
  number: string
  /** null — здесь ход уже показан выше или партия началась с хода чёрных. */
  white: MoveNode | null
  black: MoveNode | null
  /** Чем ещё можно было пойти вместо последнего хода строки. */
  others: MoveNode[]
}

/** Ходы парами. Ответвления стоят сразу после хода, который они заменяют, и разрывают пару. */
function toRows(line: MoveNode[], tree: MoveNode[] | null): Row[] {
  const rows: Row[] = []
  for (const [i, node] of line.entries()) {
    const number = node.move.before.split(' ')[5]!
    const last = rows.at(-1)
    const others = tree ? (i === 0 ? tree : line[i - 1]!.next).slice(1) : []
    if (node.move.color === 'w') rows.push({ number, white: node, black: null, others })
    else if (last && last.others.length === 0) Object.assign(last, { black: node, others })
    else rows.push({ number, white: null, black: node, others })
  }
  return rows
}

export function MoveList(props: {
  /** Дерево с ответвлениями; null — показывать только текущую линию. */
  tree: MoveNode[] | null
  line: MoveNode[]
  cursor: number
  /** Оценки ходов по id; пусто, если разбор выключен. */
  reviews: ReadonlyMap<string, MoveReview>
  /** Недостающие оценки ещё считаются. */
  waiting: boolean
  onSelect(id: string): void
  onPromote(id: string): void
  onRemove(id: string): void
}) {
  const { t } = useI18n()
  const { tree, line, cursor, reviews } = props
  const list = useRef<HTMLDivElement>(null)
  const current = line[cursor - 1]?.id ?? START

  // Держим текущий ход на виду и после хода, и когда панель движка меняет высоту списка.
  // Прокручиваем только сам список: scrollIntoView сдвинул бы всю страницу.
  useEffect(() => {
    const box = list.current
    if (!box) return
    const observer = new ResizeObserver(() => {
      const active = box.querySelector<HTMLElement>('[aria-current]')
      box.scrollTop = active ? active.offsetTop - box.clientHeight / 2 + active.clientHeight / 2 : 0
    })
    // Первый вызов приходит сразу после подписки.
    observer.observe(box)
    return () => observer.disconnect()
  }, [current, line])

  const badge = (id: string, size: string) => {
    const kind = reviews.get(id)?.kind
    if (!kind) return props.waiting && <span className={`badge-wait ${size}`} />
    return (
      <>
        <span className="sr-only">, {t.moveClass[kind]}</span>
        <MoveBadge kind={kind} className={size} />
      </>
    )
  }
  const button = (node: MoveNode, className: string, text: string, size: string) => {
    const active = node.id === current
    const kind = reviews.get(node.id)?.kind
    return (
      <button
        type="button"
        aria-current={active ? 'step' : undefined}
        className={`${className} ${active ? 'bg-accent/25 font-semibold text-bright' : 'hover:bg-raised hover:text-bright'}`}
        title={kind && t.moveClass[kind]}
        onClick={() => props.onSelect(node.id)}
      >
        {text}
        {badge(node.id, size)}
      </button>
    )
  }
  const cell = (node: MoveNode) =>
    button(node, 'flex items-center justify-between px-2.5 py-1 text-left', node.move.san, 'size-[18px]')

  /** Ответвление одной строкой; вложенные стоят в скобках после хода, который заменяют. */
  const branch = (start: MoveNode): ReactNode[] => {
    const parts: ReactNode[] = []
    let numbered = true
    let others: MoveNode[] = []
    for (let node: MoveNode | undefined = start; node; node = node.next[0]) {
      parts.push(
        <Fragment key={node.id}>{button(node, 'branch-move', numberedSan(node.move, numbered), 'size-3.5')}</Fragment>,
      )
      for (const other of others) {
        parts.push(
          <span key={other.id} className="text-dim">
            ({branch(other)})
          </span>,
        )
      }
      numbered = others.length > 0
      others = node.next.slice(1)
    }
    return parts
  }

  const forks = tree ? forksOn(tree, current) : []
  const rows = toRows(tree ? mainLine(tree) : line, tree)

  return (
    <div
      ref={list}
      role="region"
      aria-label={t.moves}
      className="reveal relative min-h-16 flex-1 overflow-y-auto text-[15px] max-[56rem]:max-h-72"
    >
      {rows.length === 0 && <p className="p-4 text-sm text-dim">{t.noMoves}</p>}
      {rows.map((row, i) => (
        <div key={(row.white ?? row.black)!.id}>
          <div className="grid grid-cols-[2.75rem_1fr_1fr]">
            <span className="bg-page/35 py-1 text-center tabular-nums text-dim">{row.number}</span>
            {row.white ? cell(row.white) : <span className="px-2.5 py-1 text-dim">…</span>}
            {row.black ? (
              cell(row.black)
            ) : (
              // После ответвлений ответ чёрных стоит в следующей строке.
              <span className="px-2.5 py-1 text-dim">{rows[i + 1]?.white === null && '…'}</span>
            )}
          </div>
          {row.others.map((start) => {
            const active = start.id === forks[0]?.id
            return (
              <div key={start.id} role="group" aria-label={t.branch} className={`branch ${active ? 'branch-active' : ''}`}>
                {branch(start)}
                {active && (
                  <div className="flex flex-wrap gap-x-4 pt-0.5">
                    <button type="button" className="branch-action" onClick={() => props.onSelect(parentOf(start.id))}>
                      {t.backToGame}
                    </button>
                    <button type="button" className="branch-action" onClick={() => props.onPromote(current)}>
                      {t.makeMain}
                    </button>
                    <button type="button" className="branch-action" onClick={() => props.onRemove(forks.at(-1)!.id)}>
                      {t.removeBranch}
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      ))}
      {tree && rows.length > 0 && rows.every(({ others }) => others.length === 0) && (
        <p className="px-3 py-2 text-xs text-dim">{t.branchHint}</p>
      )}
    </div>
  )
}

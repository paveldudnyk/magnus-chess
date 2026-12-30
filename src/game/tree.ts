import type { Move } from 'chess.js'

/**
 * Ход в дереве партии. Первый из `next` продолжает линию, остальные — ответвления.
 * `id` — весь путь от начала партии («e2e4 e7e5»), поэтому он не меняется при правке дерева.
 */
export interface MoveNode {
  id: string
  move: Move
  next: MoveNode[]
}

/** Место до первого хода. */
export const START = ''

export const uciOf = ({ from, to, promotion }: Move) => `${from}${to}${promotion ?? ''}`

export const nodeId = (parent: string, move: Move) => (parent === START ? uciOf(move) : `${parent} ${uciOf(move)}`)

const leadsTo = (node: MoveNode, id: string) => id === node.id || id.startsWith(`${node.id} `)

export function linear(moves: Move[]): MoveNode[] {
  const ids: string[] = []
  for (const move of moves) ids.push(nodeId(ids.at(-1) ?? START, move))
  return moves.reduceRight<MoveNode[]>((next, move, i) => [{ id: ids[i]!, move, next }], [])
}

/** Линия, которая получится, если всегда идти первым продолжением. */
export function mainLine(tree: MoveNode[]): MoveNode[] {
  const line: MoveNode[] = []
  for (let node = tree[0]; node; node = node.next[0]) line.push(node)
  return line
}

/** Ходы от начала до `id`; если такого хода уже нет — до последнего сохранившегося. */
export function pathTo(tree: MoveNode[], id: string): MoveNode[] {
  const path: MoveNode[] = []
  let next = tree
  while (id !== START && path.at(-1)?.id !== id) {
    const node = next.find((candidate) => leadsTo(candidate, id))
    if (!node) break
    path.push(node)
    next = node.next
  }
  return path
}

/** Линия через `id` вместе с её продолжением. */
export function lineThrough(tree: MoveNode[], id: string): MoveNode[] {
  const path = pathTo(tree, id)
  return [...path, ...mainLine(path.length > 0 ? path.at(-1)!.next : tree)]
}

/** Меняет продолжения после хода `id`, не трогая остальное дерево. */
export function editNext(tree: MoveNode[], id: string, edit: (next: MoveNode[]) => MoveNode[]): MoveNode[] {
  if (id === START) return edit(tree)
  return tree.map((node) => {
    if (!leadsTo(node, id)) return node
    return { ...node, next: node.id === id ? edit(node.next) : editNext(node.next, id, edit) }
  })
}

export const parentOf = (id: string) => id.slice(0, Math.max(0, id.lastIndexOf(' ')))

/** Делает путь до `id` основной линией. */
export function promote(tree: MoveNode[], id: string): MoveNode[] {
  return pathTo(tree, id).reduce(
    (current, { id: step }) =>
      editNext(current, parentOf(step), (next) => [
        ...next.filter((node) => node.id === step),
        ...next.filter((node) => node.id !== step),
      ]),
    tree,
  )
}

/** Ходы пути, с которых начинаются ответвления: от основной линии и друг от друга. */
export function forksOn(tree: MoveNode[], id: string): MoveNode[] {
  let siblings = tree
  return pathTo(tree, id).filter((node) => {
    const branches = siblings[0] !== node
    siblings = node.next
    return branches
  })
}

/** В `tree` есть все ходы из `part`. */
export function contains(tree: MoveNode[], part: MoveNode[]): boolean {
  return part.every((node) => {
    const same = tree.find(({ id }) => id === node.id)
    return same !== undefined && (same === node || contains(same.next, node.next))
  })
}

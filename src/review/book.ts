/** Расстановка, очередь хода, рокировки и взятие на проходе: без счётчиков ходов. */
const positionKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ')

/** FNV-1a, 32 бита. Книга хранит хеши: так она весит десятки килобайт вместо мегабайта. */
export function positionHash(fen: string): number {
  let hash = 0x811c9dc5
  for (const char of positionKey(fen)) {
    hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193)
  }
  return hash >>> 0
}

export type Book = (fen: string) => boolean

export interface Openings {
  /** Встречается ли позиция в известных дебютах. */
  isBook: Book
  /** Английское название дебюта, который заканчивается этой позицией. */
  nameAt(fen: string): string | undefined
}

export async function loadOpenings(): Promise<Openings> {
  const { default: data } = await import('./book.json')
  const hashes = new Set(decode(data.hashes))
  const named = decode(data.named)
  const names = new Map<number, string>()
  let next = 0
  for (const entry of data.names) {
    // «Название|3»: столько позиций подряд носят это название.
    const [name, count = '1'] = entry.split('|')
    for (let i = 0; i < Number(count); i++) names.set(named[next++]!, name!)
  }
  return {
    isBook: (fen) => hashes.has(positionHash(fen)),
    nameAt: (fen) => names.get(positionHash(fen)),
  }
}

function decode(base64: string): Uint32Array {
  return new Uint32Array(Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)).buffer)
}

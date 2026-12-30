import type { Move } from 'chess.js'

export type SoundName = 'move' | 'capture' | 'castle' | 'promote' | 'check' | 'mate' | 'end'

export function soundFor(move: Move, gameOver: boolean): SoundName {
  if (move.san.endsWith('#')) return 'mate'
  if (gameOver) return 'end'
  if (move.san.endsWith('+')) return 'check'
  if (move.promotion) return 'promote'
  if (move.isKingsideCastle() || move.isQueensideCastle()) return 'castle'
  return move.isCapture() || move.isEnPassant() ? 'capture' : 'move'
}

/** Куда играть: общий выход с запасом громкости, чтобы наложенные удары не хрипели. */
interface Stage {
  ctx: BaseAudioContext
  out: AudioNode
  noise: AudioBuffer
}

export function createStage(ctx: BaseAudioContext): Stage {
  const out = ctx.createGain()
  out.gain.value = 0.6
  out.connect(ctx.destination)

  const noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.12), ctx.sampleRate)
  const samples = noise.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  return { ctx, out, noise }
}

/** Призвуки деревянной фигуры: множитель частоты, громкость, затухание в секундах. */
const WOOD = [
  [1, 0.55, 0.075],
  [2.32, 0.34, 0.045],
  [4.25, 0.18, 0.026],
  [6.6, 0.09, 0.014],
] as const

/** Фигура ставится на доску: щелчок касания и быстро гаснущие призвуки дерева. */
function knock(stage: Stage, at: number, pitch: number, volume: number, brightness = 1) {
  for (const [ratio, loudness, decay] of WOOD) {
    const bright = ratio > 2 ? brightness : 1
    tone(stage, at, pitch * ratio, volume * loudness * bright, decay, 'sine', pitch * ratio * 0.94)
  }
  scrape(stage, at, 2400 * brightness, volume * 0.55 * brightness, 0.018)
}

/** Короткий шум через полосовой фильтр. */
function scrape({ ctx, out, noise }: Stage, at: number, frequency: number, volume: number, duration: number) {
  const source = ctx.createBufferSource()
  source.buffer = noise
  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = frequency
  filter.Q.value = 0.8
  source.connect(filter).connect(envelope(ctx, out, at, volume, duration))
  source.start(at)
  source.stop(at + duration + 0.02)
}

function tone(
  { ctx, out }: Stage,
  at: number,
  frequency: number,
  volume: number,
  duration: number,
  type: OscillatorType = 'triangle',
  endFrequency = frequency,
) {
  const oscillator = ctx.createOscillator()
  oscillator.type = type
  oscillator.frequency.setValueAtTime(frequency, at)
  oscillator.frequency.exponentialRampToValueAtTime(endFrequency, at + duration)
  oscillator.connect(envelope(ctx, out, at, volume, duration))
  oscillator.start(at)
  oscillator.stop(at + duration + 0.02)
}

function envelope(ctx: BaseAudioContext, out: AudioNode, at: number, volume: number, duration: number): GainNode {
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.002)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + duration)
  gain.connect(out)
  return gain
}

/** Колокольчик: тон с тихой октавой. */
function bell(stage: Stage, at: number, frequency: number, volume: number, duration: number) {
  tone(stage, at, frequency, volume, duration, 'sine')
  tone(stage, at, frequency * 2, volume * 0.35, duration * 0.6, 'sine')
}

export const recipes: Record<SoundName, (stage: Stage, at: number) => void> = {
  move: (stage, at) => knock(stage, at, 310, 0.8),
  // Сначала сталкиваются фигуры, потом своя встаёт на клетку.
  capture: (stage, at) => {
    knock(stage, at, 520, 0.8, 1.6)
    scrape(stage, at, 3800, 0.5, 0.035)
    knock(stage, at + 0.05, 270, 0.75)
  },
  castle: (stage, at) => {
    knock(stage, at, 310, 0.75)
    knock(stage, at + 0.12, 350, 0.8)
  },
  promote: (stage, at) => {
    knock(stage, at, 310, 0.75)
    for (const [i, frequency] of [659, 880, 1319].entries()) bell(stage, at + 0.05 + i * 0.07, frequency, 0.16, 0.3)
  },
  check: (stage, at) => {
    knock(stage, at, 360, 0.8, 1.3)
    bell(stage, at + 0.03, 932, 0.22, 0.16)
    bell(stage, at + 0.13, 1245, 0.24, 0.32)
  },
  mate: (stage, at) => {
    knock(stage, at, 230, 0.95, 1.3)
    knock(stage, at + 0.06, 150, 0.8)
    for (const [i, frequency] of [523, 659, 784, 1047].entries()) bell(stage, at + 0.16 + i * 0.1, frequency, 0.2, 0.45)
    for (const frequency of [523, 784, 1047]) bell(stage, at + 0.6, frequency, 0.13, 1.1)
  },
  end: (stage, at) => {
    bell(stage, at, 659, 0.36, 0.35)
    bell(stage, at + 0.16, 494, 0.36, 0.6)
  },
}

let context: AudioContext | null = null
let stage: Stage | null = null

/** Вызывать из обработчика действия пользователя: иначе браузер не даст включить звук. */
export function playSound(name: SoundName): void {
  try {
    context ??= new AudioContext()
    stage ??= createStage(context)
    if (context.state === 'suspended') void context.resume()
    recipes[name](stage, context.currentTime + 0.01)
  } catch {
    // Без звука играть можно, а без хода нельзя: ошибку аудио не пробрасываем.
  }
}

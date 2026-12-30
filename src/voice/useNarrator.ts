import { useEffect, useMemo, useRef, useState } from 'react'
import type { Language } from '../i18n'
import { useStoredText } from '../useStoredFlag'
import { toSpeech } from './spoken'

export const RATES = ['0.85', '1', '1.2'] as const

/** Пауза перед чтением: слышен стук фигуры, а при быстром листании голос не заикается. */
const SPEAK_DELAY_MS = 400

/**
 * Берём синтезатор, только когда он понадобился. Если обратиться к нему при загрузке страницы,
 * Chrome может не успеть подключить свои голоса, и список останется пустым до перезагрузки.
 */
const getSynth = (): SpeechSynthesis | undefined => window.speechSynthesis

/**
 * Нейросетевые голоса Edge звучат живее всего, за ними голоса Google. Для английского
 * сначала предлагаем спокойный мужской голос. При равенстве — основной выговор языка.
 */
const quality = ({ name, lang }: SpeechSynthesisVoice) =>
  (/natural/i.test(name) ? 8 : /google/i.test(name) ? 4 : 0) +
  (/\b(andrew|male)\b/i.test(name) ? 2 : 0) +
  (/^(ru.RU|en.US)$/i.test(lang) ? 1 : 0)

/** Список голосов браузер загружает не сразу и сообщает об этом событием. */
function useVoices(language: Language): SpeechSynthesisVoice[] {
  const [all, setAll] = useState<SpeechSynthesisVoice[]>(() => getSynth()?.getVoices() ?? [])
  useEffect(() => {
    const synth = getSynth()
    if (!synth) return
    const update = () => setAll(synth.getVoices())
    update()
    synth.addEventListener('voiceschanged', update)
    return () => synth.removeEventListener('voiceschanged', update)
  }, [])
  return useMemo(
    () => all.filter(({ lang }) => lang.toLowerCase().startsWith(language)).sort((a, b) => quality(b) - quality(a)),
    [all, language],
  )
}

export interface Narrator {
  voices: SpeechSynthesisVoice[]
  voice: SpeechSynthesisVoice | undefined
  setVoice(uri: string): void
  rate: string
  setRate(rate: string): void
  speaking: boolean
  repeat(): void
}

/** Читает текст вслух каждый раз, когда он меняется. */
export function useNarrator(text: string | null, language: Language, enabled: boolean): Narrator {
  const voices = useVoices(language)
  const chosen = {
    ru: useStoredText('magnus.voice.ru', ''),
    en: useStoredText('magnus.voice.en', ''),
  }[language]
  const [rate, setRate] = useStoredText('magnus.voiceRate', '1')
  const [speaking, setSpeaking] = useState(false)
  const [turn, setTurn] = useState(0)
  // Chrome теряет событие end, если на фразу больше никто не ссылается.
  const queue = useRef<SpeechSynthesisUtterance[]>([])

  const voice = voices.find(({ voiceURI }) => voiceURI === chosen[0]) ?? voices[0]
  const uri = voice?.voiceURI

  useEffect(() => {
    const synth = getSynth()
    if (!synth || !enabled || !text || !voice) return
    const timer = setTimeout(() => {
      queue.current = toSpeech(text, language).map((sentence) => {
        const phrase = new SpeechSynthesisUtterance(sentence)
        phrase.voice = voice
        phrase.lang = voice.lang
        phrase.rate = Number(rate)
        return phrase
      })
      const finish = () => setSpeaking(false)
      queue.current[0]!.onstart = () => setSpeaking(true)
      queue.current.at(-1)!.onend = finish
      for (const phrase of queue.current) {
        phrase.onerror = finish
        synth.speak(phrase)
      }
    }, SPEAK_DELAY_MS)
    return () => {
      clearTimeout(timer)
      for (const phrase of queue.current) phrase.onstart = phrase.onend = phrase.onerror = null
      queue.current = []
      synth.cancel()
      setSpeaking(false)
    }
    // Объект голоса браузер каждый раз создаёт заново, поэтому следим за его адресом.
  }, [text, language, enabled, uri, rate, turn])

  return {
    voices,
    voice,
    setVoice: chosen[1],
    rate,
    setRate,
    speaking,
    repeat: () => setTurn((current) => current + 1),
  }
}

import { useId, useRef } from 'react'
import { useI18n } from '../i18n'
import { RATES, type Narrator } from '../voice/useNarrator'
import { Icon, Segments } from './controls'

/** Включение озвучки и окошко с выбором голоса и скорости. */
export function VoiceControls(props: { narrator: Narrator; on: boolean; onToggle(on: boolean): void }) {
  const { narrator, on } = props
  const { t } = useI18n()
  const id = useId()
  const settings = useRef<HTMLButtonElement>(null)
  const available = narrator.voice !== undefined

  // Окошко живёт поверх страницы, иначе его обрезала бы прокрутка панели.
  const place = (box: HTMLElement) => {
    const anchor = settings.current!.getBoundingClientRect()
    box.style.top = `${Math.min(anchor.bottom + 6, innerHeight - box.offsetHeight - 8)}px`
    box.style.left = `${Math.max(8, anchor.right - box.offsetWidth)}px`
  }

  return (
    <div className="-my-1 -mr-1.5 flex shrink-0">
      <button
        type="button"
        className={`voice-btn ${on && available ? 'text-good' : ''} ${narrator.speaking ? 'voice-speaking' : ''}`}
        aria-pressed={on && available}
        aria-label={t.voice}
        title={available ? (on ? t.voiceOff : t.voiceOn) : t.noVoice}
        disabled={!available}
        onClick={() => props.onToggle(!on)}
      >
        <Icon name={on && available ? 'voice' : 'voiceOff'} />
      </button>
      <button
        ref={settings}
        type="button"
        className="voice-btn"
        aria-label={t.voiceSettings}
        title={t.voiceSettings}
        popoverTarget={id}
      >
        <Icon name="tune" />
      </button>

      <div
        id={id}
        popover="auto"
        className="voice-box"
        onToggle={(event) => event.newState === 'open' && place(event.currentTarget)}
      >
        {available ? (
          <>
            <label className="grid gap-1.5">
              <span className="text-dim">{t.voiceName}</span>
              <select
                className="voice-select"
                value={narrator.voice!.voiceURI}
                onChange={(event) => narrator.setVoice(event.target.value)}
              >
                {narrator.voices.map((voice) => (
                  <option key={voice.voiceURI} value={voice.voiceURI}>
                    {shortName(voice)}
                    {voice.localService ? '' : ` (${t.voiceOnline})`}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex items-center justify-between gap-3">
              <span className="text-dim">{t.voiceRate}</span>
              <Segments
                label={t.voiceRate}
                value={narrator.rate}
                options={RATES.map((rate) => ({ value: rate as string, label: `${rate}×` }))}
                onChange={narrator.setRate}
              />
            </div>
            <button type="button" className="btn btn-solid w-full" disabled={!on} onClick={narrator.repeat}>
              {t.voiceRepeat}
            </button>
          </>
        ) : (
          <p className="leading-snug">{t.noVoiceHelp}</p>
        )}
      </div>
    </div>
  )
}

/** «Microsoft Svetlana Online (Natural) - Russian (Russia)» → «Microsoft Svetlana». */
const shortName = ({ name }: SpeechSynthesisVoice) => name.replace(/ (Online|Desktop|\(|-).*$/, '')

import type { ReactNode } from 'react'

const icons = {
  first: 'M6 5v14M19 5l-9 7 9 7z',
  prev: 'M15 5l-9 7 9 7z',
  next: 'M9 5l9 7-9 7z',
  last: 'M18 5v14M5 5l9 7-9 7z',
  flip: 'M7 4v14m0 0l-3.5-3.5M7 18l3.5-3.5M17 20V6m0 0l-3.5 3.5M17 6l3.5 3.5',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  sound: 'M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12',
  mute: 'M4 9v6h4l5 4V5L8 9zM17 9.5l5 5M22 9.5l-5 5',
  play: 'M7 4.5v15l12-7.5z',
  pause: 'M8 5v14M16 5v14',
  close: 'M6 6l12 12M18 6L6 18',
  voice: 'M4 5h10v9H9l-4 3.5v-3.5H4zM17.5 7.5a4 4 0 0 1 0 5M20 5a8 8 0 0 1 0 10',
  voiceOff: 'M4 5h10v9H9l-4 3.5v-3.5H4zM17.5 7.5l4 4M21.5 7.5l-4 4',
  tune: 'M4 8h9M18 8h2M4 16h2M11 16h9M15.5 5.5v5M8.5 13.5v5',
}

export function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-5 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={icons[name]} />
    </svg>
  )
}

export function IconButton(props: {
  icon: keyof typeof icons
  label: string
  onClick(): void
  disabled?: boolean
  pressed?: boolean
}) {
  return (
    <button
      type="button"
      className="btn px-2"
      aria-label={props.label}
      aria-pressed={props.pressed}
      title={props.label}
      disabled={props.disabled}
      onClick={props.onClick}
    >
      <Icon name={props.icon} />
    </button>
  )
}

// Обычные кнопки, а не радио: у радио стрелки ←/→ перехватили бы навигацию по партии.
export function Segments<T extends string | number>(props: {
  label: string
  value: T
  options: { value: T; label: ReactNode }[]
  onChange(value: T): void
}) {
  return (
    <div role="group" aria-label={props.label} className="segments">
      {props.options.map(({ value, label }) => (
        <button key={value} type="button" aria-pressed={value === props.value} onClick={() => props.onChange(value)}>
          {label}
        </button>
      ))}
    </div>
  )
}

export function Switch(props: { label: string; checked: boolean; onChange(checked: boolean): void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={props.checked}
      className="flex min-h-8 items-center gap-2.5 text-sm hover:text-bright"
      onClick={() => props.onChange(!props.checked)}
    >
      <span className={`h-5 w-9 rounded-full p-0.5 transition-colors ${props.checked ? 'bg-good' : 'bg-line'}`}>
        <span
          className={`block size-4 rounded-full bg-bright transition-transform ${props.checked ? 'translate-x-4' : ''}`}
        />
      </span>
      {props.label}
    </button>
  )
}

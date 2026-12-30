import { useState } from 'react'

/** Настройка, которая переживает перезагрузку страницы. */
export function useStoredText(key: string, fallback: string) {
  const [value, setValue] = useState(() => {
    try {
      return localStorage.getItem(key) ?? fallback
    } catch {
      return fallback
    }
  })
  const update = (next: string) => {
    setValue(next)
    try {
      localStorage.setItem(key, next)
    } catch {
      // Хранилище запрещено: настройка просто не сохранится.
    }
  }
  return [value, update] as const
}

/** То же для настройки «да/нет». */
export function useStoredFlag(key: string, fallback: boolean) {
  const [value, update] = useStoredText(key, String(fallback))
  return [value === 'true', (next: boolean) => update(String(next))] as const
}

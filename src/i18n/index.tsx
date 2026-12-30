import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { en } from './en'
import { ru, type Dictionary } from './ru'

export type Language = 'ru' | 'en'

const dictionaries: Record<Language, Dictionary> = { ru, en }
const STORAGE_KEY = 'magnus.language'

const isLanguage = (value: string | null | undefined): value is Language => value === 'ru' || value === 'en'

/** Прошлый выбор, иначе первый подходящий язык браузера. */
function initialLanguage(): Language {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (isLanguage(stored)) return stored
  } catch {
    // Хранилище запрещено: определяем язык по браузеру.
  }
  return navigator.languages.map((tag) => tag.slice(0, 2)).find(isLanguage) ?? 'en'
}

const I18nContext = createContext<{ language: Language; setLanguage(next: Language): void; t: Dictionary } | null>(null)

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState(initialLanguage)
  const t = dictionaries[language]

  useEffect(() => {
    document.documentElement.lang = language
    document.querySelector('meta[name="description"]')?.setAttribute('content', t.description)
  }, [language, t])

  const choose = (next: Language) => {
    setLanguage(next)
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // Выбор просто не сохранится.
    }
  }

  return <I18nContext value={{ language, setLanguage: choose, t }}>{children}</I18nContext>
}

export function useI18n() {
  const value = useContext(I18nContext)
  if (!value) throw new Error('useI18n нужен I18nProvider')
  return value
}
